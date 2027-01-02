import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config.js';

// Only these fields may cross the dashboard boundary. Never serialize the
// environment or the whole config: both can contain the maze secret.
const live = {
  TRAP_WATCH: 'watch', TRAP_NOTIFY_SES: 'notifySES', TRAP_NOTIFY_TEAMS: 'notifyTeams', TRAP_NOTIFY_JIRA: 'notifyJira',
  TRAP_NOTIFY_WEBHOOK: 'notifyWebhook',
  TRAP_RATE: 'rate', TRAP_BURST: 'burst', TRAP_MAX_ACTIVE: 'maxActive', TRAP_DELAY_MS: 'delayMs',
  TRAP_ALLOW: 'allow', TRAP_FIREWALL: 'firewall', TRAP_ADAPT: 'adapt',
  TRAP_MAX_LOG_MB: 'maxLogBytes', TRAP_MAX_CAPTURE_MB: 'maxCaptureBytes',
};
const fields = {
  ...live, TRAP_CAPTURE: 'capture', TRAP_COMPANY: 'company', TRAP_PROFILE: 'profile',
  TRAP_EPOCH: 'epoch', TRAP_TOKEN_PREFIX: 'tokenPrefix', TRAP_DOMAIN: 'domain',
  TRAP_PORTAL: 'portal', TRAP_SCHEME: 'scheme', TRAP_PUBLIC_PORT: 'publicPort',
  TRAP_COMPACT: 'compact', TRAP_LANGUAGE: 'languages',
};

function values(cfg, env) {
  const result = {};
  for (const [key, name] of Object.entries(fields)) {
    let value = cfg[name];
    if (name === 'allow') value = env.TRAP_ALLOW || '';
    if (name.endsWith('Bytes')) value /= 1024 * 1024;
    result[key] = typeof value === 'boolean' ? (value ? '1' : '0') : String(value);
  }
  return result;
}

export class SettingsError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function check(changes) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new SettingsError('Expected a set of changes.');
  for (const [key, value] of Object.entries(changes)) {
    if (!Object.hasOwn(fields, key)) throw new SettingsError('Unknown or protected setting.');
    if (typeof value !== 'string' || value.length > 4096 || /[\x00-\x1f]/.test(value) || value !== value.trim()) {
      throw new SettingsError(`Invalid value for ${key}.`);
    }
    if (!value && !['TRAP_ALLOW', 'TRAP_PORTAL', 'TRAP_LANGUAGE'].includes(key)) throw new SettingsError(`${key} needs a value.`);
  }
}

function read(file) {
  try { return readFileSync(file, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

export function replace(file, text) {
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, text, { flag: 'wx', mode: 0o600 });
    renameSync(tmp, file);
  } catch (e) {
    if (e.code !== 'EEXIST') { try { unlinkSync(tmp); } catch { /* no temporary file */ } }
    throw e;
  }
}

// Explicit environment settings always win, including a deliberate empty value.
// The simulator uses this same loader so it sees the same domain and company.
export function openSettings(env = process.env) {
  const file = join(env.TRAP_DATA_DIR || 'data', 'settings.json');
  let raw = read(file), overrides;
  try {
    overrides = raw === null ? {} : JSON.parse(raw);
    check(overrides);
  } catch (e) { throw new Error(`Check ${file}: ${e.message}`); }
  const locked = Object.keys(fields).filter((k) => env[k] !== undefined);
  const defaults = values(loadConfig({ TRAP_PORT: env.TRAP_PORT }), {});
  const effective = { ...overrides, ...env };
  const cfg = loadConfig(effective);
  const active = values(cfg, effective);
  let saved = { ...active }, revision = randomUUID();

  function snapshot() {
    return { active: { ...active }, saved: { ...saved }, defaults, locked, live: Object.keys(live), revision,
      server: { host: cfg.host, port: cfg.port, dashHost: cfg.dashHost, dashPort: cfg.dashPort, trustProxy: cfg.trustProxy } };
  }

  function save(input) {
    if (input?.revision !== revision) throw new SettingsError('Settings changed. Reload this page before editing again.', 409);
    const changes = input.changes;
    check(changes);
    const updated = { ...overrides };
    for (const [key, value] of Object.entries(changes)) {
      if (locked.includes(key)) throw new SettingsError(`${key} is managed by the environment.`, 403);
      if (value === defaults[key]) delete updated[key];
      else updated[key] = value;
    }
    const nextEnv = { ...updated, ...env };
    let next;
    try { next = loadConfig(nextEnv); } catch (e) { throw new SettingsError(e.message); }

    // No awaits between the version check, atomic rename and in-memory update.
    if (read(file) !== raw) throw new SettingsError('Settings changed on disk. Restart Trapman and reload this page.', 409);
    const text = JSON.stringify(updated, null, 2) + '\n';
    replace(file, text);
    raw = text;
    overrides = updated;
    revision = randomUUID();
    saved = values(next, nextEnv);
    for (const [key, name] of Object.entries(live)) {
      cfg[name] = next[name];
      active[key] = saved[key];
    }
    return snapshot();
  }

  return { cfg, snapshot, save };
}
