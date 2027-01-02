// The Node web server around the maze: it takes the connections, counts them, and
// hands each request to the maze (src/maze.js). The maze itself knows no runtime.
import http from 'node:http';
import { STATUS_CODES } from 'node:http';
import { serverPage } from './variety.js';
import { makeCensor } from './capture.js';
import { createMaze, clientKey, byAddress, plainIp, MAX_BODY, STATUS_TEXT } from './maze.js';

export { clientKey, MAX_BODY, STATUS_TEXT };

// What the web server says to a request it cannot read, with TRAP_COMPACT=1.
function unreadable(code) {
  const why = code === 'HPE_HEADER_OVERFLOW' ? 'Request Header Or Cookie Too Large' : '';
  const body = `<html>\r\n<head><title>400 ${why || 'Bad Request'}</title></head>\r\n<body>\r\n<center><h1>400 Bad Request</h1></center>\r\n${why ? `<center>${why}</center>\r\n` : ''}<hr><center>nginx</center>\r\n</body>\r\n</html>\r\n`;
  return `HTTP/1.1 400 Bad Request\r\nServer: nginx\r\nDate: ${new Date().toUTCString()}\r\nContent-Type: text/html\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n${body}`;
}

export function createTrap({ cfg, world, handle, telemetry, capture, adapt, firewall }) {
  const maze = createMaze({ cfg, world, handle, telemetry, capture, adapt, firewall, statusText: (status) => STATUS_CODES[status] });
  const censor = makeCensor(world);
  let connections = 0;
  const busy = new Map();
  let active = 0;

  // Without this setting Node answers a request that names no host by itself: no line in
  // the log, and no word of the web server.
  const server = http.createServer({ requireHostHeader: false, maxHeaderSize: 16384, requestTimeout: 15000, headersTimeout: 10000, keepAliveTimeout: 5000 }, (req, res) => {
    const from = clientKey(maze.address(req)), at = busy.get(from) || 0, page = (status) => (world.vary ? serverPage(status) : { type: 'text/plain', body: '' });
    // Nobody gets more than a share of the places.
    const full = active >= cfg.maxActive ? 503 : at >= Math.max(4, cfg.maxActive / 5) ? 429 : 0;
    if (full) {
      if (!cfg.allow.has(maze.address(req))) maze.missed(maze.bucketOf(from, Date.now()), { sid: world.hex(8, 'sid', from), ip: from, ua: String(req.headers['user-agent'] || '').slice(0, 200), method: req.method, host: byAddress(req.headers.host) ? 'www' : world.resolve(req.headers.host)?.label ?? null, path: req.url.split('?')[0].slice(0, 300), status: 429, bytes: 0, auth: false });
      const { type, body, says } = page(full); res.writeHead(full, says ?? STATUS_CODES[full], { Server: 'nginx', 'Retry-After': '5', Connection: 'close', ...(body ? { 'Content-Type': type } : {}) }).end(body); req.resume(); return;
    }
    active++; busy.set(from, at + 1);
    req.socket.trapCount = (req.socket.trapCount || 0) + 1;
    maze.answer(req, res).finally(() => { active--; const n = busy.get(from) - 1; if (n) busy.set(from, n); else busy.delete(from); });
  });
  // The same goes for an expectation it does not know. The web server takes no notice of it.
  server.on('checkExpectation', (req, res) => server.emit('request', req, res));
  server.maxConnections = cfg.maxActive * 8; // one that is turned away needs little
  server.on('connection', (socket) => { socket.trapConn = `${Date.now().toString(36)}-${++connections}`; });
  // Not HTTP at all, or broken on purpose: worth keeping, as it names the scanner.
  server.on('clientError', (e, socket) => {
    const ip = plainIp(socket.remoteAddress);
    if (e.rawPacket && ip && !cfg.allow.has(ip)) capture?.record({ ts: Date.now(), ip, port: socket.remotePort, conn: socket.trapConn, malformed: e.code || 'unknown', raw: censor.raw(e.rawPacket.subarray(0, 512).toString('latin1')) });
    if (socket.writable) socket.end(world.vary ? unreadable(e.code) : 'HTTP/1.1 400 Bad Request\r\nServer: nginx\r\nConnection: close\r\n\r\n');
  });
  const often = setInterval(maze.flush, 60000).unref();
  server.on('close', () => clearInterval(often));
  server.flush = maze.flush;
  server.drain = maze.drain;
  return server;
}
