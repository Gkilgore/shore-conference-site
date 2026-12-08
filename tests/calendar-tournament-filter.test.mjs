// Tests the conference calendar's Tournament filter, which a sport page's Game schedule button turns on
// (calendar.html?team=Boys+Soccer&tournament=Shore+Conference+Tournament&tournament=SCT).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const context = vm.createContext({ matchMedia: () => ({ matches: false }), URLSearchParams });
vm.runInContext(read('js/calendar.js'), context);
const request = search => JSON.parse(JSON.stringify(context.calendarTournamentRequest(search)));
const soccer = '?team=Boys+Soccer&tournament=Shore+Conference+Tournament&tournament=SCT';

test('the address names the team, then the tournament by its name and short name', () => {
  assert.deepEqual(request(soccer), { names: ['Shore Conference Tournament', 'SCT'], gender: 'Boys', sport: 'Soccer',
    label: 'Boys Soccer · Shore Conference Tournament', sentence: 'Boys Soccer Shore Conference Tournament' });
  assert.equal(context.calendarTournamentRequest('?team=Boys+Soccer'), null, 'no tournament, no filter');
  assert.deepEqual(request('?team=Field+Hockey&tournament=Coaches+Cup').names, ['Coaches Cup']);
  assert.equal(request('?team=Field+Hockey&tournament=Coaches+Cup').gender, '', 'a sport with no gender in its name');
  assert.deepEqual(request('?tournament=SCT&tournament=SCT').names, ['SCT'], 'a repeated name counts once');
});

test('a game is in the tournament when its bracket is for the same team and names the tournament', () => {
  const asked = context.calendarTournamentRequest(soccer);
  const game = extra => ({ title: 'Boys Varsity Soccer · Boys Soccer SCT · Quarterfinal 1 · Wall at Manasquan',
    tournament_name: 'Boys Soccer SCT · fictional bracket', sport: 'Soccer', gender: 'Boys', level: 'Varsity', ...extra });
  const inIt = extra => context.calendarGameInTournament(game(extra), asked);
  assert.equal(inIt({}), true);
  assert.equal(inIt({ tournament_name: 'Shore Conference Tournament' }), true, 'the full name works too');
  assert.equal(inIt({ tournament_name: 'shore conference TOURNAMENT 2027' }), true, 'whatever the case');
  assert.equal(inIt({ sport: 'Boys Soccer', gender: '' }), true, 'a sport typed with its gender');
  assert.equal(inIt({ gender: 'Girls' }), false, 'the girls bracket of the same name');
  assert.equal(inIt({ sport: 'Basketball' }), false);
  assert.equal(inIt({ tournament_name: 'Boys Soccer Coaches Cup' }), false, 'another tournament');
  assert.equal(inIt({ tournament_name: 'SCTX Invitational' }), false, 'whole words only');
  assert.equal(inIt({ tournament_name: undefined }), false, 'a school game that mentions the SCT is not a bracket game');
  const hockey = context.calendarTournamentRequest('?team=Field+Hockey&tournament=Coaches+Cup');
  assert.equal(context.calendarGameInTournament({ tournament_name: 'Field Hockey Coaches Cup', sport: 'Field Hockey', gender: 'Girls' }, hockey), true);
});

test('the filter passes every game while it is off, and only the tournament’s games while it is on', () => {
  context.location = { search: soccer };
  const games = [{ tournament_name: 'Boys Soccer SCT', sport: 'Soccer', gender: 'Boys' }, { sport: 'Soccer', gender: 'Boys' }];
  const kept = value => games.filter(context.calendarTournamentTest({ tournament: { value } })).length;
  assert.equal(kept(''), 2);
  assert.equal(kept('Boys Soccer · Shore Conference Tournament'), 1);
  assert.equal(games.filter(context.calendarTournamentTest({})).length, 2, 'a calendar with no Tournament filter (school pages)');
});

test('the calendar shows the filter, follows it in the list under it, and says when nothing is posted', () => {
  assert.match(read('calendar.html'), /<label class="tournament-filter" hidden>Tournament<select name="tournament"><option value="">All games<\/option><\/select><\/label>/);
  const calendar = read('js/calendar.js');
  assert.match(calendar, /const inTournament = calendarTournamentTest\(fields\);\s*const matches = events\.filter\(game => inTournament\(game\) &&/);
  assert.match(calendar, /\.\.\.\(initialDate \? \{ initialDate \} : \{\}\)/, 'it opens on the tournament’s games');
  assert.match(calendar, /'No ' \+ requested\.sentence \+ ' games are posted yet\.'/);
  assert.match(read('js/conference.js'), /const inTournament = calendarTournamentTest\(filters\.elements\);\s*renderUpcoming\(games\.filter\(game => inTournament\(game\) &&/);
});
