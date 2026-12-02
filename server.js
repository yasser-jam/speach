import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode-terminal/vendor/QRCode/index.js';
import QRCorrection from 'qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel.js';
import { createSession, SessionError } from './lib/session.js';
import { createHostedStore } from './lib/hosted-session.js';
import { defaultSettings } from './public/content.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const guestCookie = 'speacah_guest';
const adminCookie = 'speacah_admin';
const adminLifetime = 8 * 60 * 60;
const guestLifetime = 60 * 60 * 24 * 30;
const hardHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self'; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; worker-src 'self'",
};

function configuredOrigin(value) {
  if (!value) return null;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash || url.origin.length > 200) {
    throw new Error('PUBLIC_BASE_URL must be an HTTP(S) origin with no path, query, or credentials');
  }
  return url.origin;
}

function qrGraphic(url) {
  const qr = new QRCode(-1, QRCorrection.M);
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount() + 8;
  const cells = qr.modules.flatMap((row, y) => row.flatMap((dark, x) => dark ? ['M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z'] : []));
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="#07151e" d="' + cells.join('') + '"/></svg>';
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function body(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new SessionError(415, 'صيغة الطلب غير مدعومة.');
  const chunks = [];
  let size = 0;
  let oversized = false;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) oversized = true;
    if (!oversized) chunks.push(chunk);
  }
  if (oversized) throw new SessionError(413, 'حجم الطلب أكبر من المسموح.');
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error();
    return data;
  } catch {
    throw new SessionError(400, 'تعذّر قراءة الطلب.');
  }
}

function same(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const passwordDigest = value => createHash('sha256').update(value, 'utf8').digest('hex');

export function createApp({ password, publicBaseUrl, dataFile, hosted, settings = defaultSettings }) {
  const publicOrigin = configuredOrigin(publicBaseUrl);
  const adminDigest = password ? passwordDigest(password) : null;
  const session = hosted || createSession(dataFile, settings);
  const liveReady = !hosted || (hosted.available && Boolean(adminDigest));
  const streams = new Set();
  const guests = new Map();
  const qrCache = new Map();
  const loginAttempts = new Map();
  const blockedAdminTokens = new Map();
  const instance = randomUUID();
  let sequence = 0;
  const paths = new Map([
    ...['/', '/display', '/join', '/admin'].map(route => [route, 'index.html']),
    ...['/app.js', '/ui.js', '/display.js', '/join.js', '/admin.js', '/content.js', '/app.css', '/sw.js'].map(route => [route, route.slice(1)]),
    ...readdirSync(resolve(root, 'public/assets')).map(file => ['/assets/' + file, 'assets/' + file]),
  ]);

  function sign(kind, value) {
    return createHmac('sha256', session.secret).update(kind + ':' + value).digest('base64url');
  }

  function signedCookie(req, kind) {
    if (!session.secret) return null;
    const token = (req.headers.cookie || '').split(/;\s*/).find(pair => pair.startsWith(kind + '='))?.slice(kind.length + 1);
    if (!token || token.length > 200) return null;
    const separator = token.lastIndexOf('.');
    if (separator <= 0) return null;
    const value = token.slice(0, separator);
    return same(sign(kind, value), token.slice(separator + 1)) ? value : null;
  }

  function admin(req) {
    if (!adminDigest) return null;
    const token = signedCookie(req, adminCookie);
    if (!token || blockedAdminTokens.has(token)) return null;
    const [expires, , stamp] = token.split(':');
    if (Number(expires) <= Date.now() || !same(stamp || '', sign('password', adminDigest))) return null;
    return token;
  }

  function setCookie(req, res, name, value, maxAge) {
    const secure = hosted || publicOrigin?.startsWith('https:') || req.socket.encrypted;
    const path = name === adminCookie ? '/api' : '/';
    res.setHeader('Set-Cookie', name + '=' + (value ? value + '.' + sign(name, value) : '') +
      '; Path=' + path + '; Max-Age=' + maxAge + '; SameSite=Lax; HttpOnly' + (secure ? '; Secure' : ''));
  }

  function originFor(req) {
    if (publicOrigin) return publicOrigin;
    const host = req.headers.host || 'localhost';
    if (!/^(?:[\w.-]+|\[[0-9a-f:]+\])(?::\d{1,5})?$/i.test(host) || host.length > 200) {
      throw new SessionError(400, 'عنوان الخادم غير صالح.');
    }
    return new URL((hosted || req.socket.encrypted ? 'https://' : 'http://') + host).origin;
  }

  function assertOrigin(req) {
    if (req.headers.origin !== originFor(req) || req.headers['sec-fetch-site'] === 'cross-site') {
      throw new SessionError(403, 'تعذّر التحقق من مصدر الطلب.');
    }
  }

  function requireLive() {
    if (!liveReady) throw new SessionError(503, 'لم تُهيّأ خدمة الجلسة المباشرة بعد. يمكنك تشغيل العرض الاحتياطي.');
  }

  function stateFor(participant) {
    if (hosted) return hosted.snapshot(participant);
    return { ...session.snapshot({ connected: guests.size, participant }), instance, sequence: ++sequence };
  }

  function sendEvent(stream, event) {
    if (stream.res.writableEnded || stream.res.destroyed) return;
    if (stream.res.writableLength > 65536) stream.res.destroy();
    else stream.res.write(event);
  }

  function sendState(stream, state) {
    sendEvent(stream, 'data: ' + JSON.stringify(state) + '\n\n');
  }

  function broadcast() {
    const common = stateFor();
    const personal = new Map();
    for (const stream of streams) {
      if (stream.role === 'admin' && !admin(stream.req)) {
        stream.res.write('event: auth\ndata: {}\n\n');
        stream.res.end();
        continue;
      }
      if (stream.participant && !personal.has(stream.participant)) {
        personal.set(stream.participant, { ...common, submitted: session.hasSubmitted(stream.participant) });
      }
      sendState(stream, personal.get(stream.participant) || common);
    }
  }

  function subscribe(req, res, role, participant) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 1500\n\n');
    const stream = { req, res, role, participant };
    streams.add(stream);
    if (participant) guests.set(participant, (guests.get(participant) || 0) + 1);
    res.on('close', () => {
      streams.delete(stream);
      if (!participant) return;
      const count = guests.get(participant);
      if (count > 1) guests.set(participant, count - 1);
      else {
        guests.delete(participant);
        broadcast();
      }
    });
    if (participant) broadcast();
    else sendState(stream, stateFor());
  }

  const heartbeat = hosted ? null : setInterval(() => {
    for (const stream of streams) {
      if (stream.role === 'admin' && !admin(stream.req)) {
        stream.res.write('event: auth\ndata: {}\n\n');
        stream.res.end();
      } else {
        sendEvent(stream, 'event: heartbeat\ndata: {}\n\n');
      }
    }
    const now = Date.now();
    for (const [ip, record] of loginAttempts) if (now >= record.until) loginAttempts.delete(ip);
    for (const [token, expiry] of blockedAdminTokens) if (now >= expiry) blockedAdminTokens.delete(token);
  }, 8_000);
  heartbeat?.unref();

  const server = createServer(async (req, res) => {
    for (const [name, value] of Object.entries(hardHeaders)) res.setHeader(name, value);
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, '') : '/';
      const role = url.searchParams.get('role');
      const method = req.method;
      if (method === 'GET' && path === '/healthz') {
        requireLive();
        if (hosted) await hosted.snapshot();
        return json(res, 200, { ok: true });
      }

      if (path === '/favicon.ico' && (method === 'GET' || method === 'HEAD')) {
        res.writeHead(308, { Location: '/assets/mark.svg' });
        return res.end();
      }

      if ((method === 'GET' || method === 'HEAD') && paths.has(path)) {
        if (method === 'GET' && path === '/join' && session.secret && !signedCookie(req, guestCookie)) {
          setCookie(req, res, guestCookie, randomUUID(), guestLifetime);
        }
        const file = paths.get(path);
        let content = readFileSync(resolve(root, 'public', file));
        if (hosted && file === 'index.html') {
          const attributes = liveReady ? 'data-transport="poll"' : 'data-transport="poll" data-standby';
          content = Buffer.from(content.toString().replace('<html ', '<html ' + attributes + ' '));
        }
        res.writeHead(200, {
          'Content-Type': types[extname(file)],
          'Content-Length': content.length,
          'Cache-Control': path === '/join' ? 'no-store' : file.startsWith('assets/') ? 'public, max-age=86400' : 'no-cache',
        });
        return res.end(method === 'HEAD' ? undefined : content);
      }

      if (method === 'GET' && path === '/api/join-link') {
        return json(res, 200, { url: originFor(req) + '/join' });
      }

      if (method === 'GET' && path === '/api/qr.svg') {
        const link = originFor(req) + '/join';
        if (!qrCache.has(link)) {
          if (qrCache.size >= 32) qrCache.clear();
          qrCache.set(link, qrGraphic(link));
        }
        res.writeHead(200, { 'Content-Type': types['.svg'], 'Cache-Control': 'no-cache' });
        return res.end(qrCache.get(link));
      }

      if (method === 'GET' && (path === '/api/events' || path === '/api/state')) {
        if (!['admin', 'join', 'display'].includes(role)) throw new SessionError(400, 'واجهة غير معروفة.');
        requireLive();
        if (role === 'admin') {
          const token = admin(req);
          if (!token || (hosted && await hosted.isRevoked(token))) throw new SessionError(401, 'سجّل الدخول للمتابعة.');
        }
        const participant = role === 'join' ? signedCookie(req, guestCookie) : null;
        if (role === 'join' && !participant) throw new SessionError(401, 'اسمح بملفات الارتباط ثم أعد فتح صفحة الانضمام.');
        if (path === '/api/events' && !hosted) return subscribe(req, res, role, participant);
        return json(res, 200, await stateFor(participant));
      }

      if (method === 'POST' && path.startsWith('/api/')) {
        assertOrigin(req);
        requireLive();
        if (path === '/api/login') {
          const input = await body(req);
          const ip = (hosted && req.headers['x-vercel-forwarded-for']) || req.socket.remoteAddress || 'unknown';
          const previous = loginAttempts.get(ip);
          const record = previous && previous.until > Date.now() ? previous : { count: 0, until: Date.now() + 60_000 };
          if (hosted ? !await hosted.loginAllowed(ip) : record.count >= 10) throw new SessionError(429, 'محاولات كثيرة. أعد المحاولة بعد دقيقة.');
          if (typeof input.password !== 'string' || !same(passwordDigest(input.password), adminDigest)) {
            if (!hosted) loginAttempts.set(ip, { ...record, count: record.count + 1 });
            throw new SessionError(401, 'كلمة المرور غير صحيحة.');
          }
          if (hosted) await hosted.clearAttempts(ip);
          else loginAttempts.delete(ip);
          const token = (Date.now() + adminLifetime * 1000) + ':' + randomBytes(16).toString('hex') + ':' + sign('password', adminDigest);
          setCookie(req, res, adminCookie, token, adminLifetime);
          return json(res, 200, await stateFor());
        }
        if (path === '/api/admin' || path === '/api/logout') {
          const token = admin(req);
          if (!token || (hosted && await hosted.isRevoked(token))) throw new SessionError(401, 'سجّل الدخول للمتابعة.');
          if (path === '/api/logout') {
            const expires = Number(token.split(':')[0]);
            if (hosted) await hosted.revoke(token, Math.max(1, Math.ceil((expires - Date.now()) / 1000)));
            else blockedAdminTokens.set(token, expires);
            setCookie(req, res, adminCookie, '', 0);
          } else {
            const input = await body(req);
            if (hosted) await hosted.mutate(model => model.command(input));
            else session.command(input);
          }
          if (!hosted) broadcast();
          return json(res, 200, await stateFor());
        }
        if (path === '/api/vote') {
          const participant = signedCookie(req, guestCookie);
          if (!participant) throw new SessionError(401, 'افتح صفحة الانضمام مجدداً.');
          const input = await body(req);
          if (hosted) await hosted.mutate(model => model.vote(participant, input));
          else if (session.vote(participant, input)) broadcast();
          return json(res, 200, await stateFor(participant));
        }
      }
      return json(res, 404, { error: 'الصفحة غير موجودة.' });
    } catch (error) {
      if (!(error instanceof SessionError)) console.error(error);
      if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : 'تعذّر إتمام الطلب. حاول مجدداً.' });
      else res.end();
    }
  });
  server.on('close', () => clearInterval(heartbeat));

  return {
    server,
    close() {
      clearInterval(heartbeat);
      for (const { res } of streams) res.end();
      return new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
    },
  };
}

const environmentSettings = () => ({
  savings: Number(process.env.DEFAULT_SAVINGS_PERCENT ?? defaultSettings.savings),
  weeks: Number(process.env.DEFAULT_WORKING_WEEKS ?? defaultSettings.weeks),
});

let vercelHandler;
export default function handleVercel(req, res) {
  if (!vercelHandler) {
    const settings = environmentSettings();
    const password = process.env.ADMIN_PASSWORD;
    const hosted = createHostedStore({
      url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
      secret: process.env.SESSION_COOKIE_SECRET,
      namespace: process.env.SESSION_NAMESPACE || 'speach2:' + (process.env.VERCEL_ENV || 'production'),
      settings,
    });
    const { server } = createApp({
      password: password?.length >= 12 && password !== 'replace-with-a-strong-unique-passphrase' ? password : null,
      publicBaseUrl: process.env.PUBLIC_BASE_URL,
      hosted,
      settings,
    });
    vercelHandler = server.listeners('request')[0];
  }
  return vercelHandler(req, res);
}

if (!process.env.VERCEL && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const development = process.env.NODE_ENV !== 'production';
  const password = process.env.ADMIN_PASSWORD || (development ? randomBytes(14).toString('base64url') : '');
  if (!password || (!development && (password.length < 12 || password === 'replace-with-a-strong-unique-passphrase'))) {
    throw new Error('Set a unique ADMIN_PASSWORD of at least 12 characters in production');
  }
  if (!development && !configuredOrigin(process.env.PUBLIC_BASE_URL)?.startsWith('https://')) {
    throw new Error('Set PUBLIC_BASE_URL to the public HTTPS origin in production');
  }
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST || '127.0.0.1';
  const settings = environmentSettings();
  const app = createApp({
    password,
    publicBaseUrl: process.env.PUBLIC_BASE_URL,
    dataFile: resolve(process.env.DATA_FILE || './data/session.json'),
    settings,
  });
  app.server.listen(port, host, () => {
    const address = app.server.address();
    const localHost = ['0.0.0.0', '::'].includes(host) ? 'localhost' : host;
    console.log('Local: http://' + localHost + ':' + address.port);
    if (!process.env.ADMIN_PASSWORD) console.log('Temporary administrator password: ' + password);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close().catch(error => {
    console.error(error);
    process.exitCode = 1;
  }));
}
