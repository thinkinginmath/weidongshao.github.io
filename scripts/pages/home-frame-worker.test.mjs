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
    ['GET', '/v1/account', 404],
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

test('POST forwards an authenticated address from Cloudflare only', async (t) => {
  const { createHmac } = await import('node:crypto');
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const path = '/frame/display/request';
  await worker.fetch(new Request(home + path, {
    method: 'POST', headers: {
      'CF-Connecting-IP': '198.51.100.1',
      'X-UuBright-Frame-Client': '192.0.2.1',
      'X-UuBright-Frame-Signature': 'untrusted',
    },
  }), { FRAME_PROXY_KEY: 'secret' });
  const headers = upstream.mock.calls[0].arguments[1].headers;
  const address = headers.get('X-UuBright-Frame-Client');
  const time = headers.get('X-UuBright-Frame-Time');
  assert.equal(address, '198.51.100.1');
  const expected = createHmac('sha256', 'secret').update([time, address, 'POST', path].join('\n')).digest('hex');
  assert.equal(headers.get('X-UuBright-Frame-Signature'), expected);
});
