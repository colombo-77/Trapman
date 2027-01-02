import { test } from 'node:test';
import assert from 'node:assert/strict';
import { techniquesOf } from '../src/learn.js';

const of = ({ path = '/search', query = '', body = '', ua = 'x' }) => techniquesOf({ method: 'GET', target: path + query, path, query, body, ua });
const ask = (v) => `?q=${encodeURIComponent(v)}`;

test('SQL injection is recognised in the ways that scanners write it', () => {
  for (const v of ["1' or 1=1", "' or '1'='1", "' or ''='", '" or "a"="a', "1' OR 1=1-- -", '1 AND 4711=4711', '1) AND 5=5 AND (3=3', "1'/**/or/**/1=1", "' or 1 -- -", "' or true--", '1 or (1=1)', "x' and sleep(5)#", '1;select pg_sleep(5)', "1;waitfor delay '0:0:5'",
    '-1 union select 1,2', '-1/**/union/**/all/**/select/**/1,2', "1' order by 5-- -", '1 and extractvalue(1,concat(0x7e,version()))', "1 and (select count(*) from users)>0", '1 and exists(select 1)', "1' and ascii(substr(user(),1,1))>64", "admin'--", "1' into outfile '/x'", '1 from information_schema.tables', "1' || '1'='1", '1 or 1 like 1',
    "' or '1", "admin' or 'x", 'admin" or "x', '1 or 1-- -', '1 or 1#', '1 AND 3*2=6', "' or (1)=(1)", '1 or 0x31=0x31', '1 or 1.0=1.0', "' or 1", "1') or ('1'='1", "1' or 1 limit 1", "x' or 'a'||'b'='ab", '1 or 1 in (1)', '1 and 1 between 1 and 2', "' or 1 is not null", '1 and @@version>0', '1 or not 1=2', "'or'1'='1", "'/**/or/**/'1'='1"])
    assert.ok(of({ query: ask(v) }).includes('SQL injection'), v);
});

test('and plain words are not taken for it', () => {
  for (const v of ['2 or 3 pallets', '2 or 3 in stock', '2 or 3 is fine', '2 or 3 in (brackets)', '5 or 6 - either', '2 or 3 #urgent', 'orders(in progress)', '"orders(in progress)"', "'A' or 'B'", '"A" and "B"', '6" and 8" pipes', 'sleep (well)', 'between 10 and 12', '5 or (6)', 'pages 3 and 4', 'sleep well', 'benchmark 2026', "O'Neil and Sons", 'order by 5 pm', 'the "A" and the "B" gate', 'trade union, select a branch', 'waitfor me', 'group by team'])
    assert.deepEqual(of({ query: ask(v) }), [], v);
  assert.deepEqual(of({ body: '{"note":"Gate \\"A\\" and \\"B\\"","from":7}' }), []);
});

test('the search stays quick, whatever is sent', () => {
  for (const s of ['%27', '/*', '/**/', '%27/**/', '1 or ', '(', '%20', '1 and not '].map((x) => x.repeat(20000))) {
    const from = performance.now();
    of({ query: `?q=${s}`, body: s });
    assert.ok(performance.now() - from < 250, s.slice(0, 20));
  }
});
