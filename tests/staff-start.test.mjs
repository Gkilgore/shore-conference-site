// Tests the AD Overview tab: what needs attention, and the Quick Chart's next cut-off dates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({ Intl });
vm.runInContext(read('js/staff-start.js') + '\n' + read('data/quick-chart.js') +
  '\nthis.attention = staffStartAttention; this.cutoffs = staffStartCutoffs; this.chart = shoreQuickChart;', sandbox);
const plain = value => JSON.parse(JSON.stringify(value));

const today = '2026-12-24';
const teams = { gender: 'Boys', level: 'Varsity', sport: 'Basketball', season: 'Winter' };
const game = (id, extra) => ({ id, game_date: '2027-01-05', status: 'Scheduled', home_away: 'Away', teams, ...extra });
const title = item => 'Game ' + item.id;
const items = input => plain(sandbox.attention({ today, title, ...input }));

test('buses: scheduled away games in the next two weeks with no departure time', () => {
  const [bus, ...rest] = items({ games: [
    game('past', { game_date: '2026-12-23' }), game('today', { game_date: today }), game('last', { game_date: '2027-01-06' }),
    game('later', { game_date: '2027-01-07' }), game('home', { home_away: 'Home' }), game('off', { status: 'Canceled' }),
    game('has', { transportation: { bus_departure: '14:30:00' } }),
  ] });
  assert.equal(rest.length, 0);
  assert.deepEqual([bus.kind, bus.count, bus.games.map(item => item.id)], ['buses', 2, ['today', 'last']]);
  assert.match(bus.text, /^In the next 2 weeks\. The first is Game today, Thu, Dec 24\.$/);
});

test('a game the other school lists differently is an alert; one it has not entered is not', () => {
  const home = { home_away: 'Home' };
  const differs = item => ['a', 'c', 'past', 'off'].includes(item.id) ? 'Colts Neck lists a different time.' : '';
  const [one, ...rest] = items({ games: [game('past', { ...home, game_date: '2026-12-23' }), game('a', home), game('b', home),
    game('off', { ...home, status: 'Canceled' })], differs });
  assert.deepEqual(rest, []);
  assert.deepEqual([one.kind, one.count, one.action, one.title], ['different', 1, 'Check game', 'Game the other school lists differently']);
  assert.equal(one.text, 'Game a, Jan 5. Colts Neck lists a different time. Correct yours if it’s wrong.');
  const [two] = items({ games: [game('a', home), game('c', home)], differs });
  assert.deepEqual([two.count, two.action, two.games.map(item => item.id)], [2, 'Check first game', ['a', 'c']]);
  assert.doesNotMatch(read('js/staff-start.js'), /Not matched|Use theirs/);
});

test('conference assignments come first, named by team once each, then games not posted', () => {
  const row = gender => ({ team_gender: gender, document: { gender: 'Girls', level: 'Varsity', sport: 'Girls Swimming' } });
  const found = items({ assignments: [row(null), row(null)], unposted: 1 });
  assert.deepEqual(found.map(item => [item.kind, item.count]), [['assignments', 2], ['unposted', 1]]);
  assert.match(found[0].text, /^Girls Varsity Swimming\. /);
});

test('cut-off dates come from the Quick Chart, soonest first', () => {
  const rows = plain(sandbox.cutoffs(sandbox.chart, today));
  assert.deepEqual(rows.map(row => [row.day, row.sport, row.next, row.tentative]), [
    ['2027-01-19', 'Wrestling', 'Championship Jan 22–23', false],
    ['2027-01-26', 'Winter Track', 'Championship Jan 28', false],
    ['2027-01-29', 'Ice Hockey', 'Starts Feb 4', true],
    ['2027-02-06', 'Boys and Girls Basketball', 'Starts Feb 9', false],
  ]);
  assert.deepEqual(plain(sandbox.cutoffs(null, today)), []);
});
