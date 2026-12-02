// Frame only. The marketing site remains static and backup API routes are excluded.
const HOME = 'https://home.uubright.com';
const BACKUP = 'https://backup.uubright.com';
const readPaths = [
  /^\/frame\/(?:index\.html|player\.(?:js|css)|sw\.js|manifest\.webmanifest|icon\.png|tv\.(?:html|js)|approve\.(?:html|js)|occasion\.js|remote\.js|sign-in\.js|guide\.(?:html|css))?$/,
  /^\/frame\/control\/(?:index\.html|controller\.(?:js|css)|manifest\.webmanifest)?$/,
  /^\/frame\/(?:playlist|photo\/[0-9a-f]{32}\/[0-9a-f]{64}|tv\/qr\/[A-Za-z0-9_-]{43})$/,
  /^\/phone\/inbox\.js$/,
  /^\/v1\/(?:capabilities|frame\/tv\/[A-Za-z0-9_-]{43}|frame\/control\/displays(?:\/[12]\/commands\/[0-9a-f-]{36})?)$/,
];
const writePaths = [
  /^\/frame\/(?:display\/request|tv\/request|tv\/status\/[A-Za-z0-9_-]{43}|pair|control\/poll)$/,
  /^\/v1\/(?:auth\/(?:authorize|token|email\/(?:start|verify))|devices(?:\/session\/(?:refresh|revoke))?)$/,
  /^\/v1\/frame\/(?:display\/lookup|tv\/[A-Za-z0-9_-]{43}|control\/displays\/[12]\/commands)$/,
];
const requestHeaders = ['accept', 'authorization', 'content-type', 'idempotency-key', 'x-mymedia-frame-protocol', 'range'];
const responseHeaders = ['accept-ranges', 'content-range', 'content-type', 'content-security-policy',
  'referrer-policy', 'retry-after', 'www-authenticate', 'x-content-type-options', 'x-mymedia-frame-access',
  'x-mymedia-frame-beta'];
const error = (status, message) => new Response(message, { status, headers: { 'Cache-Control': 'private, no-store' } });

function allowed(method, path) {
  if (method === 'GET') return readPaths.some(pattern => pattern.test(path));
  if (method === 'POST') return writePaths.some(pattern => pattern.test(path));
  return method === 'PATCH' && /^\/v1\/frame\/control\/displays\/[12]$/.test(path);
}

export default {
  async fetch(request) {
    const { origin, pathname, search } = new URL(request.url);
    const slashless = pathname === '/frame' || pathname === '/frame/control';
    if (origin !== HOME) {
      if (request.method === 'GET' && (slashless || (pathname.startsWith('/frame/') && allowed('GET', pathname)))) {
        return new Response(null, {
          status: 302,
          headers: { Location: BACKUP + pathname + (slashless ? '/' : '') + search, 'Cache-Control': 'private, no-store' },
        });
      }
      return error(404, 'Frame route unavailable.');
    }
    if (request.method === 'GET' && slashless) {
      return new Response(null, {
        status: 308, headers: { Location: pathname + '/' + search, 'Cache-Control': 'private, no-store' },
      });
    }
    if (!allowed(request.method, pathname)) return error(404, 'Frame route unavailable.');
    const caller = request.headers.get('Origin');
    if (request.method !== 'GET' && caller && caller !== HOME) return error(403, 'Wrong Frame origin.');

    const upstreamHeaders = new Headers();
    for (const name of requestHeaders) {
      const value = request.headers.get(name);
      if (value !== null) upstreamHeaders.set(name, value);
    }
    // Never proxy visitor cookies, arbitrary origins, or upstream redirects.
    // Only the QR endpoint uses query parameters server-side. Sign-in return
    // codes stay in the browser and never go through the origin request.
    const query = pathname.startsWith('/frame/tv/qr/') ? search : '';
    const upstream = await fetch(BACKUP + pathname + query, {
      method: request.method, headers: upstreamHeaders, body: request.body, redirect: 'manual',
      cf: { cacheEverything: false, cacheTtl: -1 },
    }).catch(() => null);
    if (!upstream || (upstream.status >= 300 && upstream.status < 400)) return error(502, 'Frame service unavailable.');

    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
    for (const name of responseHeaders) {
      const value = upstream.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
