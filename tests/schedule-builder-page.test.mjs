// Exercises startup and the checked send boundary using the real page IDs and builder model.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
function mount(saved, { published = null } = {}) {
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
  const requests = [];
  const window = { listeners: {}, addEventListener(name, fn) { this.listeners[name] = fn; },
    dispatchEvent(event) { this.listeners[event.type]?.(event); } };
  const context = vm.createContext({ document, window, console, setTimeout, Intl, Date, URL, AbortSignal,
    CustomEvent: class { constructor(type) { this.type = type; } },
    shoreSupabase: { url: 'https://division-fixture.invalid', publishableKey: 'fixture-public-key' },
    fetch: async (url, options) => {
      requests.push({ path: url.pathname, body: JSON.parse(options.body) });
      return { ok: true, json: async () => published };
    },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem:key=>storage.delete(key) },
    Option: function (label, value) { const el = new Element('select'); el.textContent = label; el.value = value; return el; },
    playingDates: { mount: () => ({ refresh() {} }), read: value => ({ dates: value.split('\n').filter(Boolean) }) },
  });
  vm.runInContext(read('data/school-directory.js') + '\n' + read('data/team-sports.js') + '\n' +
    read('data/conference-resources.js') + '\n' + read('js/resource-lists.js') + '\n' + read('js/division-edits.js') + '\n' +
    read('js/builder-divisions.js') + '\n' + read('js/builder-storage.js') + '\n' +
    read('js/committee-builder.js') + '\n' + read('js/committee-builder-page.js'), context);
  return { get, window, setup, storage, requests, settle: () => new Promise(resolve => setImmediate(resolve)) };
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

test('division choices follow the selected team without changing the roster', () => {
  const f = mount(prepared), fields = f.setup.elements;
  const change = field => f.setup.listeners.change[0]({ target: field });
  const names = () => fields.division.options.map(option => option.value);
  assert.ok(names().includes('C North'));
  assert.ok(!names().includes('D North'));
  fields.sport.value = 'Football'; fields.gender.value = 'Boys'; change(fields.sport);
  assert.ok(names().includes('D North'));
  fields.division.value = 'D North';
  fields.sport.value = 'Tennis'; fields.gender.value = 'Girls'; change(fields.sport);
  assert.equal(fields.division.value, '');
  assert.equal(f.setup.querySelectorAll('input:checked').length, 2);
});

test('a saved schedule keeps its division when the name is no longer in the published list', () => {
  const f = mount({ ...prepared, setup: { ...prepared.setup, division:'Earlier name' } });
  assert.equal(f.setup.elements.division.value, 'Earlier name');
  assert.ok(f.setup.elements.division.options.some(option => option.textContent === 'Earlier name (saved schedule)'));
});

test('the builder loads the same published divisions page and refreshes its dropdown after office edits arrive', async () => {
  const f = mount(prepared, { published: { lists: [{ key: 'girls-tennis-fall-2026',
    divisions: [{ name: 'Office North', entries: ['marlboro','colts-neck'] }, { name: 'Office South', entries: ['shore-regional'] }],
  }] } });
  await f.settle();
  assert.deepEqual(f.requests, [{ path: '/rest/v1/rpc/read_site_page', body: { p_slug: 'divisions' } }]);
  const options = f.setup.elements.division.options;
  assert.ok(options.some(option => option.value === 'Office North'));
  assert.ok(options.some(option => option.value === 'Office South'));
  assert.ok(!options.some(option => option.textContent === 'B North'));
  assert.equal(f.setup.querySelectorAll('input:checked').length, 2);
  assert.equal(f.setup.elements.division.value, 'A North', 'the earlier schedule name is preserved as saved work');
});

const ownerKey = 'shore-schedule-builder-v4:office%40example.test';
test('authenticated drafts are scoped to their creator; unassigned browser work is preserved separately', async () => {
  const f = mount(prepared);
  await f.window.connectScheduleBuilder({identity:'other@example.test',list:async()=>[]});
  assert.equal(f.get('committee-games').children.length,0);
  assert.ok(f.storage.has('shore-schedule-builder-v3'));
});

test('reopening a browser copy retains the checked shared identity instead of creating another save', async () => {
  const f=mount();
  f.storage.set(ownerKey,JSON.stringify({...prepared,shared:{id:'master',revision:3}}));
  const saves=[];
  await f.window.connectScheduleBuilder({identity:'office@example.test',list:async()=>[],
    get:async()=>({id:'master',revision:3,state:'draft',document:prepared}),
    save:async(record,document)=>{saves.push(record);return {id:'master',revision:4,state:'draft',document};}});
  f.get('builder-save-shared').click(); await f.settle();
  assert.equal(saves[0].id,'master'); assert.equal(saves[0].revision,3);
  assert.equal(JSON.parse(f.storage.get(ownerKey)).shared.revision,4);
});

test('sending removes the account browser draft and completed record from the unfinished picker', async () => {
  const f=mount(); f.storage.set(ownerKey,JSON.stringify(prepared));
  let sent=false;
  const record={id:'master',revision:1,state:'draft',document:prepared};
  await f.window.connectScheduleBuilder({identity:'office@example.test',list:async()=>sent?[{...record,state:'sent'}]:[],
    save:async()=>record,send:async()=>{sent=true;return {...record,state:'sent'};}});
  f.get('committee-release').click(); f.get('committee-confirm-apply').click(); await f.settle();
  assert.equal(sent,true); assert.equal(f.storage.has(ownerKey),false);
  assert.equal(f.get('builder-saved').children.length,1);
  assert.match(f.get('committee-status').textContent,/Finished work removed/);
});

test('a stale browser tab keeps a deleted shared identity, so saving cannot quietly recreate the draft', async () => {
  const f=mount(); f.storage.set(ownerKey,JSON.stringify({...prepared,shared:{id:'deleted',revision:2}}));
  let attempted;
  await f.window.connectScheduleBuilder({identity:'office@example.test',list:async()=>[],get:async()=>{throw new Error('Deleted');},
    save:async record=>{attempted=record;throw new Error('This schedule was deleted.');}});
  f.get('builder-save-shared').click(); await f.settle();
  assert.equal(attempted.id,'deleted'); assert.equal(attempted.revision,2);
  assert.ok(f.storage.has(ownerKey)); assert.match(f.get('committee-status').textContent,/deleted/);
});
