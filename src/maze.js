// The maze itself: a request comes in, an answer goes out. Nothing here knows the
// runtime it runs in: Node's web server (src/trap.js) and the Cloudflare Worker
// (src/worker.js) both hand it a request and a place to write the answer.
import { randomUUID } from 'node:crypto';
import { headerAttacks, sidesteps, stepsUp, techniquesOf } from './learn.js';
import { makeCensor } from './capture.js';
import { tracesOf } from './traces.js';
import { pageKind } from './adapt.js';
import { blockPage } from './firewall.js';
import { makeCookie } from './cookie.js';
import { anyOrigin } from './flaws.js';
import { serverPage } from './variety.js';

// Search engines and AI indexes, by the name they give. Fetches that a person asks
// an assistant for (ChatGPT-User, Claude-User) are not here: that can be a visitor.
const CRAWLERS = new RegExp([
  'googlebot', 'googleother', 'bingbot', 'duckduckbot', 'duckassistbot', 'applebot', 'yandexbot', 'baiduspider', 'slurp', 'petalbot', 'seznambot', 'sogou',
  'gptbot', 'oai-searchbot', 'claudebot', 'claude-searchbot', 'perplexitybot', 'amazonbot', 'bytespider', 'meta-externalagent', 'ccbot', 'youbot',
].join('|'), 'i');
export const MAX_BODY = 64 * 1024;
const METHODS = new Set(['GET', 'HEAD', 'POST', 'OPTIONS']);

// Some proxies name the port as well: 192.0.2.1:4711 or [2001:db8::1]:4711.
const withoutPort = (ip) => ip.replace(/^\[([0-9a-f:.]+)\](?::\d{1,5})?$/i, '$1').replace(/^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/, '$1');
const plainIp = (ip) => String(ip || '').replace(/^::ffff:/, '');
export { plainIp };
// An IPv6 client owns a whole /64, so that is the unit of a session.
export function clientKey(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('%')[0].split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

// Most scanners go through addresses and know no name. Like the first site of an
// ordinary web server, the website answers them, and its links name the rest.
const byAddress = (h) => !h || /^(\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:.]+\])(:\d{1,5})?$/i.test(h);
export { byAddress };

// GET http://somebody-else.example/ asks whether this is an open proxy. A full address of our
// own is in order, and so is one by number, when the request names the same one as its host.
function elsewhere(req, url, base) {
  if (!/^[a-z][a-z\d+.-]{0,20}:\/\//i.test(req.url) || !url.hostname) return false;
  const name = url.hostname.replace(/\.$/, ''), own = base.replace(/:\d+$/, '');
  if (name === own || name.endsWith(`.${own}`)) return false;
  return !(byAddress(url.host) && url.host === String(req.headers.host || '').toLowerCase().replace(/:80$/, ''));
}

// What the answer to a request says of itself, where the runtime knows no words for
// it: only the Worker needs this, Node has the list in its own web server.
export const STATUS_TEXT = {
  200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 206: 'Partial Content',
  301: 'Moved Permanently', 302: 'Found', 303: 'See Other', 304: 'Not Modified', 307: 'Temporary Redirect', 308: 'Permanent Redirect',
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed',
  406: 'Not Acceptable', 408: 'Request Timeout', 409: 'Conflict', 410: 'Gone', 411: 'Length Required', 412: 'Precondition Failed',
  413: 'Payload Too Large', 414: 'URI Too Long', 415: 'Unsupported Media Type', 416: 'Range Not Satisfiable', 418: "I'm a teapot",
  422: 'Unprocessable Content', 429: 'Too Many Requests', 431: 'Request Header Fields Too Large', 451: 'Unavailable For Legal Reasons',
  500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
};
const defaultStatusText = (status) => STATUS_TEXT[status];

// req is what a web server hands over: method, headers, rawHeaders, httpVersion,
// socket.remoteAddress and a body (as a stream, or read already in `bodyText`).
// res is what an answer is written to: writeHead, end, destroyed.
export function createMaze({ cfg, world, handle, telemetry, capture, adapt, firewall, statusText = defaultStatusText }) {
  const censor = makeCensor(world), cookie = makeCookie(world);
  const buckets = new Map();

  // Those that were only counted: one line for all of them, once a minute at most.
  const untold = new Set();
  function tell(b) {
    if (untold.delete(b) && b.more) telemetry.record({ ...b.like, ts: Date.now(), rid: randomUUID(), more: b.more - 1 });
    b.more = 0;
  }
  const missed = (b, like) => { b.more = (b.more || 0) + 1; b.like = like; untold.add(b); };
  function flush() { for (const b of [...untold]) tell(b); }
  function bucketOf(key, now) {
    let b = buckets.get(key);
    if (b) {
      // A bucket that is still in use moves to the newest end, so the cap of 20000
      // reaches an idle one first. It is a preference, not a guarantee: 20000
      // other keys can still push it out.
      buckets.delete(key); buckets.set(key, b);
    } else {
      if (buckets.size >= 20000) { const [old, o] = buckets.entries().next().value; tell(o); buckets.delete(old); }
      buckets.set(key, b = { level: cfg.burst, at: now });
    }
    return b;
  }
  function allowance(key, now) {
    const b = bucketOf(key, now);
    b.level = Math.min(cfg.burst, b.level + ((now - b.at) / 1000) * cfg.rate);
    b.at = now;
    if (b.level < 1) return false;
    b.level--;
    return true;
  }

  // Behind Cloudflare the visitor is the address the edge names: the Worker has no socket.
  function address(req) {
    if (cfg.trustProxy) {
      const last = withoutPort(String(req.headers['x-forwarded-for'] || '').split(',').pop().trim());
      if (/^[0-9a-f.:]{3,45}$/i.test(last)) return plainIp(last);
    }
    return plainIp(req.socket?.remoteAddress || req.headers['cf-connecting-ip'] || '');
  }

  // A token of ours in any other place: under the wrong name, in quotes, in a body, or
  // tried on a host that does not exist. It still says whom it was given to.
  function strayIn(req, url, path, sent, own) {
    const text = [...Object.entries(req.headers).filter(([k]) => !/^(host|user-agent|accept.*)$/.test(k)).map(([, v]) => String(v).slice(0, 4000)), path.slice(0, 4000), url.search.slice(0, 4000), String(sent || '')], found = new Set();
    const basic = /^basic\s+(\S{1,400})$/i.exec(req.headers.authorization || '');
    if (basic) text.push(Buffer.from(basic[1], 'base64').toString('latin1'));
    for (const [m] of [...text.join('\n').matchAll(/[\w.-]{22,60}/g)].slice(0, 200)) for (const t of [m, m.replace(/^[._-]+|[._-]+$/g, '')]) { const sid = world.tokens.whose(t); if (sid && !own.includes(sid) && found.size < 5) found.add(sid); }
    return [...found];
  }

  function credential(req, url) {
    const h = req.headers, auth = h.authorization || '';
    const [scheme, value = ''] = auth.split(/\s+/);
    if (/^(bearer|token)$/i.test(scheme)) return value;
    if (/^basic$/i.test(scheme)) return Buffer.from(value, 'base64').toString('latin1').split(':').find((p) => (world.tokens ? world.isToken(p) : p.startsWith(`${cfg.tokenPrefix}_`))) || '';
    if (auth && !value && world.isToken(scheme)) return scheme;
    return h['x-api-key'] || h['x-auth-token'] || h['x-access-token'] || h['x-vault-token'] || h['private-token'] || h['x-consul-token'] || h['x-amz-security-token'] || url.searchParams.get('token') || url.searchParams.get('private_token') || url.searchParams.get('access_token') || '';
  }

  // Reads the body, up to a limit. It is checked for attack patterns and dropped,
  // unless the full record is on; that one hides passwords and card numbers.
  function swallow(req) {
    // A runtime without streams hands the body over read already; null means too big.
    if (req.bodyText !== undefined) return Promise.resolve(req.bodyText);
    return new Promise((resolve) => {
      let size = 0;
      const parts = [], text = () => Buffer.concat(parts).toString('latin1');
      req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { resolve(null); req.pause(); } else parts.push(c); });
      req.on('end', () => resolve(text()));
      req.on('error', () => resolve(null));
      req.on('close', () => resolve(text()));
    });
  }

  async function onRequest(req, res) {
    const started = Date.now(), requestId = randomUUID();
    const ip = address(req), key = clientKey(ip), sid = world.hex(8, 'sid', key);
    const bare = byAddress(req.headers.host), host = bare ? world.resolve(world.hostName('www')) : world.resolve(req.headers.host);
    let url;
    // Two slashes at the start are a path here, not the name of a host.
    try { url = new URL(req.url.startsWith('/') ? `http://x${req.url}` : req.url); } catch { url = new URL('http://x/'); }
    let path = url.pathname;
    try { path = decodeURIComponent(path); } catch { /* keep the raw form */ }
    const reveals = [], leaks = [];
    let issuer = null, said = null, fresh = null, puzzle = null, stray = [], page = false, blocked = false, out;

    const session = cookie.read(req.headers.cookie), cors = anyOrigin(world, host, req.headers.origin);
    const sent = await swallow(req), tooBig = sent === null;
    const ua = String(req.headers['user-agent'] || '').slice(0, 200);
    // Only looked for in what gets an answer: the search takes time.
    const looked = { method: req.method, target: req.url, path, query: url.search, body: sent || '', ua, login: req.method === 'POST' && host?.role === 'portal' && path === '/login' };
    const searched = () => techniquesOf(looked);
    const alarming = () => (firewall.on && techniques.includes('Path traversal') && stepsUp(looked) ? techniques.filter((t) => t !== 'Path traversal') : techniques);
    let techniques = [];
    const v = world.vary, robots = path === '/robots.txt' ? (v && host ? v.robots(host.label) : 'User-agent: *\nDisallow: /\n') : null;
    // Said by the web server in front, before any of the systems is asked.
    const server = (status, other) => (v ? { ...other, ...serverPage(status), server: true } : { status, ...other });
    const free = cfg.allow.has(ip) || allowance(key, started);
    if (cfg.allow.has(ip)) out = { status: 200, type: 'text/plain', body: 'ok\n', skip: true };
    else if (!free) out = server(429, { type: 'text/plain', body: 'Too many requests\n', headers: { 'Retry-After': '3' } });
    // Since HTTP/1.1 a request has to name its host, or the web server turns it away.
    else if (req.headers.host === undefined && req.httpVersion === '1.1') out = server(400, { type: 'text/plain', body: 'Bad request\n', headers: { Connection: 'close' } });
    else if (tooBig) out = server(413, { type: 'text/plain', body: 'Payload too large\n' });
    else if (robots) out = { status: 200, type: 'text/plain', body: robots };
    else if (!host) out = server(404, { type: 'text/plain', body: `No service for this name. Reference ${requestId}\n` });
    else if (CRAWLERS.test(req.headers['user-agent'] || '')) out = server(404, { type: 'text/plain', body: 'Not found\n' });
    else if (!v && req.method === 'OPTIONS') out = { status: 204, type: 'text/plain', body: '', headers: { Allow: 'GET, HEAD, POST, OPTIONS' } };
    else if (!v && !METHODS.has(req.method)) out = { status: 405, type: 'application/json', body: `${JSON.stringify({ error: 'method_not_allowed', request_id: requestId })}\n`, headers: { Allow: 'GET, HEAD, POST, OPTIONS' } };
    else {
      techniques = [...new Set([...searched(), ...headerAttacks(req.headers), ...sidesteps(req.headers)])];
      const token = credential(req, url);
      issuer = world.checkCred(host.label, token, started);
      const ctx = { host, path, q: url.searchParams, method: req.method, sid, auth: !!issuer, requestId, now: started, reveals: [], body: sent, type: req.headers['content-type'], authorization: req.headers.authorization };
      adapt.enter(host.label, started, telemetry.logFull);
      // Whatever a visitor sends: it gets an answer like any other, and a line in the log.
      try { out = adapt.during(started, () => handle(ctx)); } catch (e) {
        console.error('answer failed:', String(e?.stack ?? e).slice(0, 600));
        out = server(500, { type: 'text/plain', body: 'Internal Server Error\n' });
      }
      if (ctx.said) said = ctx.said;
      const writable = (host.role === 'portal' && path === '/login') || path === '/v1/auth/guest' || (v && path === '/graphql') || (host.role === 'api' && path === '/v1/access-requests');
      if (v && !issuer && req.method === 'POST' && !writable && out.status < 400) out = v.refuse(ctx);
      else if (req.method === 'POST' && !writable && out.status < 400) {
        out = { status: 403, type: 'application/json', body: `${JSON.stringify(world.vary ? world.vary.fault(ctx, 403, 'read_only', 'This token may only read') : { error: 'read_only', message: 'This token may only read', request_id: requestId })}\n` };
      } else if (!v || METHODS.has(req.method)) {
        reveals.push(...new Set(ctx.reveals.map((r) => r.label)));
        leaks.push(...new Set(ctx.reveals.filter((r) => r.cred).map((r) => r.label)));
        fresh = ctx.fresh || null; puzzle = ctx.puzzle || null;
        page = adapt.on && req.method === 'GET' && out.status === 200 && !!pageKind(out);
      }
      if (!issuer && !leaks.length && path !== '/v1/auth/guest' && firewall.blocks({ sid, label: host.label, techniques: alarming(), ts: started })) {
        out = { ...blockPage(requestId), ...(v ? { server: true } : {}) }; blocked = true; page = false; fresh = null; puzzle = null;
        reveals.length = 0;
      }
    }

    if (free && !out.skip && elsewhere(req, url, world.base)) techniques.push('Open proxy probing');
    if (v && free && !out.skip) stray = strayIn(req, url, path, sent, [sid, issuer]);

    // Short, random and unrelated to the page size: slow answers that grow with
    // their length are how a generated site is recognised.
    // Some machines are slower than others, and stay so.
    const pace = world.compact && host ? 0.15 + world.int(100, 'speed', host.label) / 100 : 1;
    if (cfg.delayMs > 0 && free) await new Promise((r) => setTimeout(r, 15 + (pace < 1 ? cfg.delayMs * pace * 0.4 : 0) + Math.random() * cfg.delayMs * pace));
    // In a company of real size every system has headers of its own, and the web server in front none.
    const own = v && host && !out.server ? world.tokens : null, html = /^text\/html/.test(out.type);
    const quiet = own && html && own.inPage(host.label) && out.body.includes('<head>');
    const body = Buffer.from(quiet ? out.body.replace('<head>', '<head><meta name="robots" content="noindex,nofollow">') : out.body);
    if (!res.destroyed) {
      // Every answer of a host carries the same set of headers, errors included.
      // Only a visitor that already has a session gets no new cookie.
      // One web server stands in front of all; what is behind it may differ.
      const label = host?.label ?? 'www', set = session || out.server ? null : cookie.issue(sid, label);
      res.writeHead(out.status, out.says ?? statusText(out.status), {
        Server: 'nginx',
        ...(v ? {} : { 'X-Powered-By': 'Express', 'X-Request-Id': requestId, 'X-Robots-Tag': 'noindex, nofollow' }),
        ...(set ? { 'Set-Cookie': set } : {}), ...cors,
        ...(v ? own?.headers(host.label, requestId) : { 'Cache-Control': 'no-store' }),
        ...(own && html && !quiet ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}), 'Content-Type': out.type,
        ...(out.status === 204 ? {} : { 'Content-Length': body.length }), ...out.headers,
        ...(tooBig ? { Connection: 'close' } : {}),
      });
      res.end(req.method === 'HEAD' || out.status === 204 ? undefined : body);
      if (tooBig && res.once) res.once('finish', () => req.destroy?.());
    }
    if (out.skip) return;
    // Whoever is far too fast is counted, not written down line by line.
    const bucket = buckets.get(key), { ts: told = 0, n = 0 } = bucket?.quiet ?? {};
    if (!free && n >= 20 && started - told < 60000) { missed(bucket, { sid, ip: key, ua, method: req.method, host: host ? host.label : null, path: path.slice(0, 300), status: 429, bytes: 0, auth: false }); return; }
    if (!free) bucket.quiet = { ts: started - told < 60000 ? told : started, n: started - told < 60000 ? n + 1 : 1 };
    const more = bucket?.more || 0;
    if (more) { bucket.more = 0; untold.delete(bucket); }
    // Of the query only the names are kept, and a record number to notice id walking.
    const params = [...new Set(url.searchParams.keys())].filter((k) => /^[\w.[\]-]{1,30}$/.test(k)).slice(0, 8);
    const id = [...url.searchParams].find(([k, v]) => /id$/i.test(k) && /^\d{1,9}$/.test(v))?.[1];
    const { fp, trace } = tracesOf({ raw: req.rawHeaders, headers: req.headers, httpVersion: req.httpVersion, query: url.search, body: sent, base: world.base, trustProxy: cfg.trustProxy });
    const ev = {
      rid: requestId, fp, ...(trace ? { trace } : {}), ...(said ? { said } : {}),
      ts: started, sid, ip: key, ua, method: req.method,
      host: host ? host.label : null, ...(host && (!host.entry || host.opened) ? { theme: world.theme(host.label) } : {}), path: path.slice(0, 300), status: out.status, bytes: req.method === 'HEAD' ? 0 : body.length,
      auth: !!issuer, ...(more ? { more } : {}), ...(issuer ? { issuer } : {}), ...(reveals.length ? { reveals } : {}), ...(leaks.length ? { leaks } : {}),
      ...(techniques.length ? { techniques } : {}), ...(params.length ? { params } : {}), ...(id ? { id: Number(id) } : {}),
      ...(host ? {} : { name: String(req.headers.host || '').slice(0, 80) }),
      ...(bare ? { bare } : {}), ...(session && session !== sid ? { cookie: session } : {}), ...(stray.length ? { stray } : {}), ...(cors ? { cors: true } : {}), ...(host?.opened ? { role: host.role } : {}), ...(fresh ? { fresh } : {}), ...(blocked ? { blocked } : {}), ...(page ? { page } : {}), ...(puzzle ? { puzzle } : {}),
    };
    telemetry.record(ev);
    adapt.observe(ev);
    if (capture?.dir && free) {
      const { socket } = req, login = path === '/login', headers = [];
      for (let i = 0; i < req.rawHeaders.length; i += 2) headers.push([req.rawHeaders[i], censor.header(req.rawHeaders[i].toLowerCase(), req.rawHeaders[i + 1]).slice(0, 2000)]);
      capture.record({
        ts: started, rid: requestId, sid, ip, port: socket.remotePort, conn: socket.trapConn, nth: socket.trapCount, http: req.httpVersion, method: req.method,
        target: censor.text(req.url, login).slice(0, 8192), headers, host: host ? host.label : null, status: out.status, bytes: body.length, ms: Date.now() - started, fp,
        ...(sent ? { body: censor.body(sent, login) } : {}), ...(tooBig ? { tooBig: true } : {}), ...(techniques.length ? { techniques } : {}),
      });
    }
  }

  // Requests still reading a body or waiting out their delay when the server is closed.
  // They finish afterwards, and their line in the log and capture still belongs to them.
  const inflight = new Set();
  async function drain() {
    while (inflight.size) await Promise.allSettled([...inflight]);
  }
  // Answering one request on its own, without a web server around it.
  function answer(req, res) {
    const work = onRequest(req, res)
      .catch((e) => { console.error('request failed:', e); if (!res.headersSent) res.writeHead(500); res.end(); })
      .finally(() => inflight.delete(work));
    inflight.add(work);
    return work;
  }
  return { answer, flush, drain, address, bucketOf, missed, clientKey };
}
