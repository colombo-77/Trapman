import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { channels, reasons } from '../src/watchdog.js';

const run = promisify(execFile);
function valid(url) {
  try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password; }
  catch { return false; }
}

// Destinations come only from the notifier's environment. No redirects, no
// visitor content, no dashboard token, and no provider response in the logs.
export function destinations(env, { post = fetch, aws = run } = {}) {
  const { SES_FROM, SES_TO, TEAMS_WEBHOOK_URL, JIRA_WEBHOOK_URL, JIRA_WEBHOOK_TOKEN } = env;
  async function webhook(url, payload, headers = {}) {
    const response = await post(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error('Delivery failed');
  }
  const send = {};
  if (SES_FROM && SES_TO) send.SES = ({ title, text }) => aws('aws', [
    'sesv2', 'send-email', '--no-cli-pager', '--cli-input-json', JSON.stringify({
      FromEmailAddress: SES_FROM, Destination: { ToAddresses: SES_TO.split(',').map((s) => s.trim()) },
      Content: { Simple: { Subject: { Data: title }, Body: { Text: { Data: text } } } },
    }),
  ], { timeout: 15000 });
  if (valid(TEAMS_WEBHOOK_URL)) send.Teams = ({ title, text, watch }) => webhook(TEAMS_WEBHOOK_URL, {
    type: 'message', attachments: [{
      contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null,
      content: { type: 'AdaptiveCard', version: '1.2', body: [
        { type: 'TextBlock', text: title, weight: 'Bolder', wrap: true },
        { type: 'TextBlock', text, wrap: true },
      ], actions: [{ type: 'Action.OpenUrl', title: 'Watch live', url: watch }] },
    }],
  });
  if (valid(JIRA_WEBHOOK_URL) && JIRA_WEBHOOK_TOKEN) send.Jira = (alert) =>
    webhook(JIRA_WEBHOOK_URL, alert, { 'X-Automation-Webhook-Token': JIRA_WEBHOOK_TOKEN });
  return send;
}

export function notifier(env, send = destinations(env), dry = false) {
  const status = {}, next = {}, seen = {};
  const port = Number(env.DASH_PORT || 9091);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid local DASH_PORT');
  for (const name of channels) {
    status[name] = dry ? 'Dry run' : send[name] ? 'Ready' : 'Not configured';
    seen[name] = new Map();
  }
  async function tick(data, now = Date.now()) {
    if (!(data?.at <= now && now - data.at < 15000) || !Array.isArray(data.alerts) || !Array.isArray(data.enabled)) return;
    const active = data.alerts.filter((a) => typeof a?.sid === 'string' && /^[0-9a-f]{8}$/.test(a.sid)
      && Number.isInteger(a.level) && reasons[a.level] && Number.isSafeInteger(a.requests) && Number.isSafeInteger(a.depth)
      && Number.isSafeInteger(a.first)).slice(0, 100);
    await Promise.all(channels.map(async (name) => {
      if (!data.enabled.includes(name) || (!dry && !send[name]) || now < next[name]) return;
      const key = (a) => `${a.sid}-${a.first}-${a.level}`;
      for (const [id, time] of seen[name]) if (now - time >= 600000) seen[name].delete(id);
      const fresh = active.filter((a) => !seen[name].has(key(a)));
      if (!fresh.length) return;
      const a = fresh[0], reason = reasons[a.level], watch = `http://localhost:${port}/?watch=${a.sid}`;
      const title = 'Trapman: ' + reason;
      const text = `${fresh.length} live alert(s). Session ${a.sid}, ${a.requests} requests, depth ${a.depth}. Watch live via your local dashboard or SSH tunnel: ${watch}`;
      next[name] = now + 60000;
      try {
        if (dry) console.log(`[Dry run] ${name}: ${title}. ${text}`);
        else await send[name]({ title, text, watch, reason, session: a.sid, count: fresh.length, requests: a.requests, depth: a.depth });
        for (const item of fresh) seen[name].set(key(item), now);
        status[name] = dry ? 'Dry run' : 'Delivered';
      } catch {
        status[name] = 'Failed';
        console.error(`${name} notification failed. Check credentials and destination.`);
      }
    }));
  }
  return { tick, status };
}
