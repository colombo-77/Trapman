import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Origins } from '../src/origin.js';
import { Telemetry } from '../src/telemetry.js';

const fresh = () => new Telemetry({ dir: null, maxLogBytes: 0, origins: new Origins() });
const sid = (n) => n.toString(16).padStart(8, '0');
const visit = (log, n, host, extra = {}) => log.record({
  ts: log.latest + 1, sid: sid(n), ip: `192.0.2.${n}`, ua: 'test', method: 'GET', host, path: '/', status: 200, bytes: 1, ...extra,
});

// Run the actual picker and inspect the map URL. A missing map needs no SVG drawing.
function picker() {
  const element = () => ({ append() {}, setAttribute() {}, addEventListener() {}, replaceChildren(...children) { this.children = children; } });
  const box = element(), info = element();
  const code = readFileSync(new URL('../src/map.client.js', import.meta.url), 'utf8');
  const map = runInNewContext(code + '\nnetworkMap', {
    document: { createElementNS: element }, matchMedia: () => ({ matches: true }), ResizeObserver: class { observe() {} },
    $: (id) => id === 'mapwho' ? box : id === 'mapinfo' ? info : element(),
    el: (tag, props) => props, address: (ip) => ip, refresh() {},
  });
  return {
    box, info,
    async update(data) {
      let url;
      await map.update(data, '', async (path) => { url = path; throw new Error('HTTP 404'); }, () => true);
      return url;
    },
  };
}

test('an explicit visitor stays selected beyond both the map and session lists', async () => {
  const log = fresh(), ui = picker();
  visit(log, 1, 'www');
  await ui.update(log.overview());
  ui.box.value = sid(1);
  ui.box.onchange();
  for (let i = 2; i <= 201; i++) {
    visit(log, i, 'git-stg-000001');
    if (i === 51 || i === 201) {
      assert.equal(await ui.update(log.overview()), '/api/map/' + sid(1));
      assert.ok(ui.box.children.some((option) => option.value === sid(1)));
    }
  }
  await log.startRun();
  assert.equal(await ui.update(log.overview('')), '/api/map/' + sid(1));
  assert.match(ui.info.children[0].textContent, /not been seen/);
});

test('the default visitor is chosen across the run before truncating the table', async () => {
  const log = fresh(), ui = picker();
  visit(log, 1, 'api', { reveals: ['git-stg-000001'] });
  visit(log, 1, 'git-stg-000001');
  for (let i = 2; i <= 201; i++) visit(log, i, 'www');
  const data = log.overview();
  assert.equal(data.sessions.length, 200);
  assert.equal(data.totals.depth, 1);
  assert.equal(await ui.update(data), '/api/map/' + sid(1));
  assert.ok(ui.box.children.length <= 51);
  assert.equal(await ui.update(fresh().overview()), undefined);
});

test('a single address keeps the path from earlier runs with counts only from the selected run', async () => {
  const log = fresh(), labels = ['api', 'git-stg-000001', 'ci-stg-000002', 'vault-stg-000003'];
  for (let i = 0; i < 3; i++) visit(log, 1, labels[i], { reveals: [labels[i + 1]] });
  const run = await log.startRun();
  visit(log, 1, labels[3], { ts: run.from + 1 });
  const detail = log.detail(sid(1), '');
  assert.equal(detail.depth, 3);
  assert.deepEqual(detail.way.map((h) => h.label), labels);
  assert.deepEqual(detail.way.map((h) => h.requests), [0, 0, 0, 1]);
  assert.deepEqual(log.detail(sid(1), 'all').way.map((h) => h.requests), [1, 1, 1, 1]);
});

test('a page status follows request time across addresses and out-of-order completions', () => {
  const log = fresh();
  const pages = () => log.map(sid(1)).nodes.find((h) => h.label === 'api').paths;
  visit(log, 1, 'api', { ts: 100, status: 401 });
  visit(log, 2, 'api', { ts: 200, cookie: sid(1) });
  const expected = [{ path: '/', count: 2, status: 200 }];
  assert.deepEqual(pages(), expected);
  visit(log, 1, 'www', { ts: 300 });
  assert.deepEqual(pages(), expected);
  visit(log, 2, 'api', { ts: 150, status: 403 });
  assert.deepEqual(pages(), [{ path: '/', count: 3, status: 200 }]);
  visit(log, 1, 'api', { ts: 200, status: 401 });
  const tied = pages();
  visit(log, 2, 'www', { ts: 400 });
  assert.deepEqual(pages(), tied);
});
