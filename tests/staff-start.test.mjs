// Tests the AD Overview tab: what needs attention, and the Quick Chart's next cut-off dates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({ Intl });
vm.runInContext(read('js/schedule-progress.js') + '\n' + read('js/staff-start.js') + '\n' + read('data/quick-chart.js') +
  '\nthis.attention = staffStartAttention; this.cutoffs = staffStartCutoffs; this.office = staffOfficeAttention; this.readOffice = readOfficeStart; this.progress = scheduleProgress; this.school = schoolProgress; this.chart = shoreQuickChart;', sandbox);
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
  assert.deepEqual([two.count, two.action, two.games.map(item => item.id)], [2, '', ['a', 'c']]);
  // Each game has its own line, so one the other school must correct never hides the rest.
  assert.deepEqual(two.lines.map(line => [line.game.id, line.name, line.note]),
    [['a', 'Game a, Jan 5', 'Colts Neck lists a different time.'], ['c', 'Game c, Jan 5', 'Colts Neck lists a different time.']]);
  assert.equal(one.lines.length, 0);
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

test('the office’s list: access requests, Gold Pass applications and unsent schedules, or nothing', () => {
  assert.deepEqual(plain(sandbox.office({})), []);
  const names = ['Howell', 'Marlboro', 'Wall', 'Brick'].map(name => ({ name }));
  const found = plain(sandbox.office({ requests: names, applications: [{ applicant_name: 'Pat Doe', school_name: 'Wall' }],
    drafts: [{ document: { setup: { year: 2027, gender: 'Girls', level: 'Varsity', sport: 'Tennis' } } }] }));
  assert.deepEqual(found.map(item => [item.kind, item.count, item.text]), [['requests', 4, 'Howell, Marlboro and 2 more.'],
    ['goldPass', 1, 'Pat Doe (Wall).'], ['drafts', 1, 'Girls Varsity Tennis.']]);
});

test('the office’s Overview names what it could not read, and asks for access requests only with Staff access', async () => {
  const calls = [];
  const client = { rpc: async name => { calls.push(name); return name === 'read_gold_pass_applications' ? { error: {} }
    : { data: { schools: [{ name: 'Wall', request: { requested_by: 'ad@example.org' } }, { name: 'Howell' }] } }; } };
  const store = { list: async () => { throw new Error('offline'); }, progress: async () => null };
  const state = plain(await sandbox.readOffice(client, store, true));
  assert.deepEqual(state.missing, ['Gold Pass applications', 'saved schedules']);
  assert.deepEqual(state.requests.map(school => school.name), ['Wall']);
  calls.length = 0;
  await sandbox.readOffice(client, store, false);
  assert.deepEqual(calls, ['read_gold_pass_applications']);
});

test('progress waits only on schools that post here', () => {
  const row = (name, posted, extra) => ({ school_name: name, games: 12, posted, waits: true, to_email: 0, ...extra });
  const off = row('Manasquan', 0, { waits: false, to_email: 1 });
  const some = plain(sandbox.progress([row('Marlboro', 12), row('Howell', 3), row('Wall', 0), off]));
  assert.equal(some.text, '1 of 3 schools have posted every game.');
  assert.deepEqual([some.waiting.map(item => item.school_name), some.toEmail], [['Howell', 'Wall'], 1]);
  assert.equal(sandbox.progress([row('Marlboro', 12), row('Howell', 12), off]).text, 'Both schools have posted every game.');
  assert.equal(sandbox.progress([off]).text, 'No school in this schedule posts its own games here.');
  assert.equal(sandbox.progress([]).text, '');
  assert.deepEqual([row('A', 12), row('B', 3), row('C', 0), off].map(item => sandbox.school(item)),
    ['Posted all 12', '3 of 12 posted', 'Not started', 'Shows from the conference schedule']);
});
