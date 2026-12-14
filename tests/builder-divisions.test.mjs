// Checks contextual division names, edition handling, published edits and safe fallbacks for the builder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const { choices, defaults, lists, apply, key, schoolsFor } = vm.runInNewContext([
  'data/school-directory.js', 'data/team-sports.js', 'data/conference-resources.js', 'js/resource-lists.js', 'js/division-edits.js', 'js/builder-divisions.js',
].map(read).join('\n') + '\n({choices:builderDivisionChoices,defaults:builderTeamDefaults,lists:shoreConferenceResources.divisionLists,apply:applyDivisionEdits,key:divisionListKey,schoolsFor:builderDivisionSchools})');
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

const footballDivisions = ['A North', 'B North', 'C North', 'D North', 'A South', 'B South', 'C South'];

test('choosing football moves the form to its boys fall list and offers only football divisions', () => {
  const start = { sport: 'Football', gender: 'Girls', season: 'Fall' };
  const next = defaults(lists, start);
  assert.deepEqual({ ...next }, { gender: 'Boys', season: 'Fall' });
  assert.deepEqual(Array.from(choices(lists, { ...start, ...next, year: 2027, level: 'Varsity' }).names), footballDivisions);
});

test('a sport keeps a gender and season that already have a saved list', () => {
  assert.deepEqual({ ...defaults(lists, { sport: 'Baseball', gender: 'Girls', season: 'Fall' }) }, { gender: 'Boys', season: 'Spring' });
  assert.deepEqual({ ...defaults(lists, { sport: 'Soccer', gender: 'Girls', season: 'Fall' }) }, { gender: 'Girls', season: 'Fall' });
  assert.deepEqual({ ...defaults(lists, { sport: 'Tennis', gender: 'Boys', season: 'Fall' }) }, { gender: 'Boys', season: 'Spring' });
  assert.deepEqual({ ...defaults(lists, { sport: 'Bowling', gender: 'Girls', season: 'Winter' }) }, { gender: 'Girls', season: 'Winter' });
});

test('a sport with saved lists never borrows other sports\' division names', () => {
  const girls = choices(lists, { sport: 'Football', gender: 'Girls', season: 'Fall', year: 2027, level: 'Varsity' });
  assert.deepEqual(Array.from(girls.names), footballDivisions);
  assert.match(girls.note, /Boys Fall 2026 Football list/);
  const early = choices(lists, { sport: 'Football', gender: 'Boys', season: 'Fall', year: 2024, level: 'Varsity' });
  assert.deepEqual(Array.from(early.names), footballDivisions);
  assert.deepEqual(Array.from(choices(lists, { ...selection, sport: '' }).names), []);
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

test('boys and girls swimming draws its division names from both lists and stays selected', () => {
  const both = choices(lists, { sport: 'Swimming', gender: 'Boys and Girls', season: 'Winter', year: 2027, level: 'Varsity' });
  const boys = choices(lists, { sport: 'Swimming', gender: 'Boys', season: 'Winter', year: 2027, level: 'Varsity' });
  const girls = choices(lists, { sport: 'Swimming', gender: 'Girls', season: 'Winter', year: 2027, level: 'Varsity' });
  assert.deepEqual(Array.from(both.names).sort(), [...new Set([...boys.names, ...girls.names])].sort());
  assert.deepEqual({ ...defaults(lists, { sport: 'Swimming', gender: 'Boys and Girls', season: 'Fall' }) }, { gender: 'Boys and Girls', season: 'Winter' });
  // A sport with only a boys' list moves to Boys.
  assert.equal(defaults(lists, { sport: 'Football', gender: 'Boys and Girls', season: 'Fall' }).gender, 'Boys');
});

test('choosing a division checks the schools in that division of the saved list', () => {
  const { schoolsFor, divisionLists, directory } = vm.runInNewContext([
    'data/school-directory.js', 'data/team-sports.js', 'data/conference-resources.js', 'js/resource-lists.js', 'js/builder-divisions.js',
  ].map(read).join('\n') + '\n({schoolsFor:builderDivisionSchools,divisionLists:shoreConferenceResources.divisionLists,directory:shoreSchools})');
  const basketball = { sport: 'Basketball', gender: 'Boys', season: 'Winter', year: 2027 };
  const list = divisionLists.find(item => item.genders.includes('Boys') && item.sports.some(sport => /basketball/i.test(sport)) && item.complete);
  const [division, members] = Object.entries(list.divisions)[0];
  const { slugs, missing } = schoolsFor(divisionLists, basketball, division);
  assert.equal(slugs.length + missing.length, members.length, division + ' has every school');
  assert.ok(slugs.every(slug => Object.hasOwn(directory, slug)));
  assert.equal(new Set(slugs).size, slugs.length);
  // No division, or a name the list doesn't have, checks nothing.
  assert.equal(schoolsFor(divisionLists, basketball, '').slugs, null);
  assert.equal(schoolsFor(divisionLists, basketball, 'Not a division').slugs, null);
});

test('division schools follow the selected edition and label an earlier edition without borrowing a future one', () => {
  const edition = (year, members) => ({ sports:['Tennis'], genders:['Girls'], season:'Fall', year,
    complete:true, divisions:{'A North':members} });
  const editions = [edition(2028, ['colts-neck']), edition(2026, ['shore-regional']), edition(2027, ['marlboro'])];
  assert.deepEqual(Array.from(schoolsFor(editions, selection, 'A North').slugs), ['marlboro']);
  assert.deepEqual(Array.from(schoolsFor(editions, {...selection, year:2026}, 'A North').slugs), ['shore-regional']);
  assert.equal(schoolsFor(editions, {...selection, year:2029}, 'A North').source, 'Fall 2028');
  assert.equal(schoolsFor(editions, {...selection, year:2025}, 'A North').slugs, null);
});

test('fallback division names do not select schools from another sport, gender or season', () => {
  const edition = { sports:['Tennis'], genders:['Girls'], season:'Fall', year:2026,
    complete:true, divisions:{'A North':['marlboro']} };
  for (const context of [{sport:'Bowling'}, {gender:'Boys'}, {season:'Spring'}]) {
    assert.equal(schoolsFor([edition], {...selection,...context}, 'A North').slugs, null);
  }
  assert.equal(schoolsFor([{...edition,complete:false}], selection, 'A North').slugs, null);
});

test('combined schedules include both teams, split combined school entries and report unknown printed names', () => {
  const edition = { sports:['Swimming'], season:'Winter', year:2027, complete:true };
  const editions = [
    {...edition,genders:['Boys'],divisions:{'A North':['marlboro/colts-neck','(Unlisted school)']}},
    {...edition,genders:['Girls'],divisions:{'A North':['marlboro','shore-regional']}},
  ];
  const result = schoolsFor(editions, {...selection,sport:'Swimming',gender:'Boys and Girls',season:'Winter'}, 'A North');
  assert.deepEqual(Array.from(result.slugs), ['marlboro','colts-neck','shore-regional']);
  assert.deepEqual(Array.from(result.missing), ['(Unlisted school)']);
});
