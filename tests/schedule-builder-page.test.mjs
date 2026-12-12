// Exercises startup and the checked send boundary using the real page IDs and builder model.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
function mount(saved) {
  const ids = new Set([...read('committee-builder.html').matchAll(/id="([^"]+)"/g)].map(match => match[1]));
  const registry = new Map(), storage = new Map(saved ? [['shore-schedule-builder-v3', JSON.stringify(saved)]] : []);
  class Element {
    constructor(tag = 'div') {
      this.tag = tag; this.children = []; this.value = ''; this.dataset = {}; this.listeners = {}; this.attributes = {};
      this.classList = { add() {}, toggle() {} };
    }
    append(...items) { for (const item of items) { if (item instanceof Element) item.parentElement = this; this.children.push(item); } }
    replaceChildren(...items) { this.children = []; this.append(...items); if (this.tag === 'select') this.value = items[0]?.value ?? ''; }
    get options() { return this.children; }
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
    querySelectorAll(selector) {
      const all = this.children.flatMap(item => item instanceof Element ? [item, ...item.querySelectorAll('*')] : []);
      if (selector === '*') return all;
      if (selector === 'input:checked') return all.filter(item => item.tag === 'input' && item.checked);
      return all.filter(item => selector.split(',').map(s => s.trim()).includes(item.tag));
    }
    closest() { return null; }
    focus() {}
    reset() {}
    showModal() { this.open = true; }
    close() { this.open = false; for (const listener of this.listeners.close || []) listener(); }
    reportValidity() { return true; }
    click() { if (this.disabled) return; this.onclick?.(); for (const listener of this.listeners.click || []) listener({ target: this }); }
  }
  for (const id of ids) registry.set(id, new Element());
  const get = id => { assert.ok(ids.has(id), 'Page must provide #' + id); return registry.get(id); };
  const setup = get('committee-setup-form'); setup.elements = {};
  for (const name of ['sport', 'gender', 'level', 'season', 'year', 'division', 'meetings', 'dates']) {
    const field = new Element('input'); field.name = name; setup.elements[name] = field; setup.append(field);
  }
  setup.append(get('committee-roster'));
  const form = get('committee-game-form'); form.elements = {};
  for (const name of ['date', 'home', 'away']) {
    const field = new Element(name === 'date' ? 'input' : 'select'); field.name = name; form.elements[name] = field; form.append(field);
  }
  new Element().append(get('builder-planned-games'));
  new Element().append(get('builder-totals'));
  const links = ['setup', 'dates', 'build', 'review'].map(step => { const el = new Element(); el.dataset.builderLink = step; return el; });
  const document = { getElementById: get, createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag),
    querySelectorAll: () => links, body: new Element() };
  const window = {};
  const context = vm.createContext({ document, window, console, setTimeout, Intl, Date,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    Option: function (label, value) { const el = new Element('select'); el.textContent = label; el.value = value; return el; },
    playingDates: { mount: () => ({ refresh() {} }), read: value => ({ dates: value.split('\n').filter(Boolean) }) },
  });
  vm.runInContext(read('data/school-directory.js') + '\n' + read('js/committee-builder.js') + '\n' + read('js/committee-builder-page.js'), context);
  return { get, window, setup, storage, settle: () => new Promise(resolve => setImmediate(resolve)) };
}

const prepared = { nextId: 2, games: [{ id: 1, date: '2027-09-08', home: 'marlboro', away: 'colts-neck' }],
  setup: { sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall', year: 2027,
    division: 'A North', meetings: 1, roster: ['marlboro', 'colts-neck'], dates: ['2027-09-08'] } };

test('a first visit starts empty and cannot claim to send without a shared connection', () => {
  const f = mount();
  assert.equal(f.setup.elements.division.value, ''); assert.equal(f.setup.elements.dates.value, '');
  assert.equal(f.get('committee-release').disabled, true);
  assert.equal(f.get('committee-games').children.length, 0);
  assert.match(f.get('builder-send-help').textContent, /nothing has been sent/);
});

test('send waits for confirmation and the server receipt, then locks the sent master', async () => {
  const f = mount(prepared), calls = [];
  const store = { list: async () => [], save: async (_, document) => {
    calls.push('save'); return { id: 'shared', revision: 1, state: 'draft', document };
  }, send: async record => { calls.push('send'); return { ...record, state: 'sent' }; } };
  assert.equal(f.get('committee-release').disabled, true);
  await f.window.connectScheduleBuilder(store);
  assert.equal(f.get('committee-release').disabled, false);
  f.get('committee-release').click(); assert.equal(calls.length, 0);
  assert.equal(f.get('committee-confirm').open, true);
  f.get('committee-confirm-apply').click(); await f.settle();
  assert.deepEqual(calls, ['save', 'send']);
  assert.equal(f.get('committee-release').disabled, true);
  assert.equal(f.setup.elements.sport.disabled, true);
  assert.match(f.get('committee-status').textContent, /Assignments sent/);
  assert.equal(f.get('committee-preview').inert, false);
});

test('a failed shared save never calls send or locks local work', async () => {
  const f = mount(prepared); let sends = 0;
  await f.window.connectScheduleBuilder({ list: async () => [], save: async () => { throw new Error('Connection lost'); },
    send: async () => { sends++; } });
  f.get('committee-release').click(); f.get('committee-confirm-apply').click(); await f.settle();
  assert.equal(sends, 0); assert.match(f.get('committee-status').textContent, /Connection lost/);
  assert.equal(f.setup.elements.sport.disabled, false); assert.equal(f.get('committee-preview').inert, false);
});
