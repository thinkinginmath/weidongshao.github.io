import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from './home-frame-worker.mjs';

const home = 'https://home.uubright.com';
const backup = 'https://backup.uubright.com';
const send = (path, init) => worker.fetch(new Request(home + path, init));

test('only allowlisted methods and routes reach the backup service', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('unexpected'));
  for (const [method, path, status] of [
    ['GET', '/v1/auth/callback?code=private', 404],
    ['GET', '/v1/account/identities', 404],
    ['GET', '/v1/frame/displays', 404],
    ['PUT', '/v1/frame/stage', 404],
    ['POST', '/frame/pair/other', 404],
    ['DELETE', '/v1/frame/control/displays/1', 404],
    ['PATCH', '/v1/frame/control/displays/3', 404],
    ['POST', '/v1/auth/token', 403],
    ['GET', '/frame/%2f%2fexample.test', 404],
  ]) {
    const response = await send(path, { method, headers: { Origin: 'https://example.test' } });
    assert.equal(response.status, status, method + ' ' + path);
  }
  assert.equal(upstream.mock.callCount(), 0);
  assert.equal((await send('/frame?source=tv')).headers.get('location'), '/frame/?source=tv');
  assert.equal((await send('/frame/control')).headers.get('location'), '/frame/control/');
  const alias = await worker.fetch(new Request('https://photos.uubright.com/frame/'));
  assert.equal(alias.status, 302);
  assert.equal(alias.headers.get('location'), backup + '/frame/');
  const aliasAuth = await worker.fetch(new Request('https://photos.uubright.com/v1/auth/token', { method: 'POST' }));
  assert.equal(aliasAuth.status, 404);
});

test('Frame media and sign-in preserve needed headers and avoid shared caches', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('bytes', {
    status: 206,
    headers: {
      'Content-Type': 'image/jpeg',
      'Content-Range': 'bytes 0-4/20',
      'Content-Security-Policy': "default-src 'self'",
      'Cache-Control': 'public, max-age=600',
      'Set-Cookie': 'private=secret',
    },
  }));
  const path = '/frame/photo/' + 'a'.repeat(32) + '/' + 'b'.repeat(64);
  const response = await send(path, { headers: {
    Authorization: 'Bearer viewer',
    Cookie: 'site=private',
    'X-Forwarded-For': '203.0.113.10',
    'X-MyMedia-Frame-Protocol': '2',
    Range: 'bytes=0-4',
  } });
  const [url, options] = upstream.mock.calls[0].arguments;
  assert.equal(url, backup + path);
  assert.equal(options.headers.get('Authorization'), 'Bearer viewer');
  assert.equal(options.headers.get('X-MyMedia-Frame-Protocol'), '2');
  assert.equal(options.headers.get('Range'), 'bytes=0-4');
  assert.equal(options.headers.get('Cookie'), null);
  assert.equal(options.headers.get('X-Forwarded-For'), null);
  assert.equal(options.redirect, 'manual');
  assert.equal(options.cf.cacheTtl, -1);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('Content-Range'), 'bytes 0-4/20');
  assert.equal(response.headers.get('Content-Security-Policy'), "default-src 'self'");
  assert.equal(response.headers.get('Set-Cookie'), null);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(await response.text(), 'bytes');

  await send('/frame/approve.html?code=return-code&state=return-state');
  assert.equal(upstream.mock.calls[1].arguments[0], backup + '/frame/approve.html');

  const qr = '/frame/tv/qr/' + 'c'.repeat(43) + '?surface=home';
  await send(qr);
  assert.equal(upstream.mock.calls[2].arguments[0], backup + qr);

  const json = '{"code":"return-code","codeVerifier":"verifier"}';
  await send('/v1/auth/token', {
    method: 'POST', body: json, headers: { Origin: home, 'Content-Type': 'application/json' },
  });
  const [tokenUrl, tokenOptions] = upstream.mock.calls[3].arguments;
  assert.equal(tokenUrl, backup + '/v1/auth/token');
  assert.equal(tokenOptions.method, 'POST');
  assert.equal(await new Response(tokenOptions.body).text(), json);
});

test('never expose an origin redirect', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.redirect('https://example.test', 302));
  const response = await send('/frame/');
  assert.equal(response.status, 502);
  assert.equal(response.headers.get('location'), null);
});

test('missing browser pages use the branded 404 and unknown API routes stay JSON', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('unexpected'));
  const assets = { fetch: t.mock.fn(async (url) => {
    assert.equal(String(url), home + '/404');
    return new Response('<h1>Page not found</h1>', { headers: { 'Content-Type': 'text/html' } });
  }) };
  const request = path => new Request(home + path, { headers: { Accept: 'text/html' } });
  const page = await worker.fetch(request('/frame/no-such-page'), { ASSETS: assets });
  assert.equal(page.status, 404);
  assert.match(page.headers.get('Content-Type'), /^text\/html/);
  assert.match(await page.text(), /Page not found/);
  const api = await worker.fetch(request('/v1/no-such-route'), { ASSETS: assets });
  assert.equal(api.status, 404);
  assert.deepEqual(await api.json(), { detail: 'Not Found' });
  assert.equal(assets.fetch.mock.callCount(), 1);
  assert.equal(upstream.mock.callCount(), 0);
});

test('Home serves the share sign-in return and versioned legal pages over GET', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('page'));
  for (const [path, forwarded] of [
    ['/frame/share/return?code=private&state=private', '/frame/share/return'],
    ['/frame/share/return.js', '/frame/share/return.js'],
    ['/frame/legal/terms?v=2026-12-08&code=private', '/frame/legal/terms?v=2026-12-08'],
    ['/frame/legal/privacy?v=old-draft', '/frame/legal/privacy?v=old-draft'],
    ['/frame/legal/privacy?v=%3Cinvalid%3E', '/frame/legal/privacy'],
    ['/frame/legal.css', '/frame/legal.css'],
  ]) {
    const result = await send(path, { headers: { Cookie: 'site=private' } });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
    const [url, request] = upstream.mock.calls.at(-1).arguments;
    assert.equal(url, backup + forwarded);
    assert.equal(request.headers.get('Cookie'), null);
  }
  assert.equal((await send('/frame/legal/other')).status, 404);
  assert.equal((await send('/frame/share/return', { method: 'POST' })).status, 404);
  assert.equal(upstream.mock.callCount(), 6);
});

test('POST forwards an authenticated address from Cloudflare only', async (t) => {
  const { createHmac } = await import('node:crypto');
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const path = '/frame/display/request';
  await worker.fetch(new Request(home + path, {
    method: 'POST', headers: {
      'CF-Connecting-IP': '198.51.100.1',
      'User-Agent': 'Sharing QA browser',
      'X-UuBright-Frame-Client': '192.0.2.1',
      'X-UuBright-Frame-Signature': 'untrusted',
    },
  }), { FRAME_PROXY_KEY: 'secret' });
  const headers = upstream.mock.calls[0].arguments[1].headers;
  const address = headers.get('X-UuBright-Frame-Client');
  const time = headers.get('X-UuBright-Frame-Time');
  assert.equal(address, '198.51.100.1');
  assert.equal(headers.get('User-Agent'), 'Sharing QA browser');
  const expected = createHmac('sha256', 'secret').update([time, address, 'POST', path].join('\n')).digest('hex');
  assert.equal(headers.get('X-UuBright-Frame-Signature'), expected);
});

const sharePath = '/frame/share/123e4567-e89b-42d3-a456-426614174000';
const session = 's'.repeat(43);
const unlock = (headers = {}, environment = { FRAME_PROXY_KEY: 'secret' }) => worker.fetch(new Request(home + sharePath + '/unlock', {
  method: 'POST', headers: { Origin: home, 'CF-Connecting-IP': '198.51.100.1', 'Content-Type': 'application/json', ...headers },
  body: '{"code":"ABCD2345"}',
}), environment);

test('Home serves the complete share journey and confines its cookie', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async (url) => new Response('{}', {
    headers: { 'Set-Cookie': `frame_share_session=${session}; Path=${sharePath}; HttpOnly; Secure; SameSite=lax; Max-Age=90` },
  }));
  for (const path of [sharePath, sharePath + '/info', '/frame/share.js', '/frame/share.css', '/frame/share.html']) {
    const response = await send(path, { headers: { Cookie: `site=private; frame_share_session=${session}` } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('location'), null);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(upstream.mock.calls.at(-1).arguments[0], backup + path);
    assert.equal(upstream.mock.calls.at(-1).arguments[1].headers.get('Cookie'), null);
  }

  const response = await unlock({ Cookie: 'site=private' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('Set-Cookie'),
    `frame_share_session=${session}; Max-Age=90; Path=${sharePath}; HttpOnly; Secure; SameSite=Lax`);
  const [unlockUrl, options] = upstream.mock.calls.at(-1).arguments;
  assert.equal(unlockUrl, backup + sharePath + '/unlock');
  assert.equal(options.headers.get('Cookie'), null);
  assert.equal(options.headers.get('X-UuBright-Frame-Client'), '198.51.100.1');

  for (const path of [sharePath + '/playlist', sharePath + '/photo/' + 'a'.repeat(32) + '/' + 'b'.repeat(64)]) {
    const media = await send(path, { headers: {
      Cookie: `site=private; frame_share_session=${session}; unrelated=private`, Authorization: 'Bearer unrelated',
    } });
    assert.equal(media.headers.get('Set-Cookie'), null);
    assert.equal(media.headers.get('Cache-Control'), 'private, no-store');
    const forwarded = upstream.mock.calls.at(-1).arguments[1].headers;
    assert.equal(forwarded.get('Cookie'), `frame_share_session=${session}`);
    assert.equal(forwarded.get('Authorization'), null);
  }
});

test('share photo forwards only recognized display sizes', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('jpeg'));
  const path = sharePath + '/photo/' + 'a'.repeat(32) + '/' + 'b'.repeat(64);
  for (const [query, forwarded] of [
    ['?size=thumbnail&secret=ignore', '?size=thumbnail'],
    ['?size=preview', '?size=preview'],
    ['?size=detail', '?size=detail'],
    ['?size=original', ''],
  ]) {
    const response = await send(path + query, { headers: { Cookie: `frame_share_session=${session}` } });
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    const [url, options] = upstream.mock.calls.at(-1).arguments;
    assert.equal(new URL(url).search, forwarded);
    assert.equal(options.headers.get('Cookie'), `frame_share_session=${session}`);
  }
});

test('Home proxies share-save status with Library authorization only', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({ jobs: [] }));
  const path = '/v1/cloud-library/share-saves/status';
  const response = await send(path, { headers: { Authorization: 'Bearer test-library', Cookie: `frame_share_session=${session}` } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const [url, forwarded] = upstream.mock.calls.at(-1).arguments;
  assert.equal(new URL(url).pathname, path);
  assert.equal(forwarded.headers.get('Authorization'), 'Bearer test-library');
  assert.equal(forwarded.headers.get('Cookie'), null);
});

test('Home forwards the read-only account profile with account authorization', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({ items: [] }));
  const path = '/v1/account/profile';
  const response = await send(path, { headers: { Authorization: 'Bearer test-account', Cookie: 'unrelated=secret' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const [url, forwarded] = upstream.mock.calls.at(-1).arguments;
  assert.equal(url, backup + path);
  assert.equal(forwarded.headers.get('Authorization'), 'Bearer test-account');
  assert.equal(forwarded.headers.get('Cookie'), null);
  assert.equal((await send(path, { method: 'POST' })).status, 404);
  assert.equal(upstream.mock.callCount(), 1);
});

test('browser sign-in carries one host-only cookie and rejects a different web origin', async (t) => {
  const token = 'c'.repeat(43);
  const pair = `__Secure-uubright_browser=${token}`;
  const start = '/v1/browser-session/start';
  const resume = '/v1/browser-session/resume';
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{}', {
    headers: { 'Set-Cookie': `${pair}; Max-Age=2592000; Path=/v1/browser-session; Domain=uubright.com` },
  }));
  const post = (path, origin = home) => worker.fetch(new Request(home + path, {
    method: 'POST', headers: { Origin: origin, 'CF-Connecting-IP': '198.51.100.1',
      Cookie: `unrelated=secret; ${pair}; frame_share_session=${session}`,
      'X-UuBright-Browser-Session': 'expected-session' },
  }), { FRAME_PROXY_KEY: 'fixture' });
  assert.equal((await post(resume, 'https://example.test')).status, 403);
  assert.equal(upstream.mock.callCount(), 0);
  const result = await post(start);
  assert.equal(result.headers.get('Set-Cookie'),
    `${pair}; Max-Age=2592000; Path=/v1/browser-session; HttpOnly; Secure; SameSite=Lax`);
  assert.equal(upstream.mock.calls.at(-1).arguments[1].headers.get('Cookie'), null);
  assert.equal((await post(resume)).headers.get('Set-Cookie'), null);
  const forwarded = upstream.mock.calls.at(-1).arguments[1].headers;
  assert.equal(forwarded.get('Cookie'), pair);
  assert.equal(forwarded.get('Origin'), home);
  assert.equal(forwarded.get('X-UuBright-Browser-Session'), 'expected-session');
});

test('share unlock fails closed for a wrong origin, missing signing key, and unexpected cookie', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{}', {
    headers: { 'Set-Cookie': `frame_share_session=${session}; Path=/frame; Max-Age=90; Domain=uubright.com` },
  }));
  assert.equal((await unlock({ Origin: 'https://example.test' })).status, 403);
  assert.equal((await unlock({}, {})).status, 503);
  assert.equal((await send('/v1/frame/shares', { method: 'POST', headers: { Origin: home } })).status, 404);
  assert.equal((await send(sharePath + '/email/start', { method: 'POST', headers: { Origin: home } })).status, 404);
  assert.equal((await worker.fetch(new Request('https://photos.uubright.com' + sharePath))).status, 404);
  assert.equal(upstream.mock.callCount(), 0);
  const rejected = await unlock();
  assert.equal(rejected.status, 502);
  assert.equal(rejected.headers.get('Set-Cookie'), null);
});

test('temporary uploads and Keep forward only their required headers and private cookie', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{}', {
    headers: { 'Content-Disposition': 'attachment; filename="photos.zip"' },
  }));
  const uploadPath = '/frame/guest/shares/123e4567-e89b-42d3-a456-426614174000/photos';
  const headers = { Origin: home, 'CF-Connecting-IP': '198.51.100.1', Authorization: 'Bearer account',
    'X-Guest-Upload-Token': 'creator-token', 'X-Guest-Filename': 'test.jpg',
    Cookie: `site=secret; frame_share_session=${session}` };
  const write = (path, overrides = {}) => worker.fetch(new Request(home + path, {
    method: 'POST', headers: { ...headers, ...overrides },
  }), { FRAME_PROXY_KEY: 'secret' });
  assert.equal((await write(uploadPath, { Origin: 'https://example.test' })).status, 403);
  assert.equal((await write(uploadPath)).status, 200);
  let forwarded = upstream.mock.calls.at(-1).arguments[1].headers;
  assert.equal(forwarded.get('Authorization'), 'Bearer account');
  assert.equal(forwarded.get('X-Guest-Upload-Token'), 'creator-token');
  assert.equal(forwarded.get('X-Guest-Filename'), 'test.jpg');
  assert.equal(forwarded.get('Cookie'), null);
  assert.ok(forwarded.get('X-UuBright-Frame-Signature'));

  assert.equal((await write(sharePath + '/keep')).status, 200);
  forwarded = upstream.mock.calls.at(-1).arguments[1].headers;
  assert.equal(forwarded.get('Authorization'), 'Bearer account');
  assert.equal(forwarded.get('X-Guest-Upload-Token'), null);
  assert.equal(forwarded.get('Cookie'), `frame_share_session=${session}`);
  const zip = await send(sharePath + '/originals.zip', { headers });
  assert.equal(zip.headers.get('Content-Disposition'), 'attachment; filename="photos.zip"');
  assert.equal((await send('/frame/guest-attribution.js')).status, 200);
  assert.equal((await send('/frame/guest-ads.js')).status, 200);
  assert.equal((await send('/frame/guest-ads.js', { method: 'POST' })).status, 404);
  assert.equal((await send('/v1/cloud-library/token')).status, 404);
  assert.equal((await write('/v1/cloud-library/library-id/photos')).status, 404);
});

test('Home forwards only the published guest composer font', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () =>
    new Response('font', { headers: { 'Content-Type': 'font/woff2' } }));
  const path = '/frame/guest-font/Fraunces-600.woff2';
  const response = await send(path);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'font/woff2');
  assert.equal(upstream.mock.calls[0].arguments[0], backup + path);
  assert.equal((await send('/frame/guest-font/other.woff2')).status, 404);
  assert.equal((await send(path, { method: 'POST' })).status, 404);
  assert.equal(upstream.mock.callCount(), 1);
});

test('Home forwards the place script and only signed same-origin place POSTs', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{"places":[]}'));
  const path = '/frame/guest/places';
  const parameters = { method: 'POST', body: '{"query":"San Jose"}' };
  const headers = { Origin: home, 'CF-Connecting-IP': '198.51.100.1', Authorization: 'Bearer account',
    'Content-Type': 'application/json', Cookie: 'private=cookie' };
  const environment = { FRAME_PROXY_KEY: 'secret' };
  assert.equal((await send('/frame/place-names.js')).status, 200);
  assert.equal((await send(path)).status, 404);
  assert.equal((await worker.fetch(new Request(home + path, { ...parameters, headers: { ...headers, Origin: 'https://example.test' } }), environment)).status, 403);
  assert.equal((await worker.fetch(new Request(home + path, { ...parameters, headers }), {})).status, 503);
  assert.equal((await worker.fetch(new Request(home + path, { ...parameters, headers }), environment)).status, 200);
  const [url, forwarded] = upstream.mock.calls.at(-1).arguments;
  assert.equal(url, backup + path);
  assert.equal(forwarded.headers.get('Authorization'), 'Bearer account');
  assert.equal(forwarded.headers.get('Cookie'), null);
  assert.ok(forwarded.headers.get('X-UuBright-Frame-Signature'));
});

test('preview HEAD requests reach only the share page without credentials', async (t) => {
  const path = '/frame/share/01234567-89ab-cdef-0123-456789abcdef';
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  }));
  const response = await send(path + '?ref=test', { method: 'HEAD', headers: {
    Authorization: 'Bearer private', Cookie: 'frame_share_session=' + 'a'.repeat(43),
  } });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const [url, options] = upstream.mock.calls[0].arguments;
  assert.equal(url, backup + path);
  assert.equal(options.method, 'HEAD');
  assert.equal(options.headers.has('Authorization'), false);
  assert.equal(options.headers.has('Cookie'), false);
  assert.equal((await send(path + '/playlist', { method: 'HEAD' })).status, 404);
  assert.equal(upstream.mock.callCount(), 1);
});

test('Home keeps the gallery on its own origin and proxies only gallery operations', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{}', {
    headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'ignore=private', 'Cache-Control': 'public' },
  }));
  const library = '/v1/cloud-library/11111111-1111-4111-8111-111111111111';
  const album = library + '/albums/22222222-2222-4222-8222-222222222222';
  const photo = '33333333-3333-4333-8333-333333333333';
  const bearer = { Authorization: 'Bearer gallery-token', Origin: home, Cookie: 'unrelated=value' };
  assert.equal((await send('/library?from=share')).headers.get('location'), '/library/?from=share');
  assert.equal((await send('/library/?from=share&code=private&state=private')).status, 200);
  assert.equal(upstream.mock.calls[0].arguments[0], backup + '/library/');
  assert.equal((await send('/library/gallery.js')).status, 200);
  const listing = await send(library + '/photos?offset=100&filename=trip+day&unused=discard', { headers: bearer });
  const [address, init] = upstream.mock.calls.at(-1).arguments;
  assert.equal(address, backup + library + '/photos?offset=100&filename=trip+day');
  assert.equal(init.headers.get('Authorization'), 'Bearer gallery-token');
  assert.equal(init.headers.get('Cookie'), null);
  assert.equal(listing.headers.get('Set-Cookie'), null);
  assert.equal(listing.headers.get('Cache-Control'), 'private, no-store');
  for (const [method, path] of [['GET', library + '/photos/' + photo + '/thumbnail'],
    ['POST', library + '/albums'], ['PUT', album + '/photos/' + photo],
    ['PATCH', library + '/photos/' + photo + '/date'], ['DELETE', album],
  ]) assert.equal((await send(path, { method, headers: bearer })).status, 200, method + ' ' + path);
  const displayPath = library + '/photos/' + photo + '/display';
  const display = await send(displayPath, { headers: bearer });
  assert.equal(display.status, 200);
  assert.equal(display.headers.get('Cache-Control'), 'private, no-store');
  const [displayUrl, displayInit] = upstream.mock.calls.at(-1).arguments;
  assert.equal(displayUrl, backup + displayPath);
  assert.equal(displayInit.headers.get('Authorization'), 'Bearer gallery-token');
  assert.equal(displayInit.headers.get('Cookie'), null);

  for (const [method, suffix] of [['GET', '/plan'], ['POST', '/checkout'], ['POST', '/plan/cancel'], ['POST', '/onboarding-event']]) {
    const path = '/v1/cloud-library' + suffix;
    const result = await send(path, { method, headers: bearer });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
    const [url, init] = upstream.mock.calls.at(-1).arguments;
    assert.equal(url, backup + path);
    assert.equal(init.headers.get('Authorization'), 'Bearer gallery-token');
  }
  assert.equal((await send('/v1/cloud-library/checkout', { method: 'POST', headers: { Origin: 'https://other.test' } })).status, 403);
  const search = await send(library + '/search', { method: 'POST', headers: bearer, body: '{"query":"last year"}' });
  assert.equal(search.status, 200);
  assert.equal(search.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await send(library + '/search', { method: 'POST', headers: { Origin: 'https://other.test' } })).status, 403);
  for (const suffix of ['/cleanup/candidates', '/cleanup/delete']) {
    const path = library + suffix;
    assert.equal((await send(path, { method: 'POST', headers: bearer, body: '{}' })).status, 200);
    assert.equal((await send(path, { method: 'GET', headers: bearer })).status, 404);
    assert.equal((await send(path, { method: 'POST', headers: { Origin: 'https://other.test' } })).status, 403);
    assert.equal((await send(path, { method: 'POST' })).status, 403);
  }
  const calls = upstream.mock.callCount();
  assert.equal((await send(library + '/search-settings', { method: 'PUT', headers: bearer })).status, 404);
  assert.equal((await send(library + '/search-labels', { method: 'PUT', headers: bearer })).status, 404);
  assert.equal((await send(displayPath, { method: 'POST', headers: bearer })).status, 404);
  assert.equal((await send(library + '/photos', { method: 'POST', headers: bearer })).status, 404);
  assert.equal((await send(library, { method: 'DELETE', headers: bearer })).status, 404);
  assert.equal((await send(album, { method: 'DELETE', headers: { Origin: 'https://other.test' } })).status, 403);
  assert.equal((await send(album, { method: 'DELETE' })).status, 403);
  assert.equal(upstream.mock.callCount(), calls);
});

test('Cloud Library accepts streamed phone uploads only from the Home origin', async (t) => {
  const bytes = new Uint8Array([1, 2, 3, 255]);
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'PUT') {
      assert.equal(options.headers.get('Content-Type'), 'application/octet-stream');
      assert.deepEqual(new Uint8Array(await new Response(options.body).arrayBuffer()), bytes);
    }
    return new Response('{}');
  });
  const root = '/v1/cloud-library';
  const id = '11111111-1111-4111-8111-111111111111';
  const upload = `${root}/${id}/photos/${id}/upload/${id}`;
  const headers = { Authorization: 'Bearer gallery-token', Origin: home, 'Content-Type': 'application/octet-stream' };
  for (const [method, path, body] of [['POST', root, '{}'], ['POST', `${root}/${id}/source-files`, '{}'],
    ['PUT', upload, bytes], ['POST', `${root}/${id}/source-files/discard`, '{}']]) {
    assert.equal((await send(path, { method, headers, body })).status, 200);
    assert.equal((await send(path, { method, headers: { Origin: 'https://elsewhere.test' }, body })).status, 403);
    assert.equal((await send(path, { method, body })).status, 403);
  }
  assert.equal((await send('/library/phone-upload.js')).status, 200);
  assert.equal((await send(upload.replace(id, 'bad-id'), { method: 'PUT', headers, body: bytes })).status, 404);
  assert.equal((await send('/library/phone-check-ready')).status, 200);
  assert.equal((await send('/library/ort-wasm-simd-threaded.wasm')).headers.get('Cache-Control'), 'public, max-age=3600');
  assert.equal(upstream.mock.callCount(), 7);
});

test('Home serves short TV and share URLs without redirecting', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('Page', {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  }));
  for (const [path, forwarded] of [['/share', '/frame/guest'], ['/tv', '/frame/watch.html']]) {
    for (const method of ['GET', 'HEAD']) {
      const response = await send(path + '?code=browser-only', { method });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('location'), null);
      assert.equal(await response.text(), method === 'HEAD' ? '' : 'Page');
      assert.equal(upstream.mock.calls.at(-1).arguments[0], backup + forwarded);
      assert.equal(upstream.mock.calls.at(-1).arguments[1].method, path === '/tv' ? 'GET' : method);
    }
    assert.equal((await send(path, { method: 'POST' })).status, 404);
  }
  assert.equal((await send('/frame/guest/shares', { method: 'HEAD' })).status, 404);
  assert.equal(upstream.mock.callCount(), 4);
});

test('legacy creator URLs preserve query parameters on the move to /share', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('Unexpected upstream call'));
  const query = '?utm_source=old-link&code=browser-only&state=callback';
  for (const path of ['/frame/guest', '/frame/guest/', '/frame/guest.html', '/share/']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await send(path + query, { method });
      assert.equal(response.status, 308);
      assert.equal(response.headers.get('location'), '/share' + query);
    }
  }
  const tv = await send('/tv/');
  assert.equal(tv.headers.get('location'), '/tv');
  assert.equal(upstream.mock.callCount(), 0);
});

test('Home proxies temporary TV pairing with scoped credentials and signed writes', async (t) => {
  const { createHmac } = await import('node:crypto');
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const code = 'd'.repeat(43);
  const token = 't'.repeat(43);
  const displayRoot = '/frame/guest/display';
  const environment = { FRAME_PROXY_KEY: 'secret' };
  for (const path of ['/frame/watch.html', '/frame/watch.js']) {
    assert.equal((await send(path)).status, 200);
    assert.equal(upstream.mock.calls.at(-1).arguments[0], backup + path);
  }

  const request = (path, headers = {}, method = 'POST', env = environment) => worker.fetch(new Request(home + path, {
    method, headers: { Origin: home, 'CF-Connecting-IP': '198.51.100.1', ...headers },
  }), env);
  const approvalPaths = [
    sharePath + '/display/lookup',
    sharePath + '/display/approve',
    sharePath + '/display/' + code + '/stop',
  ];
  const displayPaths = [
    displayRoot + '/request', displayRoot + '/status/' + code,
    displayRoot + '/heartbeat', displayRoot + '/end',
  ];
  for (const path of [...approvalPaths, ...displayPaths]) {
    const approvals = approvalPaths.includes(path);
    const response = await request(path, {
      Authorization: 'Bearer ' + token,
      Cookie: 'unrelated=private; frame_share_session=' + session,
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    const [url, options] = upstream.mock.calls.at(-1).arguments;
    assert.equal(url, backup + path);
    assert.equal(options.headers.get('Cookie'), approvals ? 'frame_share_session=' + session : null);
    assert.equal(options.headers.get('Authorization'), approvals ? null : 'Bearer ' + token);
    const timestamp = options.headers.get('X-UuBright-Frame-Time');
    const signature = createHmac('sha256', 'secret').update([timestamp, '198.51.100.1', 'POST', path].join('\n')).digest('hex');
    assert.equal(options.headers.get('X-UuBright-Frame-Signature'), signature);
  }
  for (const path of [sharePath + '/playlist', sharePath + '/photo/' + 'a'.repeat(32) + '/' + 'b'.repeat(64), sharePath + '/info']) {
    await request(path, { Authorization: 'Bearer ' + token }, 'GET');
    const headers = upstream.mock.calls.at(-1).arguments[1].headers;
    assert.equal(headers.get('Authorization'), path.endsWith('/info') ? null : 'Bearer ' + token);
  }
  const count = upstream.mock.callCount();
  assert.equal((await request(displayPaths[0], { Origin: 'https://example.test' })).status, 403);
  assert.equal((await request(approvalPaths[0], {}, 'POST', {})).status, 503);
  assert.equal((await request(displayPaths[0], {}, 'GET')).status, 404);
  assert.equal((await request(displayRoot + '/status/short')).status, 404);
  assert.equal((await request(sharePath + '/display/extra')).status, 404);
  assert.equal(upstream.mock.callCount(), count);
});

test('Home signs the edge IP on temporary share playlist GETs only', async (t) => {
  const { createHmac } = await import('node:crypto');
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  for (const [path, signed] of [
    [sharePath + '/playlist', true],
    [sharePath + '/info', false],
    [sharePath + '/photo/' + 'a'.repeat(32) + '/' + 'b'.repeat(64), false],
  ]) {
    const response = await worker.fetch(new Request(home + path, { headers: {
      'CF-Connecting-IP': '2001:db8::1',
      'X-Forwarded-For': '198.51.100.1',
      'X-UuBright-Frame-Signature': 'untrusted',
    } }), { FRAME_PROXY_KEY: 'secret' });
    assert.equal(response.status, 200);
    const [url, { headers }] = upstream.mock.calls.at(-1).arguments;
    assert.equal(url, backup + path);
    assert.equal(headers.get('X-Forwarded-For'), null);
    if (signed) {
      const timestamp = headers.get('X-UuBright-Frame-Time');
      const expected = createHmac('sha256', 'secret').update([timestamp, '2001:db8::1', 'GET', path].join('\n')).digest('hex');
      assert.equal(headers.get('X-UuBright-Frame-Client'), '2001:db8::1');
      assert.equal(headers.get('X-UuBright-Frame-Signature'), expected);
    } else {
      assert.equal(headers.get('X-UuBright-Frame-Client'), null);
      assert.equal(headers.get('X-UuBright-Frame-Signature'), null);
    }
  }
});

test('robots.txt allows crawlers to retrieve the current policy over GET and HEAD', async (t) => {
  const fetchAsset = t.mock.fn(async request => {
    assert.equal(request.url, home + '/robots.txt');
    return new Response(request.method === 'HEAD' ? null : 'User-agent: *\nAllow: /\n', {
      headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'public, max-age=14400' },
    });
  });
  const env = { ASSETS: { fetch: fetchAsset } };
  for (const method of ['GET', 'HEAD']) {
    const response = await worker.fetch(new Request(home + '/robots.txt?refresh=1', { method }), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Content-Type'), 'text/plain');
    assert.equal(await response.text(), method === 'GET' ? 'User-agent: *\nAllow: /\n' : '');
  }
});

test('Home forwards anonymous visit events only from Home', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const post = (origin, extra = {}) => worker.fetch(new Request(home + '/v1/guest/events', {
    method: 'POST',
    headers: { ...extra, Authorization: "Bearer ignored", Origin: origin, 'CF-Connecting-IP': '198.51.100.1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'landing_viewed', source: 'other' }),
  }), { FRAME_PROXY_KEY: 'secret' });
  assert.equal((await post('https://example.org')).status, 403);
  for (const key of ['Sec-GPC', 'DNT']) {
    assert.deepEqual(await (await post(home, { [key]: '1' })).json(), { accepted: 0 });
  }
  assert.equal((await post(home)).status, 200);
  assert.equal(upstream.mock.calls.length, 1);
  const [, init] = upstream.mock.calls[0].arguments;
  assert.equal(init.headers.get('Authorization'), null);
  assert.equal(init.headers.get('Content-Type'), 'application/json');
  assert.ok(init.headers.get('X-UuBright-Frame-Signature'));
});
