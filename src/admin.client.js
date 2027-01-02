const $ = (id) => document.getElementById(id);
const el = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const number = (min, max, step = 'any') => ({ type: 'number', min, max, step });
const toggle = { type: 'checkbox', role: 'switch' };
const channels = ['Webhook', 'SES', 'Teams', 'Jira'];
const groups = {
  traffic: ['Control how many requests the maze accepts.', [
    ['RATE', 'Requests per second', 'Sustained rate per client, from 0.1 to 10,000.', number(0.1, 10000)],
    ['BURST', 'Burst size', 'Requests a client can send at once before the rate limit applies.', number(1, 100000)],
    ['MAX_ACTIVE', 'Concurrent requests', 'Maximum requests in progress across all clients.', number(1, 10000, 1)],
    ['DELAY_MS', 'Response delay (ms)', 'Random delay setting from 0 to 5,000. Set to 0 to disable.', number(0, 5000)],
    ['ALLOW', 'Excluded addresses', 'These clients receive “ok” and stay out of the log. Separate IP addresses or networks with commas.', { rows: 2, maxLength: 4096, placeholder: '192.0.2.4, 192.0.2.0/28' }],
  ]],
  behavior: ['Choose how the maze responds to visitors.', [
    ['FIREWALL', 'Simulated firewall', 'Temporarily block obvious attacks on a host. This only affects the maze.', toggle],
    ['ADAPT', 'Adaptive clues', 'Respond to repeated guesses and stalled visits. Previously created clues remain when switched off.', toggle],
  ]],
  notifications: ['Watch active sessions on the dashboard. External delivery is optional.', [
    ['WATCH', 'Watchdog', 'Flag ARTEX signatures or agent-like behavior. Either can be misleading. Broader options also flag bait use or attack patterns.', { options: { agents: 'Suspected agents', bait: 'Agents + bait use', attacks: 'Agents + bait + attacks', off: 'Off' } }],
    ['NOTIFY_WEBHOOK', 'Generic webhook / SIEM', 'Send JSON alerts to TRAP_WEBHOOK_URL. Set TRAP_WEBHOOK_TOKEN in the notifier for bearer authentication.', toggle],
    ['NOTIFY_SES', 'Amazon SES', 'Email via the AWS CLI using SES_FROM and SES_TO.', toggle],
    ['NOTIFY_TEAMS', 'Microsoft Teams', 'Post an Adaptive Card to TEAMS_WEBHOOK_URL.', toggle],
    ['NOTIFY_JIRA', 'Jira Automation', 'Use JIRA_WEBHOOK_URL and JIRA_WEBHOOK_TOKEN to trigger a rule.', toggle],
  ]],
  storage: ['Reaching a limit stops new writes. Existing files are kept.', [
    ['MAX_LOG_MB', 'Event log limit (MB)', 'Space for the activity log, from 1 to 10,000 MB.', number(1, 10000)],
    ['CAPTURE', 'Full capture', 'Keep headers, queries and up to 8 KB of each body. Redaction can miss personal data. Files need manual removal.', toggle],
    ['MAX_CAPTURE_MB', 'Capture limit (MB)', 'Total space for daily capture files, from 1 to 100,000 MB.', number(1, 100000)],
  ]],
  company: ['Use a fictional identity. Changing the maze can interrupt active visits.', [
    ['COMPANY', 'Company name', 'Shown on the public website.', { maxLength: 60 }],
    ['PROFILE', 'Industry', 'Sets the services, records and vocabulary.', { options: { freight: 'Freight', games: 'Game studio', hospital: 'Clinics', payments: 'Payments', shop: 'Online shop' } }],
    ['EPOCH', 'Reference date', 'Calendar date used to generate records in the maze.', { type: 'date' }],
    ['COMPACT', 'Company group', 'Changes host names and tokens. Use a fresh secret and empty log for a new network.', toggle],
    ['LANGUAGE', 'Language', 'Additional languages require company group mode.', { options: { '': 'English', tr: 'English and Turkish' } }],
    ['TOKEN_PREFIX', 'Token prefix', '2–8 lowercase letters except shr and ctk. Ignored in company group mode.', { maxLength: 8, pattern: '(?!shr$|ctk$)[a-z]{2,8}' }],
  ]],
  links: ['These addresses appear in the maze. Configure DNS and the proxy separately.', [
    ['DOMAIN', 'Base domain', 'Use a domain that you control, without a protocol or port.', { maxLength: 253 }],
    ['PORTAL', 'Website subdomain', 'Use a separate name if the root already has a landing page.', { options: { '': 'Domain root', app: 'app', portal: 'portal', my: 'my', dashboard: 'dashboard', www: 'www' } }],
    ['SCHEME', 'Protocol', 'Use HTTPS when a proxy provides TLS.', { options: { http: 'HTTP', https: 'HTTPS' } }],
    ['PUBLIC_PORT', 'Public port', 'Port used in links. This does not change the listening port.', number(0, 65535, 1)],
  ]],
  server: ['Managed outside the panel. Edit the deployment environment and restart Trapman.', []],
};

const nav = [...document.querySelectorAll('nav a')];
const fields = new Map();
let state, changes = {}, saving = false;
const applies = (key) => state.live.includes(key) ? 'Live' : 'Restart';
const display = (key, value) => {
  const { input } = fields.get(key);
  if (input.type === 'checkbox') return value === '1' ? 'On' : 'Off';
  if (input.options) return [...input.options].find((o) => o.value === value)?.textContent ?? value;
  return value || 'None';
};
function setValue(input, value) {
  if (input.type === 'checkbox') input.checked = value === '1';
  else input.value = value;
}
function show(id) {
  const selected = Object.hasOwn(groups, id) ? id : 'traffic';
  for (const link of nav) {
    const name = link.hash.slice(1);
    $('page-' + name).hidden = selected !== name;
    if (name === selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}
function build() {
  for (const link of nav) {
    const id = link.hash.slice(1), [hint, items] = groups[id];
    const section = el('section'), top = el('div', 'section-head'), title = el('div');
    section.id = 'page-' + id;
    title.append(el('h2', '', link.textContent), el('p', '', hint));
    top.append(title);
    section.append(top);
    $('sections').append(section);
    if (items.length) {
      const reset = el('button', 'link', 'Restore defaults');
      reset.type = 'button';
      reset.disabled = items.every(([name]) => state.locked.includes('TRAP_' + name));
      reset.onclick = () => {
        for (const [key, field] of fields) {
          if (field.link === link && !field.input.disabled) setValue(field.input, state.defaults[key]);
        }
        update();
      };
      top.append(reset);
    }
    for (const [name, label, description, props] of items) {
      const key = 'TRAP_' + name, locked = state.locked.includes(key);
      const row = el('div', props === toggle ? 'row switch' : 'row'), copy = el('div'), control = el('div', 'control');
      const tag = el('label', '', label), hint = el('p', 'hint', description);
      tag.htmlFor = key;
      hint.id = key + '-hint';
      const input = el(props.options ? 'select' : props.rows ? 'textarea' : 'input');
      if (props.options) {
        for (const [value, text] of Object.entries(props.options)) input.add(new Option(text, value));
      } else Object.assign(input, props);
      input.id = key;
      input.disabled = locked;
      input.required = props !== toggle && !props.options && !props.rows;
      input.setAttribute('aria-describedby', hint.id);
      input.oninvalid = () => {
        if ($('settings').querySelector(':invalid') !== input) return;
        // Reveal the first invalid field even when the user has switched sections.
        if (location.hash !== link.hash) history.replaceState(null, '', link.hash);
        show(id);
      };
      const badge = locked ? el('span', 'badge lock', 'Environment') : el('span', state.live.includes(key) ? 'badge' : 'badge restart', applies(key));
      copy.append(tag, badge, hint);
      if (locked) copy.append(el('code', 'sub', key));
      const running = el('p', 'sub pending');
      control.append(input, running);
      row.append(copy, control);
      section.append(row);
      fields.set(key, { input, row, link, label, running });
    }
  }
  const { host, port, dashHost, dashPort, trustProxy } = state.server;
  const relay = el('div', 'row'), info = el('div');
  info.append(el('strong', '', 'Notification service'), el('p', 'hint', 'Set credentials in a separate terminal and run npm run notify. For a local preview, run npm run notify -- --dry-run. See the README for setup.'));
  relay.append(info, Object.assign(el('strong', 'control', 'Checking…'), { id: 'delivery' }));
  $('page-notifications').append(relay);
  const feed = el('div', 'section-head');
  feed.append(el('h2', '', 'Active sessions'), Object.assign(el('span', 'hint'), { id: 'activity' }));
  $('page-notifications').append(feed, Object.assign(el('div'), { id: 'feed' }));
  for (const name of channels) {
    $('TRAP_NOTIFY_' + name.toUpperCase() + '-hint').after(Object.assign(el('div', 'sub'), { id: 'channel-' + name }));
  }
  for (const [label, variable, value] of [
    ['Maze listener', 'TRAP_HOST / TRAP_PORT', [host, port].join(' : ')],
    ['Dashboard listener', 'DASH_HOST / DASH_PORT', [dashHost, dashPort].join(' : ')],
    ['Trust forwarded client IP', 'TRAP_TRUST_PROXY', trustProxy ? 'On' : 'Off'],
  ]) {
    const row = el('div', 'row'), copy = el('div');
    copy.append(el('div', 'label', label), el('code', 'sub', variable));
    row.append(copy, el('code', '', value));
    $('page-server').append(row);
  }
  show(location.hash.slice(1));
  window.onhashchange = () => show(location.hash.slice(1));
}

function update() {
  changes = {};
  $('error').textContent = '';
  for (const link of nav) link.classList.remove('changed');
  for (const [key, { input, row, link }] of fields) {
    const value = input.type === 'checkbox' ? String(Number(input.checked)) : input.value;
    const changed = !input.disabled && value !== state.saved[key];
    row.classList.toggle('changed', changed);
    if (changed) {
      changes[key] = value;
      link.classList.add('changed');
    }
  }
  const language = $('TRAP_LANGUAGE');
  const group = $('TRAP_COMPACT'), conflict = language.value && !group.checked;
  language.setCustomValidity(conflict && !language.disabled ? 'Choose English or enable company group mode.' : '');
  group.setCustomValidity(conflict && language.disabled ? 'The language set by the environment requires company group mode.' : '');
  const n = Object.keys(changes).length;
  $('review').disabled = $('discard').disabled = !n;
  $('message').textContent = n ? `${n} unsaved change${n === 1 ? '' : 's'}` : 'No unsaved changes';
  window.onbeforeunload = n ? (event) => { event.preventDefault(); event.returnValue = true; } : null;
}

function restore() {
  const pending = [];
  for (const [key, { input, running, label }] of fields) {
    setValue(input, state.saved[key]);
    running.hidden = state.active[key] === state.saved[key];
    if (!running.hidden) {
      running.textContent = 'Running now: ' + display(key, state.active[key]);
      pending.push(label);
    }
  }
  $('notice').textContent = pending.length ? `Restart Trapman to apply: ${pending.join(', ')}. For a local install, stop with Ctrl+C and run npm start again.` : '';
  update();
}

$('settings').oninput = update;
$('discard').onclick = restore;
$('settings').onsubmit = (event) => {
  event.preventDefault();
  if ($('review').disabled) return;
  $('diff').replaceChildren();
  const warnings = [];
  for (const [key, value] of Object.entries(changes)) {
    const row = el('div', 'row'), copy = el('div');
    copy.append(el('strong', '', fields.get(key).label), el('p', 'sub', display(key, state.saved[key]) + ' → ' + display(key, value)));
    row.append(copy, el('span', state.live.includes(key) ? 'badge' : 'badge restart', applies(key)));
    $('diff').append(row);
  }
  if (changes.TRAP_CAPTURE === '1') warnings.push('Full capture may retain personal data. Plan how long to keep these files.');
  if (Object.keys(changes).some((key) => key.startsWith('TRAP_NOTIFY_') && changes[key] === '1')) {
    warnings.push('The notification service can send active session IDs, activity counts, a reason and a local dashboard link to the enabled destinations.');
  }
  if (['TRAP_PROFILE', 'TRAP_TOKEN_PREFIX', 'TRAP_DOMAIN', 'TRAP_LANGUAGE', 'TRAP_COMPACT'].some((key) => key in changes)) {
    warnings.push('Existing links or tokens may stop working. For a new network, start with a fresh secret and an empty log. Saving does not reset any data.');
  }
  $('warning').textContent = warnings.join(' ');
  $('confirm').showModal();
};
$('cancel').onclick = () => $('confirm').close();
$('confirm').oncancel = (event) => { if (saving) event.preventDefault(); };

async function request(path, body) {
  const options = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
  const response = await fetch(path, { ...options, signal: AbortSignal.timeout(15000) });
  if (response.status === 401) throw new Error('Session expired. Sign in again from the dashboard.');
  if (!response.ok) throw new Error(await response.text());
  return response.status === 204 ? null : response.json();
}
$('save').onclick = async () => {
  saving = $('save').disabled = $('cancel').disabled = true;
  try {
    state = await request('/api/settings', { revision: state.revision, changes });
    restore();
    delivery();
    $('message').textContent = $('notice').textContent ? 'Saved. Restart pending.' : 'Changes saved and applied.';
  } catch (e) {
    $('error').textContent = e.message;
    const key = e.message.match(/TRAP_[A-Z_]+/)?.[0];
    if (fields.has(key)) {
      const { link, input } = fields.get(key);
      history.replaceState(null, '', link.hash);
      show(link.hash.slice(1));
      $('confirm').close();
      input.focus();
    }
  } finally {
    saving = $('save').disabled = $('cancel').disabled = false;
    $('confirm').close();
  }
};
$('logout').onclick = async () => {
  if (Object.keys(changes).length && !window.confirm('Discard unsaved changes and sign out?')) return;
  try {
    await request('/logout', {});
    window.onbeforeunload = null;
    location.replace('/');
  } catch (e) { $('error').textContent = e.message; }
};
let latest = 0;
async function delivery() {
  if (document.hidden || $('page-notifications').hidden) return;
  const id = ++latest;
  try {
    const status = await request('/api/notifications');
    if (id !== latest) return;
    $('delivery').textContent = status.error ? 'Cannot write alerts' : status.connected ? 'Connected' : 'Offline';
    for (const name of channels) $('channel-' + name).textContent = status.channels[name] || '';
    $('activity').textContent = state.active.TRAP_WATCH === 'off' ? 'Watchdog off' : status.alerts.length ? 'Last 3 minutes' : 'No recent alerts';
    const feed = $('feed');
    if (!feed.contains(document.activeElement)) feed.replaceChildren(...status.alerts.map((a) => {
      const row = el('div', 'row'), copy = el('div');
      copy.append(el('strong', '', a.reason), el('p', 'hint', `${a.sid} · ${a.requests} requests · depth ${a.depth} · ${new Date(a.last).toLocaleTimeString()}`));
      row.append(copy, Object.assign(el('a', 'secondary', 'Watch live'), { href: '/?watch=' + a.sid }));
      return row;
    }));
  } catch {
    if (id !== latest) return;
    $('delivery').textContent = $('activity').textContent = 'Unavailable';
    $('feed').replaceChildren();
  }
}
request('/api/settings').then((data) => {
  state = data;
  $('domain').textContent = state.active.TRAP_DOMAIN;
  $('domain').hidden = false;
  build();
  restore();
  delivery();
  window.addEventListener('hashchange', delivery);
  setInterval(delivery, 5000);
}).catch((e) => {
  $('message').textContent = 'Unable to load settings.';
  $('error').textContent = e.message;
});
