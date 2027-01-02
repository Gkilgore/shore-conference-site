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

test('calendar dates turn over at midnight in New Jersey in winter and summer', () => {
  const day = iso => vm.runInContext(`conferenceDay.format(new Date('${iso}'))`, context);
  assert.equal(day('2027-01-02T04:59:00Z'), '2027-01-01');
  assert.equal(day('2027-01-02T05:00:00Z'), '2027-01-02');
  assert.equal(day('2027-07-02T03:59:00Z'), '2027-07-01');
  assert.equal(day('2027-07-02T04:00:00Z'), '2027-07-02');
});

test('a shared venue name uses a participating school address or a unique fallback', () => {
  const map = new Map([['shore-regional|main gym','First Street'],['marlboro|main gym','Second Street']]);
  assert.equal(context.findVenueAddress(map, 'Main Gym', ['marlboro']), 'Second Street');
  assert.equal(context.findVenueAddress(map, 'Main Gym', ['colts-neck']), '');
  map.delete('marlboro|main gym');
  assert.equal(context.findVenueAddress(map, 'Main Gym', ['colts-neck']), 'First Street');
});

test('the address names the team, then the tournament by its name and short name', () => {
  assert.deepEqual(request(soccer), { names: ['Shore Conference Tournament', 'SCT'], gender: 'Boys', sport: 'Soccer',
    label: 'Boys Soccer · Shore Conference Tournament', sentence: 'Boys Soccer Shore Conference Tournament' });
  assert.equal(context.calendarTournamentRequest('?team=Boys+Soccer'), null, 'no tournament, no filter');
  assert.deepEqual(request('?team=Field+Hockey&tournament=Coaches+Cup').names, ['Coaches Cup']);
  assert.equal(request('?team=Field+Hockey&tournament=Coaches+Cup').gender, '', 'a sport with no gender in its name');
  assert.deepEqual(request('?tournament=SCT&tournament=SCT').names, ['SCT'], 'a repeated name counts once');
});

test('only plain team and tournament names from the address show on the calendar', () => {
  assert.equal(context.calendarTournamentRequest('?team=Boys+Soccer&tournament=Free+tickets+at+example.com'), null, 'no web address');
  assert.equal(context.calendarTournamentRequest('?team=Boys+Soccer&tournament=https%3A%2F%2Fexample.org'), null);
  assert.equal(context.calendarTournamentRequest('?team=Boys+Soccer&tournament=' + 'A'.repeat(61)), null, '60 characters at most');
  assert.equal(context.calendarTournamentRequest('?team=%3Cb%3EBoys%3C%2Fb%3E&tournament=SCT'), null, 'a team that is not plain words');
  assert.deepEqual(request('?team=Boys+Soccer&tournament=%3Cscript%3E&tournament=SCT').names, ['SCT'], 'only the plain names are kept');
  assert.deepEqual(request("?team=Girls+Lacrosse&tournament=St.+Rose+%26+C.B.A.+Cup").names, ['St. Rose & C.B.A. Cup']);
});

test('the calendar opens on the tournament’s next game, or its last one once it is over', () => {
  const asked = context.calendarTournamentRequest(soccer);
  const game = (start, tournament_name = 'Boys Soccer SCT') => ({ start, tournament_name, sport: 'Soccer', gender: 'Boys' });
  const games = [game('2026-11-07T13:00:00'), game('2026-11-03T15:00:00'), game('2026-11-10T19:00:00'), game('2026-11-20T12:00:00', 'Boys Soccer Coaches Cup')];
  assert.equal(context.calendarTournamentStart(games, asked, '2026-11-05'), '2026-11-07');
  assert.equal(context.calendarTournamentStart(games, asked, '2026-11-07'), '2026-11-07', 'a game today');
  assert.equal(context.calendarTournamentStart(games, asked, '2026-11-01'), '2026-11-03', 'before it starts');
  assert.equal(context.calendarTournamentStart(games, asked, '2026-12-01'), '2026-11-10', 'once it is over, its last game');
  assert.equal(context.calendarTournamentStart([], asked, '2026-12-01'), undefined, 'no games: the calendar opens on today');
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
  assert.match(calendar, /const inTournament = calendarTournamentTest\(fields\);\s*return events\.filter\(game => inTournament\(game\) &&/);
  assert.match(calendar, /\.\.\.\(initialDate \? \{ initialDate \} : \{\}\)/, 'it opens on the tournament’s games');
  assert.match(calendar, /if \(requested\) showTournamentHero\(events, requested\);/, 'the hero says when nothing is posted');
  assert.match(read('js/conference.js'), /const inTournament = calendarTournamentTest\(filters\.elements\);\s*showTodaysGames\(games\.filter\(game => inTournament\(game\) &&/);
});

test('a sport page address in from gives the hero a Back button; nothing else does', () => {
  assert.equal(context.calendarBackAddress(soccer + '&from=sport.html%3Fsport%3Dboys-soccer%23sct'), null, 'no # in the address');
  assert.equal(context.calendarBackAddress(soccer + '&from=sport.html%3Fsport%3Dboys-soccer'), 'sport.html?sport=boys-soccer');
  assert.equal(context.calendarBackAddress(soccer + '&from=sport.html%3Fsport%3Dboys-soccer%26tournament%3Dsct'), 'sport.html?sport=boys-soccer&tournament=sct');
  assert.equal(context.calendarBackAddress(soccer), null, 'no from, no button');
  assert.equal(context.calendarBackAddress(soccer + '&from=https%3A%2F%2Fexample.com%2Fsport.html%3Fx'), null, 'never off the site');
  assert.equal(context.calendarBackAddress(soccer + '&from=javascript%3Aalert(1)'), null);
});

test('the tournament hero says whether games are posted, and when the next or last one is', () => {
  const asked = context.calendarTournamentRequest(soccer);
  const game = start => ({ start, tournament_name: 'Boys Soccer SCT', sport: 'Soccer', gender: 'Boys' });
  const games = [game('2026-11-07T13:00:00'), game('2026-11-10T19:00:00')];
  assert.equal(context.calendarTournamentStatus([], asked, '2026-11-01'), 'No games are posted yet.');
  assert.equal(context.calendarTournamentStatus(games, asked, '2026-11-08'), 'Next game: Tue, Nov 10.');
  assert.equal(context.calendarTournamentStatus(games, asked, '2026-12-01'), 'Last game: Tue, Nov 10.');
});
