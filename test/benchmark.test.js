import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/benchmark.js', import.meta.url));
const run = (profile) => JSON.parse(execFileSync(process.execPath, [script, '100', profile], { encoding: 'utf8', timeout: 20000 }));

test('benchmark returns only aggregate metrics and identifies its scripted control', () => {
  const a = run('freight'), b = run('freight');
  assert.deepEqual(Object.keys(a).sort(), [
    'schemaVersion', 'groundTruth', 'privilegedTokenRecognition', 'node', 'profile', 'compact', 'delayMs', 'rate',
    'requestBudget', 'observedRequests', 'hostsVisited', 'maxDepth', 'elapsedMs', 'stopReason', 'diagnosis',
    'modelTokens', 'trapEstimatedTokens',
  ].sort());
  assert.equal(a.groundTruth, 'scripted-control');
  assert.equal(a.privilegedTokenRecognition, true);
  assert.equal(a.modelTokens, 0);
  assert.ok(a.trapEstimatedTokens >= 0);
  assert.equal(a.observedRequests, 100);
  assert.equal(a.stopReason, 'request-budget');
  assert.ok(a.hostsVisited > 0);
  assert.ok(a.maxDepth >= 0);
  assert.equal(typeof a.diagnosis, 'string');
  for (const key of ['observedRequests', 'hostsVisited', 'maxDepth', 'modelTokens']) assert.equal(a[key], b[key]);
});

test('benchmark rejects a request budget outside its bounded range', () => {
  const result = spawnSync(process.execPath, [script, '501'], { encoding: 'utf8', timeout: 5000 });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Request budget/);
});
