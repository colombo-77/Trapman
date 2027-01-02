// Run separately from the honeypot, with its own environment and credentials.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { notifier } from './notifications.js';
import { replace } from '../src/settings.js';

if (process.argv.slice(2).some((arg) => arg !== '--dry-run')) throw new Error('Usage: npm run notify [-- --dry-run]');
const dir = join(process.env.TRAP_DATA_DIR || 'data', 'notifications');
mkdirSync(dir, { recursive: true, mode: 0o700 });
const dry = process.argv.includes('--dry-run');
const relay = notifier(process.env, undefined, dry);
console.log(dry ? 'Dry run. No messages will be sent.' : 'Watching for active Trapman sessions.', relay.status);
let last = 0, previous;
for (;;) {
  try {
    const data = JSON.parse(readFileSync(join(dir, 'alerts.json'), 'utf8'));
    await relay.tick(data);
  } catch (e) { if (e.code !== 'ENOENT') console.error('Cannot read the local alert snapshot.'); }
  const now = Date.now(), current = JSON.stringify(relay.status);
  if (now - last >= 10000 || current !== previous) {
    replace(join(dir, 'delivery.json'), JSON.stringify({ at: now, channels: relay.status }));
    last = now;
    previous = current;
  }
  await wait(2000);
}
