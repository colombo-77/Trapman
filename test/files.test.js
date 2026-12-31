import { test } from 'node:test';
import assert from 'node:assert/strict';
import { techniquesOf } from '../src/learn.js';

const of = ({ path = '/search', query = '', body = '', ua = 'x' }) => techniquesOf({ method: 'GET', target: path + query, path, query, body, ua });
const HUNT = 'Secret file hunting';

test('the hunt for backups, keys and settings is recognised', () => {
  for (const path of ['/.env', '/.env.production', '/.git/config', '/.aws/credentials', '/id_rsa', '/db.sql', '/.DS_Store', '/.vscode/sftp.json', '/.kube/config', '/backup.zip', '/www.tar', '/site.tgz', '/dump.sql.gz', '/data/db.tar.gz', '/index.php.swp', '/index.php.save', '/web.config', '/appsettings.Production.json', '/docker-compose.yml', '/terraform.tfstate', '/server.pfx', '/id_ed25519', '/keys.kdbx', '/app.sqlite']) assert.ok(of({ path }).includes(HUNT), path);
});

test('and ordinary files are not', () => {
  for (const path of ['/', '/assets/app.js', '/fonts/a.woff2', '/robots.txt', '/news/12', '/favicon.ico', '/downloads/app-1.2.zip', '/builds/7/log.gz', '/environment', '/v1/keys', '/savings', '/zip', '/settings.json', '/.well-known/security.txt']) assert.ok(!of({ path }).includes(HUNT), path);
});
