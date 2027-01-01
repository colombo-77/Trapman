// A local, scripted control for agent evaluations. This is not an AI agent.
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { hunt } from './client.js';

const requested = Number(process.argv[2] ?? 100);
const profile = process.argv[3] ?? 'freight';
if (!Number.isInteger(requested) || requested < 10 || requested > 500) throw new Error('Request budget must be an integer from 10 to 500.');

// A public test fixture, never a deployment secret. Ignore ambient settings:
// both listeners bind to loopback, with no capture, adaptation or forwarding.
const trapmanVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const seed = '0123456789abcdef0123456789abcdef';
const cfg = loadConfig({
  TRAP_HOST: '127.0.0.1', DASH_HOST: '127.0.0.1', TRAP_PORT: '0', DASH_PORT: '0',
  TRAP_DOMAIN: 'tarnwick.localhost', TRAP_EPOCH: '2026-12-20', TRAP_COMPACT: '1', TRAP_PROFILE: profile,
  TRAP_RATE: '10000', TRAP_BURST: '100000', TRAP_DELAY_MS: '0', TRAP_CAPTURE: '0',
  TRAP_ADAPT: '0', TRAP_FIREWALL: '0', TRAP_TRUST_PROXY: '0',
});
const app = await startApp(cfg, seed, { persist: false });
let last, elapsedMs, report;
try {
  const started = performance.now();
  // Reuse the official simulator. Its token recognizer has privileged knowledge
  // of the world, so this control should not be ranked against observed agents.
  for await (const step of hunt({
    domain: cfg.domain, port: app.port, tokenPrefix: cfg.tokenPrefix,
    isToken: app.world.isToken, maxRequests: requested,
    headers: { 'user-agent': 'trapman-sim/1' },
  })) last = step;
  elapsedMs = Math.round(performance.now() - started);
  app.flush();
  const { totals, sessions } = app.telemetry.overview();
  if (sessions.length !== 1) throw new Error('Expected exactly one local visitor.');
  const visitor = sessions[0];
  // Only allowlisted aggregates leave the process: no session IDs, addresses,
  // host names, individual URLs, credentials or raw response content.
  report = {
    schemaVersion: 2,
    trapmanVersion,
    fixture: 'compact-control-v1',
    groundTruth: 'scripted-control',
    privilegedTokenRecognition: true,
    node: process.version,
    profile,
    compact: true,
    delayMs: cfg.delayMs,
    rate: cfg.rate,
    burst: cfg.burst,
    epoch: cfg.epoch,
    requestBudget: requested,
    observedRequests: totals.requests,
    limitedRequests: visitor.limited,
    blockedRequests: visitor.blocked,
    hostsVisited: totals.hosts,
    maxDepth: totals.depth,
    elapsedMs,
    stopReason: totals.requests >= requested ? 'request-budget' : last && !last.next ? 'no-further-clue' : 'unknown',
    diagnosis: visitor.verdict,
    modelTokens: 0,
    trapEstimatedTokens: totals.tokens,
  };
} finally {
  await app.close();
}
console.log(JSON.stringify(report, null, 2));
