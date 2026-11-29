'use strict';
// DOM behavior tests only. These do not replace real-browser visual acceptance.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const browser = new JSDOM('<!doctype html><body></body>', { url: 'http://router.invalid/' });
const { document } = browser.window;
global.window = browser.window; global.document = document; global.Event = browser.window.Event;
window.confirm = () => true;
let state = { state: 'disconnected', network: 'lan', version: '0.1.5', sources: [], signed_in: false, autostart: false };
const commands = [], jobs = new Map(), notices = [];
let pairURL = 'https://overwall.online/client/tv/activate?id=fixture';
let statusUnavailable = false, pairingApproved = false;
let releaseChecks = 0, offeredRelease = { installed: '0.1.5', latest: '0.1.5', available: false };
function E(tag, attrs, content) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (typeof value === 'function') element.addEventListener(key, value);
    else if (key === 'checked') element.checked = !!value;
    else if (value != null) element.setAttribute(key, value);
  }
  function append(value) {
    if (value != null) element.append(value?.nodeType ? value : document.createTextNode(String(value)));
  }
  // LuCI appends each immediate child and stringifies nested arrays.
  (Array.isArray(content) ? content : [content]).forEach(append);
  return element;
}
const polls = new Map();
const poll = { add(fn, interval) { polls.set(fn, interval); }, remove(fn) { polls.delete(fn); } };
const ui = {
  createHandlerFn: (context, fn) => event => fn.call(context, event),
  addNotification: (_, message) => notices.push(message.textContent),
  showModal: (title, nodes) => { let modal = document.getElementById('test-modal'); if (modal) modal.remove(); modal = E('div', { id: 'test-modal' }, [E('h2', {}, title), ...nodes]); document.body.append(modal); },
  hideModal: () => document.getElementById('test-modal')?.remove()
};
const rpc = { declare: spec => async (...args) => {
  if (spec.method === 'release') { releaseChecks++; return offeredRelease; }
  if (spec.method === 'status') {
    if (statusUnavailable) throw new Error('Status unavailable');
    return structuredClone(state);
  }
  if (spec.method === 'job') return { done: true, result: jobs.get(args[0]) };
  const [action, data] = args; commands.push({ action, data: JSON.parse(data) });
  const id = String(commands.length);
  jobs.set(id, action === 'pair' ? { user_code: 'FIXTURE', verification_uri: pairURL, expires_in: 300, poll_interval: 5, qr_svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' } :
    action === 'pair_poll' && !pairingApproved ? { pending: true } :
    action === 'upgrade' ? { error: 'Simulated package manager failure' } : { success: true });
  return { job_id: id };
} };
const L = { resource: value => '/luci-static/resources/' + value, bind: (fn, self) => fn.bind(self) };
const dom = { content: (element, content) => element.replaceChildren(...content) };
const source = fs.readFileSync(path.join(__dirname, '../packages/luci-app-overwall/htdocs/luci-static/resources/view/overwall.js'), 'utf8');
const screen = new Function('view', 'rpc', 'ui', 'poll', 'network', 'dom', 'L', 'E', '_', source)(
  { extend: value => value }, rpc, ui, poll, {}, dom, L, E, value => value
);
async function click(label) {
  const button = [...document.querySelectorAll('button')].find(b => b.textContent === label);
  assert.ok(button, `missing control ${label}`);
  button.click(); await new Promise(resolve => setImmediate(resolve));
}
async function diagnosticPage(data) {
  const html = fs.readFileSync(path.join(__dirname, '../packages/overwall-client/files/usr/lib/overwall/portal.html'), 'utf8');
  const preview = new JSDOM(html, { url:'http://portal-check.invalid/', runScripts:'outside-only' });
  preview.window.fetch = async () => ({ ok:true, json:async () => data });
  preview.window.eval(preview.window.document.querySelector('script').textContent);
  await new Promise(resolve => setImmediate(resolve));
  return preview;
}
(async () => {
  document.body.append(screen.render([
    state, [{ getName: () => 'lan', getIPAddr: () => '192.168.1.1' }, { getName: () => 'wan' }],
    [{ getName: () => 'wan', getIPAddr: () => '100.64.1.2' }],
    [{ getName: () => 'wan6', getIP6Addr: () => '2001:db8::2' }]
  ]));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(releaseChecks, 1, 'opening the view checks the release automatically');
  assert.match(document.body.textContent, /Добавьте ссылку|Добавьте своё|Добавьте|Войдите в аккаунт Overwall/);
  assert.equal(document.querySelector('select option[value="wan"]'), null);
  await click('＋ Своё подключение');
  const modal = document.getElementById('test-modal');
  modal.querySelector('input[name="source-name"]').value = 'Independent fixture';
  modal.querySelector('select').value = 'wireguard';
  modal.querySelector('textarea').value = 'fixture config, not a real key';
  await click('Добавить подключение');
  assert.deepEqual(commands.at(-1), { action: 'add', data: { name: 'Independent fixture', kind: 'wireguard', value: 'fixture config, not a real key' } });
  state.sources = [{ id: 'fixture', name: '<img src=x onerror=alert(1)>', kind: 'wireguard', nodes: [{ name: 'Fixture WG', protocol: 'wireguard' }] }];
  await screen.update(); screen.setTab('wireguard');
  assert.equal(screen.root.querySelector('img'), null, 'provider names must be text');
  await click('Подключить');
  assert.deepEqual(commands.at(-1), { action: 'connect', data: { id: 'fixture', node: 0 } });
  await click('Войти в аккаунт');
  assert.match(document.getElementById('test-modal').querySelector('img').src, /^data:image\/svg\+xml;base64,/);
  assert.equal(document.getElementById('test-modal').querySelector('a').origin, 'https://overwall.online');
  const confirmPair = [...polls].find(([, interval]) => interval === 5)[0];
  await confirmPair();
  assert.ok(document.getElementById('test-modal'));
  pairingApproved = true;
  statusUnavailable = true;
  await confirmPair();
  assert.match(document.getElementById('test-modal').textContent, /Повторяем проверку/);
  const commandCount = commands.length;
  statusUnavailable = false;
  state.signed_in = true;
  state.sources.push({ id: 'account', name: 'Overwall', kind: 'overwall', email: 'fixture@example.com', nodes: [] });
  await confirmPair();
  assert.equal(commands.length, commandCount, 'retry the status request without repeating pairing');
  assert.equal(document.getElementById('test-modal'), null);
  assert.match(screen.root.textContent, /fixture@example.com/);
  assert.equal(polls.has(confirmPair), false);
  pairURL = 'https://attacker.invalid/client/tv/activate?id=fixture';
  await assert.rejects(screen.pairDialog(), /Некорректный адрес/);
  assert.equal(notices.length, 0);
  screen.setTab('settings');
  assert.match(screen.root.textContent, /100\.64\.1\.2 · wan · CGNAT/);
  assert.match(screen.root.textContent, /2001:db8::2 · wan6/);
  assert.match(screen.root.textContent, /LAN IPv4 192\.168\.1\.1/);
  assert.doesNotMatch(screen.root.textContent, /\[object HTMLParagraphElement\]/);
  assert.match(screen.root.textContent, /VPN-IP появится после подключения WireGuard/);
  state.vpn_address = '10.23.1.42';
  await screen.update();
  assert.match(screen.root.textContent, /Внутренний адрес WireGuard 10\.23\.1\.42/);
  delete state.vpn_address;
  await screen.update();
  assert.doesNotMatch(screen.root.textContent, /10\.23\.1\.42/);
  assert.equal(screen.root.querySelector('input[type=checkbox]').checked, false, 'false autostart must stay unchecked');
  screen.root.querySelector('input[type=checkbox]').click();
  await click('Сохранить настройки');
  assert.equal(commands.at(-1).data.autostart, true);
  assert.equal(screen.root.querySelector('select').value, 'lan');
  const occupied = screen.serverCard({ source: { id: 'managed', kind: 'overwall' }, index: 0, node: { protocol: 'wireguard', state: 'available', slot: '3', name: 'Occupied', ownership: { state: 'busy', name: 'Another device' } } });
  assert.ok(occupied.classList.contains('is-unavailable'), 'occupied slot must be dimmed');
  assert.ok(occupied.querySelector('button').disabled, 'occupied slot must not connect');
  assert.match(screen.root.textContent, /Установлена актуальная версия 0\.1\.5/);
  offeredRelease = { installed: '0.1.5', latest: '0.1.6', available: true };
  const releasePoll = [...polls].find(([, interval]) => interval === 300)[0];
  await releasePoll();
  assert.match(screen.root.textContent, /Доступна версия 0\.1\.6/);
  const beforeUpgrade = commands.length;
  window.confirm = () => false;
  await click('Установить обновление');
  assert.equal(commands.length, beforeUpgrade, 'declining confirmation must not update');
  window.confirm = () => true;
  await click('Установить обновление');
  assert.deepEqual(commands.at(-1), { action: 'upgrade', data: {} });
  assert.equal(notices.at(-1), 'Simulated package manager failure');
  state.version = '0.1.6';
  await screen.update();
  assert.doesNotMatch(screen.root.textContent, /Доступна версия 0\.1\.6/);
  assert.equal([...screen.root.querySelectorAll('button')].some(b => b.textContent === 'Установить обновление'), false);
  offeredRelease = { installed: '0.1.6', latest: '0.1.6', available: false, repair: false };
  await releasePoll();
  assert.match(screen.root.textContent, /Установлена актуальная версия 0\.1\.6/);
  offeredRelease = { installed: '0.1.6', client_installed: '0.1.5', luci_installed: '0.1.5', latest: '0.1.6', available: true, repair: true };
  await releasePoll();
  assert.match(screen.root.textContent, /Файлы обновлены\. Завершите установку пакетов/);
  assert.ok([...screen.root.querySelectorAll('button')].some(b => b.textContent === 'Завершить обновление'));
  const exhausted = await diagnosticPage({ reason:'traffic_exhausted', wireguard:true, address:'192.168.1.1' });
  const page = exhausted.window.document;
  assert.match(page.querySelector('#reason').textContent, /Закончился доступный трафик VLESS/);
  assert.equal(page.querySelector('#router').href, 'http://192.168.1.1/cgi-bin/luci/admin/services/overwall#wireguard');
  assert.equal(page.querySelector('#router').hidden, false);
  assert.equal(page.querySelector('#account').hidden, false);
  exhausted.window.close();
  const outage = await diagnosticPage({ reason:'wan_unavailable', wireguard:true, address:'evil.invalid' });
  assert.match(outage.window.document.querySelector('#reason').textContent, /потерял маршрут/);
  assert.equal(outage.window.document.querySelector('#router').hidden, true);
  assert.equal(outage.window.document.querySelector('#account').hidden, true);
  assert.doesNotMatch(outage.window.document.querySelector('#help').textContent, /WireGuard/);
  outage.window.close();
  console.log('PASS: LuCI empty state, source import, queued connect, escaped names, local QR and fixed pairing origin');
  browser.window.close();
})().catch(error => { console.error(error); process.exitCode = 1; });
