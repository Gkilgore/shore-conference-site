// Covers conference office changes to division lists: how they are cleaned and applied to the official lists.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function load() {
  const context = vm.createContext({});
  for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'js/resource-lists.js', 'js/division-edits.js']) {
    vm.runInContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context);
  }
  vm.runInContext('this.api = { lists: shoreConferenceResources.divisionLists, applyDivisionEdits, cleanDivisionEdits, divisionListKey, divisionBreakdown, shoreSchools };', context);
  return context.api;
}

test('a published change replaces only its own list, in place and in order', () => {
  const { lists, applyDivisionEdits, divisionListKey } = load();
  const boys = lists.find(list => divisionListKey(list) === 'boys-soccer-fall-2026');
  const girls = lists.find(list => divisionListKey(list) === 'girls-soccer-fall-2026');
  const girlsBefore = JSON.stringify(girls.divisions);
  const applied = applyDivisionEdits(lists, { lists: [{ key: 'boys-soccer-fall-2026', edited_at: '2026-12-01T15:00:00Z',
    divisions: [{ name: 'North', entries: ['marlboro', 'colts-neck'] }, { name: 'South', entries: ['toms-river-north'] }], notes: [] }] });
  assert.equal(applied, 1);
  assert.deepEqual(Object.keys(boys.divisions), ['North', 'South']);
  assert.deepEqual([...boys.divisions.North], ['marlboro', 'colts-neck']);
  assert.equal(boys.editedAt, '2026-12-01T15:00:00Z');
  assert.equal(JSON.stringify(girls.divisions), girlsBefore);
  assert.equal(girls.editedAt, undefined);
});

test('changes for unknown lists, blank names and repeated names are left out', () => {
  const { lists, applyDivisionEdits, cleanDivisionEdits } = load();
  assert.equal(applyDivisionEdits(lists, { lists: [{ key: 'no-such-list', divisions: [] }] }), 0);
  const [edit] = cleanDivisionEdits({ lists: [{ key: 'k', divisions: [
    { name: '  A   North ', entries: [' marlboro ', '', 7] }, { name: 'a north', entries: ['howell'] }, { name: '', entries: ['x'] }] }] });
  assert.deepEqual(JSON.parse(JSON.stringify(edit.divisions)), [{ name: 'A North', entries: ['marlboro'] }]);
  assert.equal(cleanDivisionEdits(null).length, 0);
  assert.equal(cleanDivisionEdits({ lists: 'nope' }).length, 0);
});

test('the pop-up and school pages read the changed list', () => {
  const { lists, applyDivisionEdits, divisionListKey, divisionBreakdown, shoreSchools } = load();
  applyDivisionEdits(lists, { lists: [{ key: 'boys-soccer-fall-2026', divisions: [{ name: 'Only', entries: ['shore-regional', 'Ocean Academy'] }], notes: ['Check Ocean Academy.'] }] });
  const boys = lists.find(list => divisionListKey(list) === 'boys-soccer-fall-2026');
  const breakdown = divisionBreakdown(boys, shoreSchools);
  assert.equal(breakdown.summary, 'All 1 division, 2 teams.');
  assert.equal(breakdown.divisions[0].members[0].name, 'Shore Regional');
  assert.equal(breakdown.divisions[0].members[1].schools.length, 0);
  assert.deepEqual([...breakdown.notes], ['Check Ocean Academy.']);
});

test('every official list has a unique key, so a change can only land on one list', () => {
  const { lists, divisionListKey } = load();
  const keys = lists.map(divisionListKey);
  assert.equal(new Set(keys).size, keys.length);
});
