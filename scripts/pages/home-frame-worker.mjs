// Forward Frame and Cloud Library web routes. The marketing site remains static.
const HOME = 'https://home.uubright.com';
const BACKUP = 'https://backup.uubright.com';
const shareRoot = '/frame/share/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const sharePage = new RegExp(`^${shareRoot}$`);
const sharePlaylist = new RegExp(`^${shareRoot}/playlist$`);
const sharePhoto = new RegExp(`^${shareRoot}/photo/[0-9a-f]{32}/[0-9a-f]{64}$`);
const isShareMedia = pathname => sharePlaylist.test(pathname) || sharePhoto.test(pathname);
const guestOwnerRoot = '/frame/guest/shares/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const recipientZip = new RegExp(`^${shareRoot}/originals\\.zip$`);
const recipientKeep = new RegExp(`^${shareRoot}/keep$`);
const recipientReport = new RegExp(`^${shareRoot}/report$`);
const temporaryRoot = guestOwnerRoot.replace('/shares/', '/temporary/');
const guestOwnerZip = new RegExp(`^${guestOwnerRoot}/originals\\.zip$`);
const guestOwnerWrite = new RegExp(`^(?:${guestOwnerRoot}/(?:photos|publish|keep)|${temporaryRoot}/(?:photos|publish))$`);
const guestOwnerDelete = new RegExp(`^(?:${guestOwnerRoot}|${temporaryRoot})$`);
const shareUnlock = new RegExp(`^${shareRoot}/unlock$`);
const shareDisplay = new RegExp(`^${shareRoot}/display/(?:lookup|approve|[A-Za-z0-9_-]{43}/stop)$`);
const guestDisplay = /^\/frame\/guest\/display\/(?:request|status\/[A-Za-z0-9_-]{43}|heartbeat|end)$/;
const displayBearer = /^Bearer [A-Za-z0-9_-]{43}$/i;
const browserSession = /^\/v1\/browser-session\/(?:start|resume)$/;
const browserCookie = /^__Secure-uubright_browser=[A-Za-z0-9_-]{43}$/;
const shareCookie = /^frame_share_session=[A-Za-z0-9_-]{43}$/;
const legalPage = /^\/frame\/legal\/(?:terms|privacy)$/;
const id = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const libraryRoot = '/v1/cloud-library';
const library = `${libraryRoot}/${id}`;
const album = `${library}/albums/${id}`;
const member = `${album}/photos/${id}`;
const galleryAsset = /^\/library\/(?:index\.html|gallery\.(?:js|css)|phone-(?:upload\.js|check\.js|check-ready))?$/;
const phoneCheckAsset = /^\/library\/(?:ort\.wasm\.min\.mjs|ort-wasm-simd-threaded\.(?:wasm|mjs)|upload-content-mobilenet-v2\.onnx|phone-check-notices\.txt)$/;
const libraryList = new RegExp(`^(?:${library}|${album})/photos$`);
const libraryMethods = {
  GET: new RegExp(`^(?:${libraryRoot}(?:/plan|/share-saves/status)?|${library}/(?:albums|frame-displays)|${library}/photos/${id}/(?:thumbnail|original|display|sources))$`),
  POST: new RegExp(`^(?:${libraryRoot}(?:/checkout|/plan/cancel|/onboarding-event)?|${library}/(?:albums|search|source-files(?:/discard)?|cleanup/(?:candidates|delete))|${album}/frame)$`),
  PUT: new RegExp(`^(?:${library}/albums/order|${album}/photos/order|${member}|${library}/photos/${id}/upload/${id})$`),
  PATCH: new RegExp(`^(?:${album}|${library}/photos/${id}/date)$`),
  DELETE: new RegExp(`^(?:${album}|${member})$`),
};
const readPaths = [
  /^\/frame\/share\.(?:html|js|css)$/,
  /^\/frame\/share\/return(?:\.js)?$/,
  legalPage, /^\/frame\/(?:legal\.css|place-names\.js)$/,
  new RegExp(`^${shareRoot}(?:/info)?$`),
  sharePlaylist, sharePhoto, recipientZip, guestOwnerZip, galleryAsset, phoneCheckAsset,
  /^\/frame\/watch\.(?:html|js)$/,
  /^\/frame\/guest(?:\.html|\.js|\.css|-(?:attribution|ads)\.js|\/shares)?$/,
  /^\/frame\/guest-font\/Fraunces-600\.woff2$/,
  /^\/v1\/account(?:\/profile)?$/,
  /^\/frame\/(?:index\.html|player\.(?:js|css)|sw\.js|manifest\.webmanifest|icon\.png|tv\.(?:html|js)|approve\.(?:html|js)|occasion\.js|remote\.js|sign-in\.js|guide\.(?:html|css))?$/,
  /^\/frame\/control\/(?:index\.html|controller\.(?:js|css)|manifest\.webmanifest)?$/,
  /^\/frame\/(?:playlist|photo\/[0-9a-f]{32}\/[0-9a-f]{64}|tv\/qr\/[A-Za-z0-9_-]{43})$/,
  /^\/phone\/inbox\.js$/,
  /^\/v1\/(?:capabilities|frame\/tv\/[A-Za-z0-9_-]{43}|frame\/control\/displays(?:\/[12]\/commands\/[0-9a-f-]{36})?)$/,
];
const writePaths = [
  browserSession,
  shareUnlock, recipientKeep, recipientReport, guestOwnerWrite, shareDisplay, guestDisplay,
  /^\/frame\/guest\/(?:shares|temporary|places)$/,
  /^\/v1\/(?:guest\/events|cloud-library\/token)$/,
  /^\/frame\/(?:display\/request|tv\/request|tv\/status\/[A-Za-z0-9_-]{43}|pair|control\/poll)$/,
  /^\/v1\/(?:auth\/(?:authorize|token|email\/(?:start|verify))|devices(?:\/session\/(?:refresh|revoke))?)$/,
  /^\/v1\/frame\/(?:display\/lookup|tv\/[A-Za-z0-9_-]{43}|control\/displays\/[12]\/commands)$/,
];
const requestHeaders = ['accept', 'authorization', 'content-type', 'user-agent', 'idempotency-key', 'x-mymedia-frame-protocol', 'range', 'x-guest-upload-token', 'x-guest-filename'];
const responseHeaders = ['accept-ranges', 'content-range', 'content-type', 'content-disposition', 'content-security-policy',
  'referrer-policy', 'retry-after', 'www-authenticate', 'x-content-type-options', 'x-mymedia-frame-access',
  'x-mymedia-frame-beta'];
const error = (status, message) => new Response(message, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function missingRoute(request, env, { origin, pathname }) {
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff' };
  if (pathname === '/v1' || pathname.startsWith('/v1/')) {
    return Response.json({ detail: 'Not Found' }, { status: 404, headers });
  }
  const acceptsHtml = request.headers.get('Accept')?.split(',').some(value => value.split(';', 1)[0].trim() === 'text/html');
  if ((request.method === 'GET' || request.method === 'HEAD') && acceptsHtml && env.ASSETS) {
    const page = await env.ASSETS.fetch(new URL('/404', origin)).catch(() => null);
    if (page?.headers.get('Content-Type')?.startsWith('text/html')) {
      return new Response(request.method === 'HEAD' ? null : page.body,
        { status: 404, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', Vary: 'Accept' } });
    }
  }
  return error(404, 'Frame route unavailable.');
}

function allowed(method, path) {
  if ((method === 'GET' && libraryList.test(path)) || (Object.hasOwn(libraryMethods, method) && libraryMethods[method].test(path))) return true;
  if (method === 'GET') return readPaths.some(pattern => pattern.test(path));
  if (method === 'HEAD') return sharePage.test(path) || path === '/frame/guest' || path === '/frame/guest.html';
  if (method === 'POST') return writePaths.some(pattern => pattern.test(path));
  if (method === 'DELETE') return guestOwnerDelete.test(path);
  return method === 'PATCH' && /^\/v1\/frame\/control\/displays\/[12]$/.test(path);
}

function unlockCookie(value, path) {
  if (!value) return null;
  const [pair, ...attributes] = value.split(';').map(part => part.trim());
  if (!shareCookie.test(pair) || !attributes.includes(`Path=${path}`)) return null;
  const maxAge = attributes.find(part => /^Max-Age=[1-9][0-9]{0,5}$/.test(part));
  if (!maxAge || Number(maxAge.split('=')[1]) > 604800 || attributes.some(part => part.includes(','))) return null;
  // Issue a host-only cookie for this Home share, irrespective of other upstream attributes.
  return `${pair}; ${maxAge}; Path=${path}; HttpOnly; Secure; SameSite=Lax`;
}

function browserSessionCookie(value) {
  if (!value) return null;
  const [pair, ...attributes] = value.split(';').map(part => part.trim());
  if (!browserCookie.test(pair) || !attributes.includes('Path=/v1/browser-session')) return null;
  const maxAge = attributes.find(part => /^Max-Age=[1-9][0-9]{0,6}$/.test(part));
  if (!maxAge || Number(maxAge.split('=')[1]) > 2592000 || attributes.some(part => part.includes(','))) return null;
  return `${pair}; ${maxAge}; Path=/v1/browser-session; HttpOnly; Secure; SameSite=Lax`;
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    const { origin, pathname, search } = url;
    if (pathname === '/robots.txt' && (request.method === 'GET' || request.method === 'HEAD') && env.ASSETS) {
      const asset = await env.ASSETS.fetch(new Request(new URL(pathname, origin), { method: request.method }));
      const headers = new Headers(asset.headers);
      headers.set('Cache-Control', 'no-store');
      return new Response(request.method === 'HEAD' ? null : asset.body, { status: asset.status, headers });
    }
    const isShare = pathname.startsWith('/frame/share/');
    const unlocking = request.method === 'POST' && shareUnlock.test(pathname);
    const browserPost = request.method === 'POST' && browserSession.test(pathname);
    const guestWrite = request.method === 'POST' && (
      recipientKeep.test(pathname) || recipientReport.test(pathname) || guestOwnerWrite.test(pathname) ||
      shareDisplay.test(pathname) || guestDisplay.test(pathname) ||
      pathname === '/frame/guest/shares' || pathname === '/frame/guest/temporary' || pathname === '/frame/guest/places' || pathname === '/v1/guest/events'
    );
    const slashless = pathname === '/frame' || pathname === '/frame/control';
    const libraryWrite = request.method !== 'GET' && (pathname === libraryRoot || pathname.startsWith(libraryRoot + '/'));
    if (origin !== HOME) {
      if (!isShare && request.method === 'GET' && (slashless || (pathname.startsWith('/frame/') && allowed('GET', pathname)))) {
        return new Response(null, {
          status: 302,
          headers: { Location: BACKUP + pathname + (slashless ? '/' : '') + search, 'Cache-Control': 'private, no-store' },
        });
      }
      return missingRoute(request, env, url);
    }
    if (request.method === 'GET' && (slashless || pathname === '/library')) {
      return new Response(null, {
        status: 308, headers: { Location: pathname + '/' + search, 'Cache-Control': 'private, no-store' },
      });
    }
    const publicPage = request.method === 'GET' || request.method === 'HEAD';
    if (publicPage && ['/frame/guest', '/frame/guest/', '/frame/guest.html', '/share/', '/tv/'].includes(pathname)) {
      const canonical = pathname === '/tv/' ? '/tv' : '/share';
      return new Response(null, {
        status: 308, headers: { Location: canonical + search, 'Cache-Control': 'private, no-store' },
      });
    }
    const alias = publicPage && (pathname === '/share' || pathname === '/tv');
    if (!alias && !allowed(request.method, pathname)) return missingRoute(request, env, url);
    const caller = request.headers.get('Origin');
    if (((unlocking || guestWrite || libraryWrite || browserPost) && caller !== HOME) || (request.method !== 'GET' && caller && caller !== HOME)) {
      return error(403, 'Wrong Frame origin.');
    }
    const usageCount = pathname === '/v1/guest/events';
    if (usageCount && (request.headers.get('Sec-GPC') === '1' || request.headers.get('DNT') === '1')) {
      return Response.json({ accepted: 0 }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const signClient = request.method === 'POST' || (request.method === 'GET' && sharePlaylist.test(pathname));
    const address = signClient ? request.headers.get('CF-Connecting-IP') : null;
    if ((unlocking || guestWrite || browserPost) && (!env.FRAME_PROXY_KEY || !address)) return error(503, 'Frame sharing is unavailable.');

    const upstreamHeaders = new Headers();
    for (const name of requestHeaders) {
      if (usageCount && name !== 'content-type') continue;
      if (name.startsWith('x-guest-') && !guestOwnerZip.test(pathname) &&
          !guestOwnerWrite.test(pathname) && !guestOwnerDelete.test(pathname)) continue;
      const value = request.headers.get(name);
      if (value === null) continue;
      if (isShare && name === 'authorization' && !recipientZip.test(pathname) && !recipientKeep.test(pathname) &&
          !(request.method === 'GET' && isShareMedia(pathname) && displayBearer.test(value))) continue;
      upstreamHeaders.set(name, value);
    }
    if ((request.method === 'GET' && (isShareMedia(pathname) || recipientZip.test(pathname))) ||
        (request.method === 'POST' && (recipientKeep.test(pathname) || shareDisplay.test(pathname)))) {
      const cookie = (request.headers.get('Cookie') || '').split(';').map(part => part.trim()).find(part => shareCookie.test(part));
      if (cookie) upstreamHeaders.set('Cookie', cookie);
    }
    if (browserPost) {
      upstreamHeaders.set('Origin', HOME);
      if (pathname.endsWith('/resume')) {
        const cookie = (request.headers.get('Cookie') || '').split(';').map(part => part.trim()).find(part => browserCookie.test(part));
        if (cookie) upstreamHeaders.set('Cookie', cookie);
        const expected = request.headers.get('X-UuBright-Browser-Session');
        if (expected !== null) upstreamHeaders.set('X-UuBright-Browser-Session', expected);
      }
    }
    if (address && env.FRAME_PROXY_KEY) {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.FRAME_PROXY_KEY),
        { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const payload = new TextEncoder().encode([timestamp, address, request.method, pathname].join('\n'));
      const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, payload));
      upstreamHeaders.set('X-UuBright-Frame-Client', address);
      upstreamHeaders.set('X-UuBright-Frame-Time', timestamp);
      upstreamHeaders.set('X-UuBright-Frame-Signature', Array.from(signature, byte => byte.toString(16).padStart(2, '0')).join(''));
    }
    // Sign-in return codes stay in the browser. The legal pages only need v.
    let query = pathname.startsWith('/frame/tv/qr/') ? search : '';
    if (request.method === 'GET' && sharePhoto.test(pathname)) {
      const size = url.searchParams.get('size');
      if (['thumbnail', 'preview', 'detail'].includes(size)) query = '?size=' + size;
    }
    if (request.method === 'GET' && libraryList.test(pathname)) {
      const filters = new URLSearchParams(search);
      const forwarded = new URLSearchParams();
      for (const key of ['limit', 'offset', 'order', 'filename', 'date']) {
        if (filters.has(key)) forwarded.set(key, filters.get(key));
      }
      query = forwarded.size ? `?${forwarded}` : '';
    }
    if (legalPage.test(pathname)) {
      const version = new URLSearchParams(search).get('v') ?? '';
      if (/^[A-Za-z0-9._-]{1,40}$/.test(version)) query = '?v=' + version;
    }
    const upstreamPath = alias ? (pathname === '/share' ? '/frame/guest' : '/frame/watch.html') : pathname;
    // The Frame asset route serves GET. A public HEAD on /tv returns only its headers.
    const upstreamMethod = pathname === '/tv' && alias ? 'GET' : request.method;
    const upstream = await fetch(BACKUP + upstreamPath + query, {
      method: upstreamMethod, headers: upstreamHeaders, body: request.body, redirect: 'manual',
      cf: { cacheEverything: false, cacheTtl: -1 },
    }).catch(() => null);
    if (!upstream || (upstream.status >= 300 && upstream.status < 400)) return error(502, 'Frame service unavailable.');
    if (request.method === 'HEAD' && upstreamMethod === 'GET') await upstream.body?.cancel();

    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
    for (const name of responseHeaders) {
      const value = upstream.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    if (phoneCheckAsset.test(pathname) && upstream.ok) headers.set('Cache-Control', 'public, max-age=3600');
    if (unlocking && upstream.ok) {
      const cookie = unlockCookie(upstream.headers.get('Set-Cookie'), pathname.slice(0, -'/unlock'.length));
      if (!cookie) return error(502, 'Frame sharing is unavailable.');
      headers.set('Set-Cookie', cookie);
    }
    if (browserPost && pathname.endsWith('/start') && upstream.ok) {
      const cookie = browserSessionCookie(upstream.headers.get('Set-Cookie'));
      if (!cookie) return error(502, 'Browser sign-in is unavailable.');
      headers.set('Set-Cookie', cookie);
    }
    return new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers });
  },
};
