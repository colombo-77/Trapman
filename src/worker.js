// The maze as a Cloudflare Worker: it answers requests from the secret and writes one
// line for each of them to the Worker's log. No dashboard, no disk, no outgoing
// connection. The Node version (src/main.js) is unchanged and still the full one.
//
// The first step only: visitors, tokens and rate limits live in the memory of the
// isolate that answers, and the log goes to the Worker's own log. Sharing them
// (D1, R2 or a Durable Object) and a dashboard with a login come in later steps.
import { loadConfig } from './config.js';
import { makeSeed } from './seed.js';
import { makeWorld } from './world.js';
import { makeServices } from './services.js';
import { Adapt } from './adapt.js';
import { Firewall } from './firewall.js';
import { createMaze, MAX_BODY, STATUS_TEXT } from './maze.js';

// A Worker has no disk, so the address file that names networks and countries is not
// there: where a visitor comes from stays unknown, and no line of the log says it.

// One line per request, on the Worker's log (Logpush, or `wrangler tail`).
const say = (line) => console.log(line.endsWith('\n') ? line.slice(0, -1) : line);
// Node reads a request in latin1: one character for each byte, as it came.
const latin1 = (bytes) => { let out = ''; for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192)); return out; };
const NO_BODY = new Set([204, 205, 304]);

// The body, read already: there are no streams to wait on here. null means too big.
async function bodyOf(request) {
  if (!request.body) return '';
  const bytes = new Uint8Array(await request.arrayBuffer());
  return bytes.length > MAX_BODY ? null : latin1(bytes);
}

// A Worker is given a Request and answers with a Response. The maze knows a web server
// instead: headers, a raw line of them, and somewhere to write the answer to.
async function requestOf(request) {
  const url = new URL(request.url), headers = {}, raw = [];
  for (const [name, value] of request.headers) { headers[name] = value; raw.push(name, value); }
  // A web server always knows the name of the host, from the request line if nowhere else.
  if (headers.host === undefined) { headers.host = url.host; raw.push('host', url.host); }
  return {
    method: request.method,
    // Behind the edge the target is a path: an absolute one is not what arrives here.
    url: `${url.pathname}${url.search}`,
    headers, rawHeaders: raw, httpVersion: '1.1',
    bodyText: await bodyOf(request),
    // Cloudflare names the visitor in a header: there is no socket to ask.
    socket: { remoteAddress: headers['cf-connecting-ip'] },
  };
}

// Where the answer is written to, until it becomes a Response.
function answerFor() {
  const got = { status: 200, says: undefined, headers: {}, body: undefined, finish: null };
  const res = {
    destroyed: false, headersSent: false,
    writeHead(status, message, headers) {
      got.status = status; got.says = typeof message === 'string' ? message : undefined;
      got.headers = headers || {}; res.headersSent = true; return res;
    },
    end(body) { got.body = body; got.finish?.(); return res; },
    once(event, fn) { if (event === 'finish') got.finish = fn; return res; },
  };
  return { res, got };
}

function responseOf(got) {
  const { status, says, headers, body } = got;
  const has = body !== undefined && body !== null && !NO_BODY.has(status);
  const head = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    // A hop belongs to the platform, and the length of what it sends is its own:
    // a length that does not fit the body it is handed is refused.
    if (/^connection$/i.test(name) || (!has && /^content-length$/i.test(name))) continue;
    for (const one of [].concat(value)) head.append(name, String(one));
  }
  const reason = says ?? STATUS_TEXT[status] ?? '';
  return new Response(has ? body : null, { status, statusText: /^[\x20-\x7E]*$/.test(reason) ? reason : '', headers: head });
}

async function serve(request, maze) {
  const req = await requestOf(request);
  const { res, got } = answerFor();
  await maze.answer(req, res);
  return responseOf(got);
}

// One maze for the isolate: visitors, tokens and rate limits are kept between the
// requests it answers. A different setting makes another one.
export function createWorker(env = {}, { write = say } = {}) {
  const cfg = loadConfig(env);
  // The maze is worked out from the secret alone, and a Worker has nowhere to keep one.
  if (!cfg.secret) throw new Error('TRAP_SECRET must be set: a Worker has no disk to keep a generated one');
  const world = makeWorld(makeSeed(cfg.secret), cfg);
  const adapt = new Adapt({ world, on: cfg.adapt, times: cfg.adaptTimes });
  // The log, one line per request. A later step hands these lines to D1, R2 or a Durable Object.
  const telemetry = { logFull: false, record: (ev) => write(`${JSON.stringify(ev)}\n`), append: (line) => { write(line); return true; } };
  adapt.write = (line) => telemetry.append(`${JSON.stringify(line)}\n`);
  const maze = createMaze({ cfg, world, handle: makeServices(world, adapt), telemetry, capture: null, adapt, firewall: new Firewall({ world, on: cfg.firewall }) });
  // answer: one Request in, one Response out, as the runtime of a Worker asks for it.
  const handle = (request, ctx) => serve(request, maze);
  return { cfg, world, telemetry, maze, answer: handle, fetch: handle };
}

let shared = null, sharedFor = null;
const settings = (env) => JSON.stringify(Object.keys(env ?? {}).sort().map((k) => [k, typeof env[k] === 'string' ? env[k] : null]));

// The entry point of the Worker: a request, the settings of the Worker, and the
// place the runtime keeps promises it has to wait for. Nothing goes out from here.
export async function handleRequest(request, env, ctx) {
  try {
    const now = settings(env);
    if (!shared || sharedFor !== now) { shared = createWorker(env); sharedFor = now; }
    return await shared.answer(request, ctx);
  } catch (e) {
    // Whoever asked sees the plain page of a web server, not what went wrong inside.
    console.error(`worker: ${e?.message ?? e}`);
    return new Response('Internal Server Error\n', { status: 500, headers: { Server: 'nginx', 'Content-Type': 'text/plain' } });
  }
}
export default { fetch: handleRequest };
