// Verifies invited-access reviews, permissions, revisions, and cleanup with the real browser controller.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

class Element {
  constructor(tag = 'div') { this.tag = tag; this.children = []; this.value = ''; this.open = false; this.disabled = false; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  querySelectorAll(selector) {
    const all = this.children.flatMap(child => typeof child === 'object' ? [child, ...child.querySelectorAll('*')] : []);
    return selector === '*' ? all : all.filter(child => child.tag === selector);
  }
  showModal() { this.open = true; }
  close() { this.open = false; if (this.onclose) this.onclose(); }
  focus() {}
  setAttribute(key, value) { this[key] = value; }
}

const schoolList = [{slug: 'marlboro', name: 'Marlboro'}, {slug: 'colts-neck', name: 'Colts Neck'}, {slug: 'shore-regional', name: 'Shore Regional'}];
const ad = (email = 'ad@school.org', revision = 4) => ({email, name: 'School AD', role: 'ad', school_id: 'marlboro', access_revision: revision});
const office = {email: 'office@conference.org', name: 'Office', role: 'conference_office', school_id: null, access_revision: 2};
const site = {email: 'admin@conference.org', name: 'Admin', role: 'site_admin', school_id: null, access_revision: 1};

function mount(rpc, invite = {role: 'site_admin', email: site.email}, directory = []) {
  const elements = new Map();
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement(tag) { return new Element(tag); },
  };
  const context = vm.createContext({document});
  vm.runInContext(readFileSync(new URL('../js/staff-access.js', import.meta.url), 'utf8'), context);
  const controller = context.startStaffAccess({rpc}, invite, () => schoolList, () => directory);
  const element = id => document.getElementById('staff-access-' + id);
  const fill = (email, role = 'ad', school = 'marlboro') => {
    element('email').value = email; element('name').value = 'New Person';
    element('role').value = role; element('school').value = school;
  };
  const review = () => element('form').onsubmit({preventDefault() {}});
  const buttons = () => element('list').querySelectorAll('button');
  const remount = () => context.startStaffAccess({rpc}, invite, () => schoolList, () => directory);
  return {controller, element, fill, review, buttons, context, remount};
}

test('access list filters and sorts without clearing an access edit or making requests', async () => {
  let calls = 0;
  const ui = mount(async () => { calls++; return {data: {actor_role: 'site_admin', accounts: [
    {...ad(), name: 'Zoe'}, {...ad('amy@school.org'), name: 'Amy', school_id: 'colts-neck'}, office, site,
  ]}}; });
  await ui.controller.load();
  const names = () => ui.element('list').children.map(row => row.children[0].textContent);
  assert.deepEqual(names(), ['Admin', 'Amy', 'Office', 'Zoe']);
  assert.equal(ui.element('submit').textContent, 'Add');
  assert.equal(ui.element('arrow-name').textContent, '\u2191');
  assert.equal(ui.element('arrow-school').textContent, '\u2193');
  ui.buttons()[0].onclick();
  ui.element('search').value = '  MARLBORO ';
  ui.element('search').oninput();
  assert.deepEqual(names(), ['Zoe']);
  assert.equal(ui.element('email').value, 'amy@school.org');
  ui.element('search').value = '';
  ui.element('sort-school').onclick();
  assert.deepEqual(names(), ['Amy', 'Zoe', 'Admin', 'Office']);
  ui.element('sort-school').onclick();
  assert.deepEqual(names(), ['Office', 'Admin', 'Zoe', 'Amy']);
  assert.equal(ui.element('heading-school')['aria-sort'], 'descending');
  assert.equal(ui.element('arrow-school').textContent, '\u2193');
  ui.element('sort-school').onclick();
  assert.equal(ui.element('arrow-school').textContent, '\u2191');
  ui.element('search').value = 'Colts Neck';
  ui.element('search').oninput();
  assert.deepEqual(names(), ['Amy']);
  ui.element('search').value = 'no match';
  ui.element('search').oninput();
  assert.match(ui.element('list').children[0].children[0].textContent, /No people match/);
  assert.equal(calls, 1);
});

test('AD users never load or see invited-access controls', async () => {
  let calls = 0;
  const ui = mount(async () => { calls++; }, {role: 'ad'});
  assert.equal(await ui.controller.load(), false);
  assert.equal(ui.element('panel').hidden, true);
  assert.equal(calls, 0);
});

test('verified conference role limits stale site-admin hint to AD access', async () => {
  const ui = mount(async () => ({data: {actor_role: 'conference_office', accounts: [ad(), office, site]}}));
  await ui.controller.load();
  assert.deepEqual(ui.element('role').children.map(option => option.value), ['ad']);
  assert.equal(ui.buttons().length, 2);
  ui.fill('new@conference.org', 'conference_office', '');
  await ui.review();
  assert.equal(ui.element('review').open, false);
  assert.match(ui.element('status').textContent, /AD access/i);
});

test('creates another AD for the same school only after a review and sends no revision', async () => {
  const mutations = [];
  const ui = mount(async (name, args) => {
    if (name === 'list_staff_access') return {data: {actor_role: 'site_admin', accounts: [ad()]}};
    mutations.push(args); return {data: ad(args.p_email)};
  });
  await ui.controller.load();
  ui.fill(' NEW@SCHOOL.ORG ');
  await ui.review();
  assert.equal(mutations.length, 0);
  assert.equal(ui.element('review').open, true);
  assert.match(ui.element('review-summary').textContent, /new@school.org[\s\S]*Marlboro/);
  await ui.element('review-confirm').onclick();
  assert.equal(mutations.length, 1);
  assert.equal(mutations[0].p_expected_revision, null);
  assert.equal(mutations[0].p_school, 'marlboro');
  assert.equal(mutations[0].p_remove, false);
  assert.equal(ui.element('review').open, false);
});

test('site admins can invite an AD to a directory school and review its real name', async () => {
  const mutations = [];
  const directory = [{slug: 'north-harbor', name: 'North Harbor High School'}];
  const ui = mount(async (name, args) => {
    if (name === 'list_staff_access') return {data: {actor_role: 'site_admin', accounts: []}};
    mutations.push(args);
    return {data: {}};
  }, {role: 'site_admin', email: site.email}, directory);
  await ui.controller.load();
  assert.ok(ui.element('school').children.some(item =>
    item.value === 'north-harbor' && item.textContent === 'North Harbor High School'));
  ui.fill('ad@northharbor.org', 'ad', 'north-harbor');
  await ui.review();
  assert.match(ui.element('review-summary').textContent, /North Harbor High School/);
  await ui.element('review-confirm').onclick();
  assert.equal(mutations[0].p_school, 'north-harbor');
  assert.match(ui.element('status').textContent, /School added to the platform/);
});

test('duplicate email cannot turn a new invitation into an update', async () => {
  let mutations = 0;
  const ui = mount(async name => name === 'list_staff_access'
    ? {data: {actor_role: 'site_admin', accounts: [ad()]}} : (mutations++, {data: {}}));
  await ui.controller.load(); ui.fill('AD@school.org'); await ui.review();
  assert.equal(ui.element('review').open, false);
  assert.match(ui.element('status').textContent, /already.*Edit/i);
  assert.equal(mutations, 0);
});

test('reviewed reassignment keeps the selected record revision and old assignment', async () => {
  const mutations = [];
  const ui = mount(async (name, args) => name === 'list_staff_access'
    ? {data: {actor_role: 'site_admin', accounts: [ad()]}} : (mutations.push(args), {data: ad()}));
  await ui.controller.load(); ui.buttons()[0].onclick();
  assert.equal(ui.element('email').disabled, true);
  ui.element('school').value = 'colts-neck'; await ui.review();
  assert.match(ui.element('review-summary').textContent, /Marlboro[\s\S]*Colts Neck/);
  await ui.element('review-confirm').onclick();
  assert.equal(mutations[0].p_expected_revision, 4);
  assert.equal(mutations[0].p_school, 'colts-neck');
});

test('remove reviews current assignment and carries revision', async () => {
  const mutations = [];
  const ui = mount(async (name, args) => name === 'list_staff_access'
    ? {data: {actor_role: 'site_admin', accounts: [ad()]}} : (mutations.push(args), {data: {removed: true}}));
  await ui.controller.load(); ui.buttons()[1].onclick();
  assert.match(ui.element('review-summary').textContent, /Remove School AD — Marlboro access for ad@school\.org\? They will lose staff access/);
  assert.equal(mutations.length, 0);
  await ui.element('review-confirm').onclick();
  assert.equal(mutations[0].p_expected_revision, 4);
  assert.equal(mutations[0].p_remove, true);
});

test('site admins may invite several conference admins and never assign site admin', async () => {
  const mutations = [];
  const ui = mount(async (name, args) => name === 'list_staff_access'
    ? {data: {actor_role: 'site_admin', accounts: [office, site]}} : (mutations.push(args), {data: office}));
  await ui.controller.load();
  assert.deepEqual(ui.element('role').children.map(option => option.value), ['ad', 'conference_office']);
  assert.equal(ui.buttons().length, 2);
  ui.fill('second@conference.org', 'conference_office'); await ui.review();
  await ui.element('review-confirm').onclick();
  assert.equal(mutations[0].p_role, 'conference_office');
  assert.equal(mutations[0].p_school, null);
  ui.fill('new@conference.org', 'site_admin'); await ui.review();
  assert.equal(ui.element('review').open, false);
});

test('stale rejection refreshes records and demands a new review with a fresh revision', async () => {
  let revision = 4, calls = 0;
  const revisions = [];
  const ui = mount(async (name, args) => {
    if (name === 'list_staff_access') { calls++; return {data: {actor_role: 'site_admin', accounts: [ad('ad@school.org', revision)]}}; }
    revisions.push(args.p_expected_revision);
    if (revision === 4) { revision = 7; return {error: {code: '40001'}}; }
    return {data: ad()};
  });
  await ui.controller.load(); ui.buttons()[0].onclick(); await ui.review();
  await ui.element('review-confirm').onclick();
  assert.equal(calls, 2);
  assert.equal(ui.element('review').open, false);
  assert.equal(ui.element('email').value, '');
  await ui.element('review-confirm').onclick();
  assert.deepEqual(revisions, [4]);
  ui.buttons()[0].onclick(); await ui.review(); await ui.element('review-confirm').onclick();
  assert.deepEqual(revisions, [4, 7]);
});

test('revoked actor access hides and clears records, drafts, and pending review', async () => {
  let revoked = false;
  const ui = mount(async () => revoked ? {error: {code: '42501'}} : {data: {actor_role: 'site_admin', accounts: [ad()]}});
  await ui.controller.load(); ui.buttons()[0].onclick(); await ui.review();
  revoked = true; await ui.controller.load();
  assert.equal(ui.element('panel').hidden, true);
  assert.equal(ui.element('list').children.length, 0);
  assert.equal(ui.element('email').value, '');
  assert.equal(ui.element('review').open, false);
});

test('late loads after reset or stop cannot repaint access', async () => {
  let complete;
  const ui = mount(() => new Promise(resolve => complete = resolve));
  const loading = ui.controller.load(); ui.controller.reset();
  complete({data: {actor_role: 'site_admin', accounts: [ad()]}}); await loading;
  assert.equal(ui.element('panel').hidden, true);
  assert.equal(ui.element('list').children.length, 0);
  ui.controller.stop();
  assert.equal(ui.element('form').onsubmit, null);
  assert.equal(await ui.controller.load(), false);
});

test('invalid schools, email, and name cannot be reviewed', async () => {
  const ui = mount(async () => ({data: {actor_role: 'site_admin', accounts: []}}));
  await ui.controller.load();
  for (const values of [['bad', 'ad', 'marlboro'], ['ad@example.org', 'ad', 'unknown']]) {
    ui.fill(...values); await ui.review(); assert.equal(ui.element('review').open, false);
  }
  ui.fill('ad@example.org'); ui.element('name').value = '  '; await ui.review();
  assert.equal(ui.element('review').open, false);
  ui.element('name').value = 'x'.repeat(101); await ui.review();
  assert.equal(ui.element('review').open, false);
});

test('double confirmation sends one write and reset restores usable controls after a late save', async () => {
  let finish, writes = 0;
  const ui = mount(async name => {
    if (name === 'list_staff_access') return {data: {actor_role: 'site_admin', accounts: []}};
    writes++; return await new Promise(resolve => finish = resolve);
  });
  await ui.controller.load(); ui.fill('ad@example.org'); await ui.review();
  const saving = ui.element('review-confirm').onclick();
  await ui.element('review-confirm').onclick();
  assert.equal(writes, 1);
  ui.controller.reset(); finish({data: ad()}); await saving;
  assert.equal(ui.element('panel').hidden, true);
  assert.equal(ui.element('list').children.length, 0);
  await ui.controller.load(); ui.fill('other@example.org'); await ui.review();
  assert.equal(ui.element('review-cancel').disabled, false);
});

test('denied save reloads permission and clears everything when the actor has been revoked', async () => {
  let revoked = false;
  const ui = mount(async name => {
    if (name === 'manage_staff_access') { revoked = true; return {error: {code: '42501'}}; }
    return revoked ? {error: {code: '42501'}} : {data: {actor_role: 'site_admin', accounts: [ad()]}};
  });
  await ui.controller.load(); ui.buttons()[1].onclick(); await ui.element('review-confirm').onclick();
  assert.equal(ui.element('panel').hidden, true);
  assert.equal(ui.element('list').children.length, 0);
  assert.equal(ui.element('review').open, false);
  assert.match(ui.element('status').textContent, /cannot manage staff access/);
});

test('unreachable list fails closed and can be retried', async () => {
  let offline = true;
  const ui = mount(async () => {
    if (offline) throw new Error('offline');
    return {data: {actor_role: 'conference_office', accounts: []}};
  });
  assert.equal(await ui.controller.load(), false);
  assert.equal(ui.element('panel').hidden, true);
  assert.match(ui.element('status').textContent, /could not load/);
  offline = false;
  assert.equal(await ui.controller.load(), true);
});

// One email can hold several access rows, such as the conference president who is also a school's AD.
const president = {email: 'pres@conference.org', name: 'President', role: 'conference_office', school_id: null, access_revision: 7};
const presidentAd = {...president, role: 'ad', school_id: 'shore-regional', access_revision: 8};

test('a second role for the same email is added as its own row, with the other access named', async () => {
  const mutations = [];
  const ui = mount(async (name, args) => name === 'list_staff_access'
    ? {data: {actor_role: 'site_admin', accounts: [president, site]}} : (mutations.push(args), {data: {}}));
  await ui.controller.load();
  ui.fill('PRES@conference.org', 'ad', 'shore-regional');
  await ui.review();
  assert.equal(ui.element('review').open, true);
  const summary = ui.element('review-summary').textContent;
  assert.match(summary, /Added access: pres@conference\.org — New Person — School AD — Shore Regional/);
  assert.match(summary, /Their other access stays: Conference admin\./);
  assert.match(summary, /Working as/);
  await ui.element('review-confirm').onclick();
  assert.equal(mutations[0].p_expected_revision, null);
  assert.equal(mutations[0].p_role, 'ad');
});

test('the same role twice for one email is refused before review, and on edit', async () => {
  let mutations = 0;
  const ui = mount(async name => name === 'list_staff_access'
    ? {data: {actor_role: 'site_admin', accounts: [president, presidentAd]}} : (mutations++, {data: {}}));
  await ui.controller.load();
  ui.fill('pres@conference.org', 'ad', 'marlboro');
  await ui.review();
  assert.equal(ui.element('review').open, false);
  assert.match(ui.element('status').textContent, /already has School AD access\. Use Edit on that row/);
  // Editing the AD row to Conference admin would duplicate the row they already have.
  const rows = ui.element('list').children;
  const adRow = rows.find(row => row.children[3].textContent === 'School AD');
  adRow.children[4].children[0].children[0].onclick();
  ui.element('role').value = 'conference_office';
  await ui.review();
  assert.equal(ui.element('review').open, false);
  assert.match(ui.element('status').textContent, /already has Conference admin access/);
  // Editing the AD row's school is fine and names only that row's revision.
  ui.element('role').value = 'ad'; ui.element('school').value = 'marlboro';
  await ui.review();
  assert.equal(ui.element('review').open, true);
  assert.match(ui.element('review-summary').textContent, /Their other access stays: Conference admin/);
  assert.equal(mutations, 0);
});

test('removing one of two roles says the other stays', async () => {
  const ui = mount(async () => ({data: {actor_role: 'site_admin', accounts: [president, presidentAd]}}));
  await ui.controller.load();
  const adRow = ui.element('list').children.find(row => row.children[3].textContent === 'School AD');
  adRow.children[4].children[0].children[1].onclick();
  const summary = ui.element('review-summary').textContent;
  assert.match(summary, /Remove School AD — Shore Regional access for pres@conference\.org\?/);
  assert.match(summary, /Their other access stays: Conference admin\./);
  assert.doesNotMatch(summary, /lose staff access/);
});

test('a conference admin cannot change a person who also holds conference access, or their own rows', async () => {
  const ui = mount(async () => ({data: {actor_role: 'conference_office', accounts: [president, presidentAd, ad()]}}),
    {role: 'conference_office', email: 'office2@conference.org'});
  await ui.controller.load();
  const actions = email => ui.element('list').children.filter(row => row.children[1].textContent === email)
    .flatMap(row => row.children[4].children);
  assert.equal(actions('pres@conference.org').length, 0);
  assert.equal(actions('ad@school.org').length, 1);
  const self = mount(async () => ({data: {actor_role: 'site_admin', accounts: [president, presidentAd]}}),
    {role: 'site_admin', email: 'pres@conference.org'});
  await self.controller.load();
  assert.equal(self.buttons().length, 0);
});

test('adding an AD offers their school’s switch when it is off, and a message to send', async () => {
  const accounts = [];
  const ui = mount(async (name, args) => {
    if (name === 'manage_staff_access') { accounts.push(ad(args.p_email)); return {data: {}}; }
    return {data: {actor_role: 'site_admin', accounts}};
  });
  const switched = [];
  ui.context.startPlatformAccess = () => ({load: async () => {}, reset() {}, isOff: slug => slug === 'marlboro' && !switched.length,
    turnOn: async slug => { switched.push(slug); return true; }});
  const again = ui.remount();
  await again.load();
  ui.fill('new@school.org');
  await ui.review();
  await ui.element('review-confirm').onclick();
  const next = ui.element('next');
  assert.equal(next.hidden, false);
  const message = next.querySelectorAll('textarea')[0].value;
  assert.match(message, /^Hi New Person,[\s\S]*athletic director access for Marlboro[\s\S]*new@school\.org/);
  const turnOn = next.querySelectorAll('button').find(item => item.textContent === 'Turn on full access');
  await turnOn.onclick();
  assert.deepEqual(switched, ['marlboro']);
  assert.equal(turnOn.hidden, true);
  // Removing someone, or leaving the tab, clears it.
  ui.buttons()[1].onclick();
  await ui.element('review-confirm').onclick();
  assert.equal(next.hidden, true);
});
