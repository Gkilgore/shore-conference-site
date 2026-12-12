// Checks contextual division names, edition handling, published edits and safe fallbacks for the builder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const { choices, lists, apply, key } = vm.runInNewContext([
  'data/team-sports.js', 'data/conference-resources.js', 'js/resource-lists.js', 'js/division-edits.js', 'js/builder-divisions.js',
].map(read).join('\n') + '\n({choices:builderDivisionChoices,lists:shoreConferenceResources.divisionLists,apply:applyDivisionEdits,key:divisionListKey})');
const selection = { sport: 'Tennis', gender: 'Girls', season: 'Fall', year: 2027, level: 'Varsity' };

test('girls tennis offers its recorded divisions and identifies the saved edition', () => {
  const result = choices(lists, selection);
  assert.deepEqual(Array.from(result.names), ['A North', 'B North', 'C North', 'A South', 'B South', 'C South']);
  assert.match(result.note, /Fall 2026/);
  assert.match(result.note, /Confirm the participating schools/);
  const boys = choices(lists, { ...selection, gender: 'Boys', season: 'Spring' });
  assert.notDeepEqual(Array.from(boys.names), Array.from(result.names));
});

test('the selected year never silently borrows names from a future edition', () => {
  const old = { sports:['Tennis'],genders:['Girls'],season:'Fall',year:2026,divisions:{'A North':[]} };
  const future = { ...old, year:2028,divisions:{'New Division':[]} };
  assert.deepEqual(Array.from(choices([old, future], selection).names), ['A North']);
  assert.deepEqual(Array.from(choices([old, future], { ...selection,year:2028 }).names), ['New Division']);
});

test('missing lists and lower levels identify the limits of their name choices', () => {
  assert.match(choices(lists, { ...selection, sport:'Bowling',season:'Winter' }).note, /No saved division list/);
  assert.match(choices(lists, { ...selection, level:'JV' }).note, /covers varsity/);
});

test('published office changes supply the dropdown names', () => {
  const copied = structuredClone(lists);
  const tennis = copied.find(list => list.sports.includes('Tennis') && list.genders.includes('Girls'));
  apply(copied, { lists: [{ key:key(tennis),divisions:[{name:'Revised North',entries:[]}]}] });
  assert.deepEqual(Array.from(choices(copied, selection).names), ['Revised North']);
});
