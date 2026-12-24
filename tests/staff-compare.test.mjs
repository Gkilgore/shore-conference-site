// Checks how the other school's posted entry is found and compared for a game that doesn't match (js/staff-compare.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const context = vm.createContext({ Intl, Date });
for (const file of ['public-calendar.js', 'staff-compare.js']) {
  vm.runInContext(readFileSync(new URL('../js/' + file, import.meta.url), 'utf8'), context);
}
const plain = value => JSON.parse(JSON.stringify(value));
const game = { id: 'g1', game_date: '2027-01-12', start_time: '16:00:00', location: 'Main Gym', home_away: 'Home', game_type: 'Game',
  status: 'Scheduled', opponent_school_id: 'colts-neck', teams: { sport: 'Basketball', gender: 'Girls', level: 'Varsity' } };
const event = extra => ({ school: 'colts-neck', schools: ['colts-neck', 'marlboro'], start: '2027-01-12T17:00:00', location: 'Main Gym',
  home_away: 'Away', game_type: 'Game', status: 'Scheduled', sport: 'Girls Basketball', gender: 'Girls', level: 'Varsity', ...extra });
const find = (events, own = []) => context.findOtherEntry(events, game, 'marlboro', own);

test('only the other school’s entry for the same team against this school is used', () => {
  assert.equal(find([event({ level: 'JV' }), event({ gender: 'Boys' }), event({ schools: ['colts-neck', 'wall'] }),
    event({ school: 'marlboro' }), event({ moved_to: { text: 'later' } })]), null);
  assert.equal(find([event()]).start_time, '17:00');
});

test('the same date wins, then the nearest date this team has no game of its own on', () => {
  const near = event({ start: '2027-01-14T16:00:00' }), far = event({ start: '2027-01-20T16:00:00' });
  assert.equal(find([near, event()]).game_date, '2027-01-12');
  assert.equal(find([far, near]).game_date, '2027-01-14');
  assert.equal(find([far, near], ['2027-01-14']).game_date, '2027-01-20');
  assert.equal(find([event({ start: '2027-03-01T16:00:00' })]), null);
});

test('home and away agree when they are opposite, and only real differences are marked', () => {
  const names = { own: 'Marlboro', other: 'Colts Neck' };
  const differs = entry => plain(context.compareGameEntries(game, find([event(entry)]), names)).filter(row => row.differs).map(row => row.label);
  assert.deepEqual(differs({}), ['Time']);
  assert.deepEqual(differs({ start: '2027-01-12T16:00:00' }), []);
  assert.deepEqual(differs({ start: '2027-01-12', home_away: 'Home', location: 'Colts Neck Gym' }), ['Time', 'Location', 'Home team']);
  assert.deepEqual(differs({ start: '2027-01-12T16:00:00', status: 'Postponed' }), ['Status']);
});

test('Use theirs keeps their details and takes the opposite side', () => {
  assert.deepEqual(plain(context.otherEntryValues(find([event({ start: '2027-01-12', home_away: 'Home', location: 'Colts Neck Gym' })]))),
    { game_date: '2027-01-12', start_time: null, location: 'Colts Neck Gym', game_type: 'Game', home_away: 'Away' });
});
