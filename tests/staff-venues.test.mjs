// Covers the school venue editor's setup and permission states.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

class Element {
  constructor() {
    this.children = [];
    this.hidden = false;
    this.value = '';
    this.dataset = {};
    this.classList = { add() {} };
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this[name] = value; }
  addEventListener() {}
  removeEventListener() {}
  focus() {}
}

function mount(result, insertResult = () => ({ error: null }), options = {}, written = { data: [{ id: 'saved' }], error: null }) {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    createElement() { return new Element(); },
  };
  const fields = {
    location: new Element(),
    home_away: Object.assign(new Element(), { value: 'Home' }),
    opponent_school_id: new Element(),
  };
  const addForm = document.getElementById('venue-add');
  addForm.elements = { venue_name: new Element(), venue_address: new Element(),
    venue_needs_bus: Object.assign(new Element(), { checked: false }) };
  document.getElementById('venue-pick').firstChild = { textContent: '' };
  // result is one response for every read, or a function of the selected columns.
  const inserts = [];
  const client = { from: () => ({
    select: async columns => typeof result === 'function' ? result(columns) : result,
    insert: async row => { inserts.push(row); return insertResult(row); },
    update: () => ({ eq: () => ({ select: async () => written }) }),
    delete: () => ({ eq: () => ({ select: async () => written }) }),
  }) };
  const context = vm.createContext({ document, Option: class {}, });
  vm.runInContext(readFileSync(new URL('../js/staff-venues.js', import.meta.url), 'utf8'), context);
  const controller = context.startStaffVenues(client, {
    currentSchool: () => ({ slug: 'marlboro', name: 'Marlboro' }),
    schools: () => [],
    fields,
    ...options,
  });
  return { controller, document, addForm, inserts };
}

test('missing venue table explains the test-project setup and keeps edits disabled', async () => {
  const { controller, document } = mount({ data: null, error: { code: 'PGRST205' } });
  await controller.load();
  assert.match(document.getElementById('venue-status').textContent, /apply the venue migration in the test project/);
  assert.equal(document.getElementById('venue-add').hidden, true);
});

test('other venue load errors are not mislabeled as missing database setup', async () => {
  const { controller, document } = mount({ data: null, error: { code: '42501' } });
  await controller.load();
  assert.match(document.getElementById('venue-status').textContent, /could not load/);
  assert.doesNotMatch(document.getElementById('venue-status').textContent, /apply the venue migration/);
});

test('a successful venue load enables the add form and row editing controls', async () => {
  const { controller, document } = mount({
    data: [{ id: 'venue-1', school_id: 'marlboro', name: 'Main Gym', address: null }],
    error: null,
  });
  await controller.load();
  assert.equal(document.getElementById('venue-add').hidden, false);
  const [venue] = document.getElementById('venue-list').children;
  assert.equal(venue.children[0].disabled, false);
  // Name, the off-site tag, address, the off-site checkbox, then Save and Delete.
  assert.equal(venue.children[1].hidden, true);
  assert.equal(venue.children[3].hidden, false);
  assert.equal(venue.children[4].textContent, 'Save');
  assert.equal(venue.children[5].hidden, false);
});

test('a saved off-site venue shows a tag beside its name', async () => {
  const { controller, document } = mount({
    data: [{ id: 'venue-1', school_id: 'marlboro', name: 'JCC Deal', address: null, needs_bus: true }], error: null,
  });
  await controller.load();
  const [venue] = document.getElementById('venue-list').children;
  assert.equal(venue.children[1].textContent, 'Off-site · bus');
  assert.equal(venue.children[1].hidden, false);
  assert.equal(venue.children[3].children[0].checked, true);
});

test('without the off-site database update the option is greyed out with the reason', async () => {
  const { controller, document, addForm } = mount(columns => columns.includes('needs_bus')
    ? { data: null, error: { code: '42703' } }
    : { data: [{ id: 'venue-1', school_id: 'marlboro', name: 'Main Gym', address: null }], error: null });
  await controller.load();
  assert.equal(addForm.elements.venue_needs_bus.disabled, true);
  assert.match(document.getElementById('venue-offsite-note').textContent, /database update/);
  assert.equal(document.getElementById('venue-offsite-note').hidden, false);
});

test('adding a venue says whether it was saved as off-site', async () => {
  const { controller, document, addForm, inserts } = mount({ data: [], error: null });
  await controller.load();
  addForm.reset = () => {};
  addForm.elements.venue_name.value = 'JCC Deal';
  addForm.elements.venue_needs_bus.checked = true;
  await addForm.onsubmit({ preventDefault() {} });
  assert.equal(inserts[0].needs_bus, true);
  assert.match(document.getElementById('venue-status').textContent, /JCC Deal was added as an off-site venue/);
});

test('if the database drops the off-site column, the venue is still added and the message says so', async () => {
  const { controller, document, addForm, inserts } = mount({ data: [], error: null },
    row => row.needs_bus ? { error: { code: 'PGRST204' } } : { error: null });
  await controller.load();
  addForm.reset = () => {};
  addForm.elements.venue_name.value = 'JCC Deal';
  addForm.elements.venue_needs_bus.checked = true;
  await addForm.onsubmit({ preventDefault() {} });
  assert.equal(inserts.length, 2);
  assert.equal(inserts[1].needs_bus, undefined);
  assert.match(document.getElementById('venue-status').textContent, /was added, but not as off-site/);
});

test('a venue marked off-site makes home games there need a bus', async () => {
  const { controller } = mount({
    data: [{ id: 'venue-1', school_id: 'marlboro', name: 'JCC Deal', address: null, needs_bus: true },
      { id: 'venue-2', school_id: 'marlboro', name: 'Main Gym', address: null, needs_bus: false },
      { id: 'venue-3', school_id: 'colts-neck', name: 'Other Pool', address: null, needs_bus: true }],
    error: null,
  });
  await controller.load();
  assert.equal(controller.needsBus('JCC Deal'), true);
  assert.equal(controller.needsBus(' jcc deal '), true);
  assert.equal(controller.needsBus('Main Gym'), false);
  assert.equal(controller.needsBus('Other Pool'), false);
  assert.equal(controller.needsBus(''), false);
});

const everyVenue = {
  data: [
    { id: 'v1', school_id: 'marlboro', name: 'Main Gym', address: '1 School Rd', needs_bus: false },
    { id: 'v2', school_id: 'colts-neck', name: 'Turf Field', address: null, needs_bus: false },
    { id: 'v3', school_id: 'marlboro', name: 'Aquatic Center', address: 'Route 9', needs_bus: true },
  ],
  error: null,
};
const twoSchools = () => [{ slug: 'marlboro', name: 'Marlboro' }, { slug: 'colts-neck', name: 'Colts Neck' }];

test('the Venues tab lists every school, grouped and searchable, for list admins', async () => {
  const { controller, document } = mount(everyVenue, undefined, { listAdmin: true, schools: twoSchools });
  await controller.showAll();
  const groups = document.getElementById('venue-all-list').children;
  assert.deepEqual(groups.map(group => group.children[0].textContent), ['Colts Neck', 'Marlboro']);
  const marlboro = groups[1].children[1].children;
  assert.deepEqual(marlboro.map(row => row.children[0].value), ['Aquatic Center', 'Main Gym']);
  // Labels name the school, since every school's list is on one page.
  assert.equal(marlboro[1].children[5]['aria-label'], 'Delete Main Gym at Marlboro');
  assert.equal(marlboro[1].children[5].hidden, false);

  document.getElementById('venue-all-search').value = 'route 9';
  document.getElementById('venue-all-search').oninput();
  const found = document.getElementById('venue-all-list').children;
  assert.deepEqual(found.map(group => group.children[0].textContent), ['Marlboro']);
  document.getElementById('venue-all-search').value = 'nothing like this';
  document.getElementById('venue-all-search').oninput();
  assert.match(document.getElementById('venue-all-list').children[0].textContent, /No venues match/);
});

test('ADs never get the every-school list', async () => {
  const { controller, document } = mount(everyVenue, undefined, { schools: twoSchools });
  await controller.load();
  assert.equal(document.getElementById('venue-all-list').children.length, 0);
});

test('a venue change the database refuses says so instead of "Venue saved"', async () => {
  const refused = { data: [], error: null };
  const { controller, document } = mount(everyVenue, undefined, { listAdmin: true, schools: twoSchools }, refused);
  await controller.showAll();
  const row = () => document.getElementById('venue-all-list').children[1].children[1].children[1];
  await row().children[4].onclick();
  assert.match(document.getElementById('venue-all-status').textContent, /not changed/);
  const remove = row().children[5];
  await remove.onclick();
  await remove.onclick();
  assert.match(document.getElementById('venue-all-status').textContent, /could not be deleted/);
});

test('an allowed venue change reports the school it belongs to', async () => {
  const { controller, document } = mount(everyVenue, undefined, { listAdmin: true, schools: twoSchools });
  await controller.showAll();
  const remove = document.getElementById('venue-all-list').children[1].children[1].children[1].children[5];
  await remove.onclick();
  await remove.onclick();
  assert.match(document.getElementById('venue-all-status').textContent, /Main Gym at Marlboro was removed/);
});
