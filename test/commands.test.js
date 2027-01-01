import { test } from 'node:test';
import assert from 'node:assert/strict';
import { techniquesOf } from '../src/learn.js';

const of = ({ path = '/search', query = '', body = '', ua = 'x' }) => techniquesOf({ method: 'GET', target: path + query, path, query, body, ua });
const ask = (v) => `?q=${encodeURIComponent(v)}`;

test('command injection is recognised beyond the usual id and whoami', () => {
  for (const v of ['1;nslookup x.example', '$(nslookup x.example)', '|dig x.example', '1 & whoami', '1&ping -c 5 x', '`sleep 5`', '$(sleep 5)', '|sleep 15', ';sleep 5', ';/bin/cat /etc/hostname', '|/usr/bin/id', '\nid;', '$(dig +short x.example)', '&nslookup -q=txt x.example', '1\ncat /etc/hostname', ';chmod 777 x', '|powershell -enc AAAA', '&cmd /c dir', ';python3 -c "x"', ';php -r x', 'x$IFS$9y', 'cat${IFS}x', '$(uname -a)', ';busybox telnetd'])
    assert.ok(of({ query: ask(v) }).includes('Command injection'), v);
  for (const v of ['1;id', '|whoami', '`cat x`', '&&wget x']) assert.ok(of({ query: ask(v) }).includes('Command injection'), `${v}, as before`);
});

test('and ordinary requests are not taken for it', () => {
  for (const ua of ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0)', 'Tool/1.0 (Linux; python 3.12)', 'x (compatible; php 8)', 'Mozilla/5.0 (Windows NT; Windows NT 10.0; en-US) WindowsPowerShell/5.1.1', 'Wget/1.21', 'id']) assert.deepEqual(of({ ua }), [], ua);
  for (const query of ['?a=1&id=7', '?page=2&sleep=5', '?a=1&dig=x', '?x=1&ping=2', '?q=R%26D', '?a=1&cmd=x', '?a=1&whoami=1']) assert.deepEqual(of({ query }), [], query);
  // A line with only "id" is a field or a column, much more often than a command.
  for (const body of ['Dear all,\ncats and dogs\nid est\nidentity\n', 'query {\n  user {\n    id\n    whoami\n  }\n}', 'id\n1\n2\n', 'name\r\nid\r\n', '--b\r\nContent-Disposition: form-data; name="column"\r\n\r\nid\r\n--b--\r\n']) for (const r of [{ body }, { query: ask(body) }]) assert.deepEqual(of(r), [], body);
  for (const v of ['plant & dig', 'plant & dig in the garden', 'first plant; dig later', 'eat & sleep 8 hours', 'eat; sleep 8 hours', 'bash; powershell; python', 'ping & nslookup', 'linux; busybox is small']) assert.ok(!of({ query: ask(v) }).includes('Command injection'), v);
  assert.deepEqual(of({ query: '?a=1&whoami' }), []);
});

test('the search stays quick, whatever is sent', () => {
  for (const s of ['%0a', ';%20', '$(', '&', '/bin/', '%0d%0a%20'].map((x) => x.repeat(20000))) {
    const from = performance.now();
    of({ query: `?q=${s}`, body: s });
    assert.ok(performance.now() - from < 250, s.slice(0, 20));
  }
});
