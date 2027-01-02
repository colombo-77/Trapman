// The Cloudflare Worker entry: `main = "worker/index.js"` in wrangler.toml.
// All of the maze is in src/worker.js; this only names the handler the way the
// runtime looks for it, as a fetch of its own (a Worker never calls anybody).
import worker, { createWorker, handleRequest } from '../src/worker.js';

export { createWorker, handleRequest };
export const fetch = handleRequest;
export default worker;
