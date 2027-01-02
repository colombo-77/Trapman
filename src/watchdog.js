import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resemblesAgent, toolOf, THINK_MAX } from './diagnosis.js';
import { ATTACKS } from './learn.js';
import { replace } from './settings.js';

// No visitor-supplied strings cross the notification boundary. A visit is
// active through a thinking pause, then drops off until fresh evidence arrives.
export const reasons = ['Attack pattern', 'Service bait used', 'Possible AI agent or manual testing', 'ARTEX client signature'];
const minimum = { attacks: 0, bait: 1, agents: 2, off: 4 };
export const channels = ['SES', 'Teams', 'Jira', 'Webhook'];

export class Watchdog {
  constructor(cfg) {
    this.cfg = cfg;
    this.recent = new Map();
    this.dir = join(cfg.dataDir, 'notifications');
  }

  visit(ev, session, previous) {
    if (this.cfg.watch === 'off' || !ev.rid) return;
    const old = this.recent.get(ev.sid);
    const rank = toolOf(ev.ua).startsWith('ARTEX') ? 3
      : ev.ts - previous <= THINK_MAX && resemblesAgent(session) ? 2
      : ev.auth && ev.host !== 'api' ? 1
      : ev.techniques?.some((t) => ATTACKS.has(t)) ? 0 : -1;
    const ongoing = old && ev.ts - old.last <= THINK_MAX;
    const level = Math.max(rank, ongoing ? old.level : -1);
    if (level < minimum[this.cfg.watch]) return;
    this.recent.delete(ev.sid);
    this.recent.set(ev.sid, {
      sid: ev.sid, level, first: ongoing ? old.first : ev.ts, last: Math.max(old?.last || 0, ev.ts),
      requests: session.requests, depth: session.depth,
    });
    if (this.recent.size > 100) this.recent.delete(this.recent.keys().next().value);
  }

  active(now = Date.now()) {
    for (const [key, a] of this.recent) {
      if (a.level < minimum[this.cfg.watch] || now - a.last > THINK_MAX) this.recent.delete(key);
    }
    return [...this.recent.values()].reverse().sort((a, b) => b.level - a.level);
  }

  alerts() {
    return this.active().map((a) => ({ ...a, reason: reasons[a.level] }));
  }

  // One bounded snapshot shared with the optional notifier. Never block the
  // visitor on network I/O, and do not write anything for a local-only setup.
  publish() {
    const enabled = channels.filter((name) => this.cfg['notify' + name]);
    const alerts = enabled.length ? this.active() : [];
    if (!alerts.length && !this.published) return;
    try {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      replace(join(this.dir, 'alerts.json'), JSON.stringify({ at: Date.now(), enabled, alerts }));
      this.published = !!alerts.length;
      this.error = false;
    } catch { this.error = true; }
  }

  status() {
    const result = { connected: false, error: !!this.error, channels: {} };
    try {
      const data = JSON.parse(readFileSync(join(this.dir, 'delivery.json'), 'utf8'));
      if (Date.now() - data.at < 30000) {
        result.connected = true;
        for (const name of channels) {
          const status = data.channels[name];
          if (['Ready', 'Not configured', 'Delivered', 'Failed', 'Dry run'].includes(status)) result.channels[name] = status;
        }
      }
    } catch { /* No notifier heartbeat. The dashboard still works. */ }
    return result;
  }
}
