// Saving a game: the same team (sport, boys/girls, level) already playing that day raises a warning, not a block.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../js/staff-same-day.js', import.meta.url), 'utf8') + ';this.find = findSameDayGames; this.venue = findVenueConflicts;', context);
const find = (games, input) => JSON.parse(JSON.stringify(context.find(games, input))).map(game => game.id);

const soccer = { sport: 'Soccer', gender: 'Boys', level: 'Varsity' };
const game = (id, extra = {}) => ({ id, game_date: '2026-09-15', start_time: '16:00:00', status: 'Scheduled', teams: soccer, ...extra });
const input = (extra = {}) => ({ id: null, game_date: '2026-09-15', start_time: '16:00', status: 'Scheduled', ...soccer, ...extra });

test('a second game for the same team on the same day is found, at any time', () => {
  const games = [game(1), game(2, { start_time: '19:00:00' }), game(3, { game_date: '2026-09-16' })];
  assert.deepEqual(find(games, input()), [1, 2]);
});

test('another level, gender or sport that day is fine', () => {
  const games = [game(1, { teams: { ...soccer, level: 'JV' } }), game(2, { teams: { ...soccer, gender: 'Girls' } }),
    game(3, { teams: { ...soccer, sport: 'Basketball' } })];
  assert.deepEqual(find(games, input()), []);
});

test('canceled and postponed games do not count, and neither does the game being edited', () => {
  const games = [game(1, { status: 'Canceled' }), game(2, { status: 'Postponed' }), game(3)];
  assert.deepEqual(find(games, input()), [3]);
  assert.deepEqual(find(games, input({ id: 3 })), [], 'editing game 3 does not warn about itself');
  assert.deepEqual(find(games, input({ status: 'Canceled' })), [], 'saving a canceled game does not warn');
});

test('names compare without regard to case or stray spaces; no date means nothing to check', () => {
  assert.deepEqual(find([game(1, { teams: { sport: 'soccer ', gender: 'boys', level: 'VARSITY' } })], input()), [1]);
  assert.deepEqual(find([game(1)], input({ game_date: null })), []);
  assert.deepEqual(find(null, input()), []);
});

test('the dashboard loads the check and asks before saving', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  assert.ok(admin.indexOf('js/staff-same-day.js') < admin.indexOf('js/staff-schedule.js'));
  assert.match(admin, /<dialog id="same-day-dialog"/);
  assert.match(admin, />Save anyway</);
  const schedule = readFileSync(new URL('../js/staff-schedule.js', import.meta.url), 'utf8');
  assert.match(schedule, /if \(!\(await confirmSameDay\(input\)\)\)/);
});

// The same home venue booked within an hour, for any team.
const venueIds = (games, input) => JSON.parse(JSON.stringify(context.venue(games, input))).map(game => game.id);
const turf = 'Feeney Turf Field';
const home = (id, start_time, extra = {}) => game(id, { home_away: 'Home', location: turf, start_time, teams: { sport: 'Field Hockey', gender: 'Girls', level: 'Varsity' }, ...extra });
const booking = (extra = {}) => input({ home_away: 'Home', location: turf, start_time: '16:00', ...extra });

test('another team at the same home venue within an hour is a double booking, at any level', () => {
  const games = [home(1, '15:30:00'), home(2, '17:00:00', { teams: { sport: 'Soccer', gender: 'Boys', level: 'JV' } }), home(3, '17:01:00'), home(4, '14:59:00')];
  assert.deepEqual(venueIds(games, booking()), [1, 2], 'within 60 minutes either side, inclusive; 61 minutes apart is fine');
});

test('back-to-back games more than an hour apart, other venues and away games are fine', () => {
  const games = [home(1, '14:00:00'), home(2, '16:00:00', { location: 'Main Gym' }), home(3, '16:00:00', { home_away: 'Away' })];
  assert.deepEqual(venueIds(games, booking()), []);
  assert.deepEqual(venueIds([home(1, '16:00:00')], booking({ home_away: 'Away' })), [], 'an away game is at another school’s venue');
});

test('the venue name compares without case or extra spaces; TBD times, canceled games and the game itself are skipped', () => {
  assert.deepEqual(venueIds([home(1, '16:30:00', { location: '  feeney   turf field ' })], booking()), [1]);
  assert.deepEqual(venueIds([home(1, null)], booking()), [], 'a TBD time cannot be compared');
  assert.deepEqual(venueIds([home(1, '16:00:00')], booking({ start_time: null })), []);
  assert.deepEqual(venueIds([home(1, '16:00:00', { status: 'Canceled' }), home(2, '16:00:00', { status: 'Postponed' })], booking()), []);
  assert.deepEqual(venueIds([home(1, '16:00:00')], booking({ id: 1 })), []);
  assert.deepEqual(venueIds([home(1, '16:00:00')], booking({ status: 'Canceled' })), []);
});

test('one box carries both warnings, each shown only when it applies', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  for (const id of ['same-day-team', 'same-day-venue', 'same-day-venue-list']) assert.match(admin, new RegExp('id="' + id + '"'));
  const schedule = readFileSync(new URL('../js/staff-schedule.js', import.meta.url), 'utf8');
  assert.match(schedule, /findVenueConflicts\(allGames, input\)/);
});
