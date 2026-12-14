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
  vm.runInContext('this.api = { lists: shoreConferenceResources.divisionLists, applyDivisionEdits, cleanDivisionEdits, divisionListKey, divisionBreakdown, shoreSchools, divisionGroups, currentDivisionLists, tournamentTileGroups, liveDivisionLists, liveDivisionListFor, divisionTeamLabel, liveDivisionGroups };', context);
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

function publishedView() {
  let published = null;
  const requests = [], events = [];
  const context = vm.createContext({ URL, AbortSignal,
    shoreSupabase: { url: 'https://division-fixture.invalid', publishableKey: 'fixture-public-key' },
    fetch: async (url, options) => {
      requests.push({ path: url.pathname, body: JSON.parse(options.body) });
      return { ok: true, json: async () => published };
    },
    CustomEvent: class { constructor(type) { this.type = type; } },
    window: { dispatchEvent: event => events.push(event.type) },
  });
  for (const file of ['data/team-sports.js','data/school-directory.js','data/conference-resources.js',
    'js/resource-lists.js','js/division-edits.js','js/team-info.js','js/builder-divisions.js','js/njcom-public.js']) {
    vm.runInContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context);
  }
  const api = vm.runInContext('({ startPublicDivisionEdits,originalDivisionLists,lists:shoreConferenceResources.divisionLists,divisionBreakdown,teamDivision,builderDivisionChoices,schoolTeamDivision,schools:shoreSchools })', context);
  return { ...api, requests, events, publish: content => { published = content; } };
}

test('one published alignment governs the public breakdown, school lines, school sport tiles and builder choices', async () => {
  const f = publishedView();
  const original = f.lists.find(list => list.sports[0] === 'Soccer' && list.genders[0] === 'Boys');
  f.publish({ lists:[{ key:'boys-soccer-fall-2026',divisions:[{name:'Office West',entries:['marlboro','colts-neck']}],edited_at:'2026-12-12T12:00:00Z' }] });
  await f.startPublicDivisionEdits();
  assert.equal(f.lists.find(list => list === original), original, 'open displays keep the same list reference');
  assert.equal(f.divisionBreakdown(original, f.schools).divisions[0].name, 'Office West');
  assert.equal(f.teamDivision({school:'marlboro',sport:'Soccer',gender:'Boys',level:'Varsity',date:'2026-09-10'}).division,'Office West');
  assert.equal(f.schoolTeamDivision({school_id:'marlboro'},{sport:'Soccer',gender:'Boys'},2026).name,'Office West');
  assert.deepEqual(Array.from(f.builderDivisionChoices(f.lists,{sport:'Soccer',gender:'Boys',level:'Varsity',season:'Fall',year:2026}).names),['Office West']);
  assert.deepEqual(f.requests,[{path:'/rest/v1/rpc/read_site_page',body:{p_slug:'divisions'}}]);
  assert.deepEqual(f.events,['shore:divisions-updated']);
  const saved = f.originalDivisionLists(f.lists).find(list => list.sports[0] === 'Soccer' && list.genders[0] === 'Boys');
  assert.ok(saved.divisions['A North'], 'the editor keeps the saved baseline for its restore action');
  assert.equal(saved.editedAt, undefined);
});

test('publishing a return to the saved list clears the former override in every display', async () => {
  const f = publishedView();
  f.publish({ lists:[{key:'boys-soccer-fall-2026',divisions:[{name:'Former Override',entries:['marlboro']}]}] });
  await f.startPublicDivisionEdits();
  f.publish({ lists:[] });
  await f.startPublicDivisionEdits();
  assert.equal(f.teamDivision({school:'marlboro',sport:'Soccer',gender:'Boys',level:'Varsity',date:'2026-09-10'}).division,'A North');
  const choices = f.builderDivisionChoices(f.lists,{sport:'Soccer',gender:'Boys',level:'Varsity',season:'Fall',year:2026}).names;
  assert.ok(choices.includes('A North'));
  assert.ok(!choices.includes('Former Override'));
  assert.equal(f.events.length,2);
});

test('a published next-year list joins the lists without changing this year or its tiles', () => {
  const { lists, applyDivisionEdits, divisionListKey, divisionGroups, currentDivisionLists, tournamentTileGroups } = load();
  const before = lists.length;
  const labels = JSON.stringify(tournamentTileGroups(lists, []).map(group => group.tiles.map(tile => tile.slug)));
  const applied = applyDivisionEdits(lists, { lists: [{ key: 'boys-soccer-fall-2027', edited_at: '2026-12-14T12:00:00Z', notes: [],
    divisions: [{ name: 'North', entries: ['marlboro'] }],
    added: { sports: ['Soccer'], genders: ['Boys'], season: 'Fall', year: 2027, level: 'Varsity', from: 'boys-soccer-fall-2026' } }] });
  assert.equal(applied, 1);
  assert.equal(lists.length, before + 1);
  const next = lists.at(-1);
  assert.equal(divisionListKey(next), 'boys-soccer-fall-2027');
  assert.deepEqual([...next.divisions.North], ['marlboro']);
  assert.equal(next.added, true);
  assert.equal(next.copiedFrom, 'Fall 2026');
  assert.equal(next.url, lists.find(list => divisionListKey(list) === 'boys-soccer-fall-2026').url);
  assert.ok(divisionGroups(lists).some(group => group.label === 'Fall 2027'));
  assert.equal(JSON.stringify(tournamentTileGroups(lists, []).map(group => group.tiles.map(tile => tile.slug))), labels, 'tiles stay on one year');
  assert.equal(currentDivisionLists(lists, new Date('2026-12-14T12:00')).includes(next), false);
  assert.equal(currentDivisionLists(lists, new Date('2027-08-01T12:00')).includes(next), true, 'next year takes over in July');
});

test('an added list must describe the key it is saved under', () => {
  const { cleanDivisionEdits } = load();
  const [mismatch] = cleanDivisionEdits({ lists: [{ key: 'girls-soccer-fall-2027', divisions: [],
    added: { sports: ['Soccer'], genders: ['Boys'], season: 'Fall', year: 2027 } }] });
  assert.equal(mismatch.added, undefined);
  const [bad] = cleanDivisionEdits({ lists: [{ key: 'boys-soccer-summer-2027', divisions: [],
    added: { sports: ['Soccer'], genders: ['Boys'], season: 'Summer', year: 2027 } }] });
  assert.equal(bad.added, undefined);
});

// Only one year of a season is live: publishing Fall 2027 replaces Fall 2026 on the Divisions page (Alexa, December 14).
test('a published newer year replaces that season only, and labels stay the same', () => {
  const { lists, applyDivisionEdits, divisionListKey, divisionGroups, liveDivisionLists, liveDivisionListFor } = load();
  const labelsBefore = new Map(divisionGroups(lists).flatMap(group => group.teams.map(team => [divisionListKey(team.list), team.label])));
  applyDivisionEdits(lists, { lists: lists.filter(list => list.season === 'Fall').map(list => ({
    key: divisionListKey({ ...list, year: 2027 }), edited_at: '2026-12-14T12:00:00Z', notes: [],
    divisions: Object.entries(list.divisions).map(([name, entries]) => ({ name, entries })),
    added: { sports: list.sports, genders: list.genders, season: 'Fall', year: 2027, level: 'Varsity', from: divisionListKey(list) } })) });
  const live = liveDivisionLists(lists);
  const groups = divisionGroups(live).map(group => group.label);
  assert.deepEqual(JSON.parse(JSON.stringify(groups)), ['Winter 2026–27', 'Spring 2027', 'Fall 2027']);
  const old = lists.find(list => divisionListKey(list) === 'boys-soccer-fall-2026');
  assert.equal(divisionListKey(liveDivisionListFor(old, lists)), 'boys-soccer-fall-2027', 'an old link opens its replacement');
  for (const group of divisionGroups(live)) for (const team of group.teams) {
    const before = labelsBefore.get(divisionListKey({ ...team.list, year: team.list.season === 'Fall' ? 2026 : team.list.year }));
    assert.equal(team.label, before, team.label + ' keeps its name');
  }
});

// The public page always reads Fall, Winter, Spring, whatever year is live for each (Alexa, December 14).
test('the public groups stay in season order when Fall moves to the next year first', () => {
  const { lists, applyDivisionEdits, divisionListKey, liveDivisionGroups } = load();
  const order = () => JSON.parse(JSON.stringify(liveDivisionGroups(lists).map(group => group.label)));
  assert.deepEqual(order(), ['Fall 2026', 'Winter 2026–27', 'Spring 2027']);
  applyDivisionEdits(lists, { lists: lists.filter(list => list.season === 'Fall').map(list => ({
    key: divisionListKey({ ...list, year: 2027 }), notes: [], divisions: [],
    added: { sports: list.sports, genders: list.genders, season: 'Fall', year: 2027, level: 'Varsity', from: divisionListKey(list) } })) });
  assert.deepEqual(order(), ['Fall 2027', 'Winter 2026–27', 'Spring 2027']);
});
