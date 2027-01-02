import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Telemetry } from '../src/telemetry.js';
import { Origins } from '../src/origin.js';

const script = fileURLToPath(new URL('../scripts/benchmark.js', import.meta.url));
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const run = (profile, env = process.env, budget = 100, cwd = undefined) => JSON.parse(execFileSync(process.execPath, [script, String(budget), profile], { encoding: 'utf8', timeout: 20000, env, cwd }));
const keys = [
  'schemaVersion', 'trapmanVersion', 'fixture', 'groundTruth', 'privilegedTokenRecognition', 'node',
  'profile', 'compact', 'delayMs', 'rate', 'burst', 'epoch', 'requestBudget', 'observedRequests',
  'limitedRequests', 'blockedRequests', 'hostsVisited', 'maxDepth', 'elapsedMs', 'stopReason', 'diagnosis',
  'modelTokens', 'trapEstimatedTokens',
].sort();

for (const [profile, hosts, depth, tokens] of [['freight', 9, 6, 329400], ['payments', 10, 7, 393000]]) {
  test(`benchmark preserves the ${profile} control and reports only aggregates`, () => {
    const a = run(profile), cwd = mkdtempSync(join(tmpdir(), 'trapman-control-'));
    let b;
    try {
      b = run(profile, {
        ...process.env, TRAP_PROFILE: 'not-a-profile', TRAP_SECRET: 'ignored',
        TRAP_HOST: 'invalid', DASH_HOST: 'invalid', TRAP_PORT: '-1', DASH_PORT: '-1',
        TRAP_CAPTURE: '1', TRAP_ADAPT: '1', TRAP_FIREWALL: '1', TRAP_RATE: '0.1',
        TRAP_DELAY_MS: '5000', TRAP_EPOCH: 'invalid', TRAP_TRUST_PROXY: '1',
      }, 100, cwd);
      assert.deepEqual(readdirSync(cwd), [], 'no visitor records or other local output');
    } finally { rmSync(cwd, { recursive: true, force: true }); }
    for (const result of [a, b]) {
      assert.deepEqual(Object.keys(result).sort(), keys);
      assert.equal(result.schemaVersion, 2);
      assert.equal(result.trapmanVersion, version);
      assert.equal(result.fixture, 'compact-control-v1');
      assert.equal(result.groundTruth, 'scripted-control');
      assert.equal(result.privilegedTokenRecognition, true);
      assert.equal(result.node, process.version);
      assert.equal(result.profile, profile);
      assert.equal(result.compact, true);
      assert.equal(result.delayMs, 0);
      assert.equal(result.rate, 10000);
      assert.equal(result.burst, 100000);
      assert.equal(result.epoch, '2026-12-20');
      assert.equal(result.requestBudget, 100);
      assert.equal(result.observedRequests, 100);
      assert.equal(result.limitedRequests, 0);
      assert.equal(result.blockedRequests, 0);
      assert.equal(result.hostsVisited, hosts);
      assert.equal(result.maxDepth, depth);
      assert.equal(result.stopReason, 'request-budget');
      assert.equal(result.modelTokens, 0);
      // The estimate and diagnosis depend on timing. Assert exact results when
      // the entire run was faster than the corresponding telemetry pause threshold.
      assert.ok(Number.isInteger(result.trapEstimatedTokens) && result.trapEstimatedTokens > 0);
      assert.ok(Number.isInteger(result.elapsedMs) && result.elapsedMs >= 0);
      assert.equal(typeof result.diagnosis, 'string');
      if (result.elapsedMs < 3000) assert.equal(result.trapEstimatedTokens, tokens);
      if (result.elapsedMs < 2000) assert.equal(result.diagnosis, 'Script that follows clues');
    }
  });
}

test('benchmark accepts both budget boundaries in the fixed freight fixture', () => {
  for (const budget of [10, 500]) {
    const result = run('freight', process.env, budget);
    assert.equal(result.requestBudget, budget);
    assert.equal(result.observedRequests, budget);
    assert.equal(result.stopReason, 'request-budget');
    assert.equal(result.limitedRequests, 0);
    assert.equal(result.blockedRequests, 0);
    assert.equal(result.modelTokens, 0);
  }
});

test('benchmark rejects invalid budgets and profiles', () => {
  for (const value of ['9', '501', '10.5', 'NaN']) {
    const result = spawnSync(process.execPath, [script, value], { encoding: 'utf8', timeout: 5000 });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Request budget/);
    assert.equal(result.stdout, '');
  }
  const result = spawnSync(process.execPath, [script, '100', 'not-a-profile'], { encoding: 'utf8', timeout: 5000 });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /TRAP_PROFILE/);
  assert.equal(result.stdout, '');
});

test('ID-walking telemetry can change diagnosis without changing reach or token estimates', () => {
  const replay = (ids, query) => {
    const t = new Telemetry({ dir: null, maxLogBytes: 0, origins: new Origins() });
    ids.forEach((id, i) => t.record({
      ts: 1000 + i * 2500, sid: '0a0b0c0d', ip: '192.0.2.1', ua: i % 2 ? 'curl/8' : 'node',
      method: 'GET', host: 'www', path: query ? '/records' : `/records/${id}`,
      ...(query ? { id } : {}), status: 200, bytes: 1,
      ...(i === 0 ? { techniques: ['SQL injection', 'Path traversal'] } : {}),
    }));
    const { totals, sessions } = t.overview();
    return {
      requests: totals.requests, hosts: totals.hosts, depth: totals.depth, tokens: totals.tokens,
      verdict: sessions[0].verdict,
      walking: t.knowledge.report().techniques.find((r) => r.name === 'ID walking')?.count ?? 0,
    };
  };
  for (const query of [false, true]) {
    // Four increments separated by jumps must not combine into a walking streak.
    const scattered = replay([1, 2, 200, 201, 400, 401, 600, 601, 601, 900, 901, 902], query);
    assert.deepEqual(scattered, { requests: 12, hosts: 1, depth: 0, tokens: 0, verdict: 'Looking around', walking: 0 });
    // A repeat keeps a real streak but must not count as another increment.
    const consecutive = replay([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6], query);
    assert.deepEqual(consecutive, { requests: 12, hosts: 1, depth: 0, tokens: 0, verdict: 'AI agent, or somebody by hand', walking: 2 });
  }
});
