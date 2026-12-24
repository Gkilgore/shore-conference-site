// Exercises startup and the checked send boundary using the real page IDs and builder model.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
function mount(saved, { published = null, kept = null } = {}) {
  const ids = new Set([...read('committee-builder.html').matchAll(/id="([^"]+)"/g)].map(match => match[1]));
  const registry = new Map(), storage = new Map(saved ? [['shore-schedule-builder-v3', JSON.stringify(saved)]] : []);
  for (const [key, value] of kept ?? []) storage.set(key, value); // What an earlier visit left in this browser.
  class Element {
    constructor(tag = 'div') {
      this.tag = tag; this.children = []; this.value = ''; this.dataset = {}; this.listeners = {}; this.attributes = {};
      this.classList = { add() {}, toggle() {} }; this.style = { setProperty() {} };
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
    scrollIntoView() {}
    querySelector() { return null; }
    reset() {}
    showModal() { this.open = true; }
    close() { this.open = false; for (const listener of this.listeners.close || []) listener(); }
    reportValidity() { return true; }
    click() { if (this.disabled) return; this.onclick?.(); for (const listener of this.listeners.click || []) listener({ target: this }); }
  }
  for (const id of ids) registry.set(id, new Element());
  const get = id => { assert.ok(ids.has(id), 'Page must provide #' + id); return registry.get(id); };
  const setup = get('committee-setup-form'); setup.elements = {};
  for (const name of ['sport', 'gender', 'level', 'season', 'year', 'division', 'meetings', 'maxStreak', 'dates']) {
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
  const document = { getElementById: id => /^(edit|lock|flip)-/.test(id) ? null : get(id), // Rows are made by the page.
    createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag),
    querySelectorAll: () => links, body: new Element() };
  const requests = [];
  const window = { listeners: {}, innerWidth: 390, innerHeight: 800, addEventListener(name, fn) { this.listeners[name] = fn; },
    removeEventListener() {}, dispatchEvent(event) { this.listeners[event.type]?.(event); } };
  // Reads a fake form the way the browser's FormData does for these named fields.
  function FormData(target) { return Object.entries(target.elements).map(([name, field]) => [name, field.value]); }
  const context = vm.createContext({ document, window, console, setTimeout, Intl, Date, URL, AbortSignal, FormData,
    CustomEvent: class { constructor(type) { this.type = type; } },
    shoreSupabase: { url: 'https://division-fixture.invalid', publishableKey: 'fixture-public-key' },
    fetch: async (url, options) => {
      requests.push({ path: url.pathname, body: JSON.parse(options.body) });
      return { ok: true, json: async () => published };
    },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem:key=>storage.delete(key) },
    Option: function (label, value) { const el = new Element('select'); el.textContent = label; el.value = value; return el; },
    playingDates: { mount: () => ({ refresh() {}, getBlackouts: () => [] }), read: value => ({ dates: value.split('\n').filter(Boolean) }) },
  });
  // Same order as the page's script tags.
  vm.runInContext(['data/school-directory.js', 'data/team-sports.js', 'data/conference-resources.js', 'js/resource-lists.js',
    'js/division-edits.js', 'js/builder-divisions.js', 'js/builder-storage.js', 'js/builder-generator.js',
    'js/committee-builder.js', 'js/builder-references.js', 'js/builder-dialog.js', 'js/committee-builder-page.js'].map(read).join('\n'), context);
  const stored = () => JSON.parse(storage.get('shore-schedule-builder-v3'));
  const submit = target => target.listeners.submit[0]({ preventDefault() {} });
  return { get, window, setup, form, storage, requests, stored, submit, settle: () => new Promise(resolve => setImmediate(resolve)) };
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

const selectedSchools = f => f.setup.querySelectorAll('input:checked').map(input => input.value).sort();
function choose(f, name, value, type = 'change') {
  const field = f.setup.elements[name]; field.value = value;
  f.setup.listeners[type][0]({target:field,type});
}

test('division selection checks only its schools and refreshes when the sport changes', () => {
  const f = mount(prepared), fields = f.setup.elements;
  const names = () => fields.division.options.map(option => option.value);
  assert.ok(names().includes('C North'));
  assert.ok(!names().includes('D North'));
  choose(f, 'division', 'B North');
  assert.equal(selectedSchools(f).length, 7);
  assert.ok(selectedSchools(f).includes('marlboro'));
  assert.ok(selectedSchools(f).includes('shore-regional'));
  assert.ok(!selectedSchools(f).includes('colts-neck'));
  choose(f, 'division', 'A North');
  choose(f, 'sport', 'Football');
  assert.ok(names().includes('D North'));
  assert.equal(selectedSchools(f).length, 6);
  assert.ok(selectedSchools(f).includes('wall-township'));
  assert.ok(!selectedSchools(f).includes('colts-neck'));
  choose(f, 'division', 'D North');
  choose(f, 'sport', 'Tennis');
  assert.equal(fields.division.value, '');
});

test('changing the year replaces the roster with that year\'s published alignment', async () => {
  const published = {lists:[{key:'girls-tennis-fall-2027',added:{sports:['Tennis'],genders:['Girls'],season:'Fall',year:2027,
    from:'girls-tennis-fall-2026'},divisions:[{name:'A North',entries:['marlboro','shore-regional']}]}]};
  const f = mount(undefined, {published}); await f.settle();
  choose(f, 'year', '2026', 'input'); choose(f, 'division', 'A North');
  assert.equal(selectedSchools(f).length, 7);
  assert.ok(selectedSchools(f).includes('colts-neck'));
  choose(f, 'year', '2027', 'input');
  assert.deepEqual(selectedSchools(f), ['marlboro','shore-regional']);
  assert.match(f.get('builder-division-hint').textContent, /Fall 2027/);
  choose(f, 'year', '2028', 'input');
  assert.deepEqual(selectedSchools(f), ['marlboro','shore-regional']);
  assert.match(f.get('builder-division-hint').textContent, /Fall 2027/);
  assert.match(f.get('builder-school-count').textContent, /2 schools/);
});

test('automatic schools can be adjusted manually and saved as the schedule roster', () => {
  const f = mount(); choose(f, 'division', 'B North');
  const school = f.setup.querySelectorAll('input').find(input => input.name === 'roster' && input.value === 'marlboro');
  school.checked = false; f.setup.listeners.change[0]({target:school,type:'change'});
  f.get('builder-forward').click();
  assert.equal(f.stored().setup.roster.length, 6);
  assert.ok(!f.stored().setup.roster.includes('marlboro'));
});

test('published alignments arriving after a division choice finish the automatic selection', async () => {
  const f = mount(undefined, {published:{lists:[{key:'girls-tennis-fall-2026',
    divisions:[{name:'A North',entries:['marlboro','shore-regional']}]}]}});
  choose(f, 'division', 'A North');
  assert.equal(selectedSchools(f).length, 7);
  await f.settle();
  assert.deepEqual(selectedSchools(f), ['marlboro','shore-regional']);
});

test('published refreshes preserve a manually adjusted roster', async () => {
  const f = mount(undefined, {published:{lists:[{key:'girls-tennis-fall-2026',
    divisions:[{name:'A North',entries:['marlboro','shore-regional']}]}]}});
  choose(f, 'division', 'A North');
  const school = f.setup.querySelectorAll('input:checked')[0];
  school.checked = false; f.setup.listeners.change[0]({target:school,type:'change'});
  const manual = selectedSchools(f); await f.settle();
  assert.deepEqual(selectedSchools(f), manual);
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
  f.get('builder-save').click(); await f.settle();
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
  assert.match(f.get('committee-status').textContent,/Assignments sent/);
});

test('a stale browser tab keeps a deleted shared identity, so saving cannot quietly recreate the draft', async () => {
  const f=mount(); f.storage.set(ownerKey,JSON.stringify({...prepared,shared:{id:'deleted',revision:2}}));
  let attempted;
  await f.window.connectScheduleBuilder({identity:'office@example.test',list:async()=>[],get:async()=>{throw new Error('Deleted');},
    save:async record=>{attempted=record;throw new Error('This schedule was deleted.');}});
  f.get('builder-save').click(); await f.settle();
  assert.equal(attempted.id,'deleted'); assert.equal(attempted.revision,2);
  assert.ok(f.storage.has(ownerKey)); assert.match(f.get('committee-status').textContent,/deleted/);
});

const fall = days => Array.from({ length: days }, (_, i) => `2027-09-${String(i + 1).padStart(2, '0')}`);
const draw = { nextId: 1, games: [], setup: { sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall', year: 2027,
  division: 'A North', meetings: 1, maxStreak: 3, roster: ['marlboro', 'colts-neck', 'shore-regional'], dates: fall(6), blackouts: [] } };

test('a pin made before generation keeps its date and host; regeneration builds only the rest', () => {
  const f = mount(draw), pin = f.form.elements;
  Object.assign(pin.date, { value: '2027-11-25' }); pin.home.value = 'shore-regional'; pin.away.value = 'marlboro';
  f.submit(f.form);
  assert.match(f.get('builder-pin-status').textContent, /Add 2027-11-25 to the playing dates/);
  pin.date.value = '2027-09-05';
  f.submit(f.form);
  assert.match(f.get('builder-pin-status').textContent, /Pinned: Marlboro at Shore Regional on 2027-09-05/);
  f.get('committee-generate').click();
  assert.equal(f.get('committee-confirm').open, true);
  assert.match(f.get('committee-confirm-message').textContent, /Keep 1 pinned or locked matchup and build 2 more/);
  f.get('committee-confirm-apply').click();
  const games = f.stored().games;
  assert.equal(games.length, 3);
  assert.ok(games.some(g => g.pinned && g.date === '2027-09-05' && g.home === 'shore-regional' && g.away === 'marlboro'));
  assert.equal(games.filter(g => !g.locked && !g.pinned).length, 2);
});

test('a sent master from last season rotates the host when the generator has a choice', async () => {
  const two = { ...draw, setup: { ...draw.setup, roster: ['marlboro', 'colts-neck'] } };
  async function generate(records) {
    const f = mount(two);
    await f.window.connectScheduleBuilder({ list: async () => records });
    f.get('committee-generate').click(); f.get('committee-confirm-apply').click();
    return f.stored().games[0];
  }
  const first = await generate([]);
  const lastYear = { id: 'old', state: 'sent', document: { nextId: 2, games: [{ id: 1, date: '2026-09-09', home: first.home, away: first.away }],
    setup: { ...two.setup, year: 2026, dates: ['2026-09-09'] } } };
  assert.equal((await generate([lastYear])).home, first.away);
});

// The server accepts these since 20261212202531_builder_send_rules; it repeats the host-split, blackout and streak checks.
test('three games per opponent send like any other master once the review is clear', async () => {
  const games = [['2027-09-01', 'marlboro', 'colts-neck'], ['2027-09-02', 'colts-neck', 'marlboro'], ['2027-09-03', 'marlboro', 'colts-neck']]
    .map(([date, home, away], i) => ({ id: i + 1, date, home, away, locked: false, pinned: false }));
  const f = mount({ ...draw, nextId: 4, games, setup: { ...draw.setup, meetings: 3, roster: ['marlboro', 'colts-neck'] } });
  const calls = [];
  await f.window.connectScheduleBuilder({ list: async () => [],
    save: async (_, document) => { calls.push('save'); return { id: 'x', revision: 1, state: 'draft', document }; },
    send: async record => { calls.push('send'); return { ...record, state: 'sent' }; } });
  assert.match(f.get('committee-review-title').textContent, /0 conflicts/);
  assert.equal(f.get('committee-release').disabled, false);
  f.get('committee-release').click();
  assert.equal(f.get('committee-confirm').open, true);
  f.get('committee-confirm-apply').click(); await f.settle();
  assert.deepEqual(calls, ['save', 'send']);
  assert.match(f.get('committee-status').textContent, /Assignments sent/);
});

const pick = (f, division, dates) => {
  choose(f, 'sport', 'Soccer');
  choose(f, 'division', division);
  choose(f, 'dates', dates.join('\n'), 'input');
};

test('schools and dates picked before moving on come back after a refresh, as unsaved changes', () => {
  const first = mount();
  pick(first, 'B North', ['2027-09-08', '2027-09-10']);
  const schools = selectedSchools(first);
  assert.ok(schools.length > 1);
  const again = mount(null, { kept: first.storage });
  assert.equal(again.setup.elements.division.value, 'B North');
  assert.equal(again.setup.elements.dates.value, '2027-09-08\n2027-09-10');
  assert.deepEqual(selectedSchools(again), schools);
  assert.equal(again.get('builder-state').textContent, 'Changes not saved yet');
  assert.equal(again.get('committee-release').disabled, true);
});

test('choices made right after Start a new schedule come back too', () => {
  const first = mount();
  first.get('committee-new').click(); // Stores the empty schedule, which reloads with its setup in another key order.
  pick(first, 'B North', ['2027-09-08']);
  const again = mount(null, { kept: first.storage });
  assert.equal(again.setup.elements.division.value, 'B North');
  assert.equal(again.setup.elements.dates.value, '2027-09-08');
  assert.equal(again.get('builder-state').textContent, 'Changes not saved yet');
});

test('saving the setup clears the kept choices, and choices made on another schedule are not brought back', () => {
  const f = mount(), key = 'shore-schedule-builder-v3:unsaved-setup';
  pick(f, 'B North', ['2027-09-08']);
  assert.ok(f.storage.has(key));
  const kept = f.storage.get(key);
  f.get('builder-forward').click();
  assert.equal(f.storage.has(key), false);
  const other = mount(prepared, { kept: [[key, kept]] });
  assert.equal(other.setup.elements.division.value, 'A North');
  assert.deepEqual(selectedSchools(other), ['colts-neck', 'marlboro']);
});

test('kept choices belong to one account: another account on the computer never sees them', async () => {
  const store = identity => ({ identity, list: async () => [] });
  const f = mount();
  await f.window.connectScheduleBuilder(store('one@example.org'));
  pick(f, 'B North', ['2027-09-08']);
  const other = mount(null, { kept: f.storage });
  await other.window.connectScheduleBuilder(store('two@example.org'));
  assert.equal(selectedSchools(other).length, 0);
  await other.window.connectScheduleBuilder(store('one@example.org'));
  assert.equal(other.setup.elements.division.value, 'B North');
});

const panes = { setup: 'builder-basics', dates: 'builder-dates', build: 'builder-build', review: 'committee-panel' };
const onScreen = f => Object.keys(panes).filter(key => !f.get(panes[key]).hidden);

test('one step shows at a time, moving on keeps its choices, and a file or draft opens at the step it is ready for', () => {
  const f = mount();
  assert.deepEqual(onScreen(f), ['setup']);
  assert.equal(f.get('builder-back').hidden, true);
  choose(f, 'division', 'B North');
  f.get('builder-forward').click();
  assert.deepEqual(onScreen(f), ['dates']);
  assert.equal(f.stored().setup.division, 'B North');
  assert.equal(f.get('builder-forward').textContent, 'Next: Build matchups');
  f.get('builder-back').click();
  assert.deepEqual(onScreen(f), ['setup']);
  assert.deepEqual(onScreen(mount(draw)), ['build']);
  assert.deepEqual(onScreen(mount(prepared)), ['review']);
  assert.equal(mount(prepared).get('builder-forward').hidden, true);
});

test('choices that do not fit yet are explained and stay unsaved instead of blocking the steps', () => {
  const f = mount(prepared);
  choose(f, 'dates', '2030-01-01', 'input');
  f.get('builder-back').click();
  assert.deepEqual(onScreen(f), ['build']);
  assert.equal(f.get('builder-build-error').hidden, false);
  assert.match(f.get('builder-build-error').textContent, /selected schedule year/);
  assert.deepEqual(f.stored().setup.dates, ['2027-09-08']);
  f.get('builder-save').click();
  assert.match(f.get('committee-status').textContent, /Not saved/);
});

const listed = f => f.get('committee-games').children;
const pickers = item => item.querySelectorAll('select').filter(select => select.options.length); // This page's options are 'select' too.
const press = (item, label) => item.querySelectorAll('button').find(control => control.textContent === label).click();
test('a matchup is edited in its own row; Cancel changes nothing and a refused change keeps the fields', () => {
  const f = mount(prepared);
  press(listed(f)[0], 'Edit');
  const row = listed(f)[0], [date] = row.querySelectorAll('input'), [away, home] = pickers(row);
  assert.deepEqual([date.value, away.value, home.value], ['2027-09-08', 'colts-neck', 'marlboro']);
  assert.equal(f.get('committee-release').disabled, true);
  home.value = 'colts-neck'; press(row, 'Save change');
  assert.equal(listed(f)[0], row, 'the fields stay');
  assert.ok(row.querySelectorAll('p').some(p => p.textContent === 'Pick two different schools.'));
  f.get('builder-back').click();
  assert.deepEqual(onScreen(f), ['review'], 'an unfinished edit is not left behind');
  press(row, 'Cancel');
  assert.equal(listed(f)[0].querySelectorAll('input').length, 0);
  press(listed(f)[0], 'Edit');
  const again = listed(f)[0], picks = pickers(again);
  picks[0].value = 'marlboro'; picks[1].value = 'colts-neck'; press(again, 'Save change');
  const [game] = f.stored().games;
  assert.deepEqual([game.away, game.home, game.locked], ['marlboro', 'colts-neck', true]);
});

test('Saved means Saved schedules has exactly what is on screen', async () => {
  const f = mount(prepared), state = () => f.get('builder-state').textContent;
  assert.equal(state(), 'Kept in this browser');
  await f.window.connectScheduleBuilder({ list: async () => [], save: async (_, document) => ({ id: 'x', revision: 1, state: 'draft', document }) });
  assert.equal(state(), 'Not saved yet');
  f.get('builder-save').click(); await f.settle();
  assert.equal(state(), 'Saved');
  press(listed(f)[0], 'Unlock'); assert.equal(state(), 'Changes not saved yet');
  f.get('builder-save').click(); await f.settle();
  assert.equal(state(), 'Saved');
});
