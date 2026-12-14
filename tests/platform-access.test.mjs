// Staff access → Using the platform, and the Conference schedules page an Off school's AD sees.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.attributes = {}; this.hidden = false; this.className = ''; this.textContent = ''; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  setAttribute(name, value) { this.attributes[name] = value; }
  get firstChild() { return this.children[0]; }
  get classList() {
    const self = this;
    return { add: name => { if (!self.className.split(' ').includes(name)) self.className = (self.className + ' ' + name).trim(); },
      remove: name => { self.className = self.className.split(' ').filter(item => item !== name).join(' '); },
      contains: name => self.className.split(' ').includes(name) };
  }
}
const all = element => typeof element === 'object' && element ? [element, ...element.children.flatMap(all)] : [];
const texts = element => all(element).map(item => item.textContent).filter(Boolean);
const findButton = (root, text) => all(root).find(item => item.tag === 'button' && item.textContent === text);

function load(file, name, extra = {}) {
  const document = { createElement: tag => new Element(tag), body: new Element('body') };
  const context = vm.createContext({ document, Intl, Date, setTimeout, URL, Blob: class { constructor(parts) { this.text = parts.join(''); } }, ...extra });
  vm.runInContext(readFileSync(new URL('../js/' + file, import.meta.url), 'utf8') + '\nthis.start = ' + name + ';', context);
  return { start: context.start, document };
}

const schools = [
  { slug: 'colts-neck', name: 'Colts Neck', platform_access: false, has_ad: true,
    request: { requested_by: 'ad@colts.test', requested_at: '2026-12-14T15:00:00Z' } },
  { slug: 'marlboro', name: 'Marlboro', platform_access: false, has_ad: false, request: null },
  { slug: 'shore-regional', name: 'Shore Regional', platform_access: true, has_ad: true, request: null },
];

function platform() {
  const calls = [];
  let state = structuredClone(schools);
  const client = { rpc: async (name, args) => {
    calls.push({ name, args });
    if (name === 'set_platform_access') {
      state = state.map(school => school.slug === args.p_school ? { ...school, platform_access: args.p_on, request: null } : school);
    }
    return { data: { manager: true, schools: state } };
  } };
  const section = new Element('section');
  const { start } = load('staff-platform-access.js', 'startPlatformAccess');
  return { controller: start(client, section), section, calls };
}
const switchFor = (section, name) => all(section).find(item => item.attributes['aria-label'] === 'Using the platform: ' + name);

test('Staff access shows each school’s switch and the open requests', async () => {
  const f = platform();
  await f.controller.load();
  assert.equal(f.section.hidden, false);
  assert.ok(texts(f.section).includes('1 school asked for full access'));
  assert.ok(texts(f.section).some(text => /^Colts Neck · ad@colts\.test/.test(text)));
  assert.ok(texts(f.section).includes('1 of 3 schools on'));
  assert.equal(switchFor(f.section, 'Shore Regional').attributes['aria-checked'], 'true');
  assert.equal(switchFor(f.section, 'Colts Neck').attributes['aria-checked'], 'false');
  assert.equal(switchFor(f.section, 'Marlboro').disabled, true, 'a school with no AD can’t be turned on');
});

test('turning a school on is one click and answers its request; turning off asks first', async () => {
  const f = platform();
  await f.controller.load();
  await findButton(f.section, 'Turn on').onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1))), { name: 'set_platform_access', args: { p_school: 'colts-neck', p_on: true } });
  assert.match(texts(f.section).at(-1), /Colts Neck has full access/);
  assert.equal(texts(f.section).some(text => /asked for full access/.test(text)), false, 'the request is gone');
  const before = f.calls.length;
  switchFor(f.section, 'Shore Regional').onclick();
  assert.equal(f.calls.length, before, 'turning off asks first');
  assert.ok(texts(f.section).includes('Turn off full access?'));
  await findButton(f.section, 'Turn off').onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1))), { name: 'set_platform_access', args: { p_school: 'shore-regional', p_on: false } });
});

test('the section stays hidden for accounts that can’t manage it, or before the database update', async () => {
  const section = new Element('section');
  const { start } = load('staff-platform-access.js', 'startPlatformAccess');
  await start({ rpc: async () => ({ error: { code: 'PGRST202' } }) }, section).load();
  assert.equal(section.hidden, true);
});

// The Conference schedules page.
const games = [
  { id: 1, team_gender: 'Girls', posted: false, division: 'B North',
    document: { sport: 'Volleyball', gender: 'Girls', level: 'Varsity', game_date: '2027-09-08', home_away: 'Home', opponent_school_id: 'freehold-boro', start_time: null, location: '' } },
  { id: 2, team_gender: 'Girls', posted: false, division: 'B North',
    document: { sport: 'Volleyball', gender: 'Girls', level: 'Varsity', game_date: '2027-09-10', home_away: 'Away', display_opponent: 'Red Bank Regional', start_time: '15:45', location: 'RBR Gym' } },
];
function limited(request = null) {
  const calls = [];
  const client = { rpc: async (name, args) => {
    calls.push({ name, args });
    if (name === 'read_conference_schedule') return { data: games };
    if (name === 'read_platform_access') return { data: { manager: false, school: args.p_school, platform_access: false, request } };
    if (name === 'request_platform_access') return { data: { manager: false, platform_access: false,
      request: { requested_by: 'ad@colts.test', requested_at: '2026-12-14T15:00:00Z' } } };
    return {};
  } };
  const layout = new Element('div'), panel = new Element('section'), tab = new Element('button');
  tab.hidden = true;
  tab.removeAttribute = name => { delete tab.attributes[name]; };
  const { start } = load('staff-limited.js', 'startLimitedView');
  const view = start(client, { layout, panel, tab, schoolName: slug => ({ 'freehold-boro': 'Freehold Boro' })[slug] ?? slug });
  return { view, layout, panel, tab, calls };
}

test('an Off school’s AD sees only its divisional schedules, grouped, with Print and Download', async () => {
  const f = limited();
  await f.view.show({ slug: 'colts-neck', name: 'Colts Neck' });
  assert.ok(f.layout.classList.contains('is-limited'));
  assert.equal(f.panel.hidden, false);
  assert.equal(f.tab.hidden, false, 'the Conference schedules tab shows in the menu');
  assert.equal(f.tab.attributes['aria-current'], 'true');
  assert.deepEqual(f.calls.map(call => call.name).sort(), ['read_conference_schedule', 'read_platform_access']);
  const shown = texts(f.panel);
  assert.ok(shown.includes('Girls Varsity Volleyball · B North · 2 games'));
  assert.ok(shown.includes('vs. Freehold Boro'));
  assert.ok(shown.includes('@ Red Bank Regional'));
  assert.ok(shown.includes('3:45 PM'));
  assert.ok(shown.includes('TBD'));
  assert.equal(findButton(f.panel, 'Print').disabled, false);
  assert.equal(findButton(f.panel, 'Download spreadsheet').disabled, false);
  f.view.hide();
  assert.equal(f.layout.classList.contains('is-limited'), false);
  assert.equal(f.panel.hidden, true);
  assert.equal(f.tab.hidden, true, 'an On school’s AD keeps the usual tabs');
});

test('Turn on full access sends one request and then says it was sent', async () => {
  const f = limited();
  await f.view.show({ slug: 'colts-neck', name: 'Colts Neck' });
  await findButton(f.panel, 'Turn on full access').onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1))), { name: 'request_platform_access', args: { p_school: 'colts-neck' } });
  assert.equal(findButton(f.panel, 'Turn on full access'), undefined);
  assert.ok(texts(f.panel).some(text => /^✓ Request sent December 14/.test(text)));
  const again = limited({ requested_by: 'ad@colts.test', requested_at: '2026-12-14T15:00:00Z' });
  await again.view.show({ slug: 'colts-neck', name: 'Colts Neck' });
  assert.equal(findButton(again.panel, 'Turn on full access'), undefined, 'a sent request isn’t offered again');
});
