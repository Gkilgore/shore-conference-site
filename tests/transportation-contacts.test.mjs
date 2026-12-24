// Checks that a school can keep several transportation contacts: listing, adding, refusing repeats and removing.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../js/staff-transportation.js', import.meta.url), 'utf8');

function element() {
  const listeners = {};
  return { hidden: true, disabled: false, value: '', textContent: '', className: '', children: [], attributes: {}, listeners,
    reset() {}, showModal() { this.open = true; }, close() { this.open = false; }, focus() { this.focused = true; },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, run) { (listeners[name] ??= []).push(run); },
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
  };
}

// rows: the saved contacts. fail: an error each named action answers with.
function screen(rows, fail = {}) {
  const elements = new Map();
  const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const submit = element();
  get('transportation-contact-form').querySelector = () => submit;
  const calls = [];
  const client = { from(table) {
    assert.equal(table, 'school_transportation_contacts');
    return {
      select: () => ({ eq: (field, school) => ({ order: async () => {
        calls.push('read');
        return fail.read ? { error: fail.read } : { data: rows.filter(row => row.school_id === school) };
      } }) }),
      insert: async row => {
        calls.push('insert');
        if (fail.insert) return { error: fail.insert };
        rows.push({ ...row, id: 'id-' + row.email });
        return { error: null };
      },
      delete: () => ({ eq: async (field, id) => {
        calls.push('delete');
        if (fail.delete) return { error: fail.delete };
        rows.splice(rows.findIndex(row => row[field] === id), 1);
        return { error: null };
      } }),
    };
  } };
  const context = vm.createContext({ document: { getElementById: get, createElement: element } });
  vm.runInContext(code, context);
  const school = { slug: 'marlboro', name: 'Marlboro' };
  const controller = context.startStaffTransportation(client, { role: 'ad', email: 'ad@example.org' }, () => school, game => game.title);
  return { controller, get, submit, calls, school,
    status: () => get('transportation-contact-status').textContent,
    listed: () => get('transportation-contacts').children.filter(item => item.children.length).map(item => item.children[0].textContent),
    removeButton: index => get('transportation-contacts').children[index].children[1],
    async add(address) {
      get('transportation-email').value = address;
      await get('transportation-contact-form').onsubmit({ preventDefault() {} });
    } };
}

const saved = () => [{ id: 'a', school_id: 'marlboro', email: 'one@example.org' }, { id: 'b', school_id: 'marlboro', email: 'two@example.org' },
  { id: 'c', school_id: 'colts-neck', email: 'other@example.org' }];

test('the screen lists every contact of the selected school', async () => {
  const page = screen(saved());
  await page.controller.load();
  assert.deepEqual(page.listed(), ['one@example.org', 'two@example.org']);
  assert.equal(page.removeButton(1).attributes['aria-label'], 'Remove two@example.org');
  assert.equal(page.submit.disabled, false);
  assert.equal(page.status(), '');
});

test('adding a contact keeps the others, saves once and says so', async () => {
  const page = screen(saved());
  await page.controller.load();
  await page.add(' three@example.org ');
  assert.deepEqual(page.listed(), ['one@example.org', 'two@example.org', 'three@example.org']);
  assert.equal(page.calls.filter(call => call === 'insert').length, 1);
  assert.equal(page.status(), 'three@example.org added.');
  assert.equal(page.get('transportation-email').value, '');
  // The form's own submit is the only way in: a click handler beside it once sent every contact twice.
  assert.deepEqual(page.submit.listeners, {});
});

test('a repeated, unusable or failed address is explained and stays in the box', async () => {
  for (const [code, words] of [['23505', /already on the list/], ['23514', /full email address/], ['500', /could not be added/]]) {
    const page = screen(saved(), { insert: { code } });
    await page.controller.load();
    await page.add('one@example.org');
    assert.match(page.status(), words);
    assert.equal(page.get('transportation-email').value, 'one@example.org');
    assert.equal(page.submit.disabled, false);
  }
});

test('Remove takes away one contact, and a failure keeps it', async () => {
  const page = screen(saved());
  await page.controller.load();
  await page.removeButton(0).onclick();
  assert.deepEqual(page.listed(), ['two@example.org']);
  assert.equal(page.status(), 'one@example.org removed.');
  const failing = screen(saved(), { delete: { code: '500' } });
  await failing.controller.load();
  await failing.removeButton(0).onclick();
  assert.equal(failing.listed().length, 2);
  assert.match(failing.status(), /could not be removed/);
  assert.equal(failing.removeButton(0).disabled, false);
  assert.equal(failing.submit.disabled, false);
});

test('an empty list and a failed read each say what happened', async () => {
  const empty = screen([]);
  await empty.controller.load();
  assert.match(empty.get('transportation-contacts').children[0].textContent, /No contacts yet/);
  const failing = screen(saved(), { read: { code: '500' } });
  await failing.controller.load();
  assert.match(failing.status(), /could not be loaded/);
  assert.equal(failing.submit.disabled, true);
});

test('opening the email preview does not interrupt the contact list, and names every contact', async () => {
  const page = screen(saved());
  const loading = page.controller.load();
  page.controller.setPreview({ title: 'Soccer', game_date: '2026-10-01', start_time: '16:00', status: 'Scheduled', location: 'Field',
    transportation: { bus_departure: '14:00' } });
  await page.get('preview-transportation-email').onclick();
  await loading;
  assert.equal(page.submit.disabled, false);
  assert.equal(page.listed().length, 2);
  assert.equal(page.get('transportation-draft-to').textContent, 'one@example.org, two@example.org');
});
