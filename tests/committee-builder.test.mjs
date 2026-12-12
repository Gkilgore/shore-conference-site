import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const loadModel = () => {
  const source = readFileSync(new URL('../data/team-sports.js', import.meta.url), 'utf8') + '\n' +
    readFileSync(new URL('../js/builder-generator.js', import.meta.url), 'utf8') + '\n' +
    readFileSync(new URL('../js/committee-builder.js', import.meta.url), 'utf8');
  return runInNewContext(`${source}\ncommitteeBuilder`);
};

const date = '2027-09-08';
const home = 'colts-neck';
const away = 'marlboro';
const other = 'shore-regional';

const directoryModel = () => runInNewContext(
  readFileSync(new URL('../data/school-directory.js', import.meta.url), 'utf8') + '\n' +
  readFileSync(new URL('../data/team-sports.js', import.meta.url), 'utf8') + '\n' +
  readFileSync(new URL('../js/builder-generator.js', import.meta.url), 'utf8') + '\n' +
  readFileSync(new URL('../js/committee-builder.js', import.meta.url), 'utf8') + '\ncommitteeBuilder');

function prepared(model) {
  const schedule = model.create();
  model.configure(schedule, { ...schedule.setup, division: 'A North', roster: [home, away, other],
    dates: ['2027-09-08', '2027-09-09', '2027-09-10'] });
  return schedule;
}

test('generation covers every pair for odd and even divisions, balances hosts and never overlaps a school', () => {
  const model = directoryModel();
  for (let count = 2; count <= 48; count++) for (const meetings of [1, 2]) {
    const schedule = prepared(model);
    model.configure(schedule, { ...schedule.setup, meetings, roster: Object.keys(model.schools).slice(0, count),
      dates: Array.from({ length: 96 }, (_, index) => new Date(Date.UTC(2027, 7, 1 + index)).toISOString().slice(0, 10)) });
    assert.equal(model.generate(schedule), count * (count - 1) / 2 * meetings);
    assert.equal(model.review(schedule).issues.length, 0, `${count} schools, ${meetings} meetings`);
    for (const school of schedule.setup.roster) {
      const games = schedule.games.filter(game => [game.home, game.away].includes(school));
      assert.equal(new Set(games.map(game => game.date)).size, games.length);
    }
  }
});

test('failed generation and invalid setup preserve existing games', () => {
  const model = loadModel();
  const schedule = prepared(model);
  model.add(schedule, { date, home, away });
  model.configure(schedule, { ...schedule.setup, dates: [date] });
  const before = JSON.stringify(schedule);
  assert.throws(() => model.generate(schedule), /at least 3/);
  assert.equal(JSON.stringify(schedule), before);
  for (const change of [{ roster: [home, home] }, { dates: ['2027-02-30'] }, { dates: [date, date] }, { dates: ['2028-01-01'] }, { meetings: 181 }, { year: 2027.5 }]) {
    assert.throws(() => model.configure(schedule, { ...schedule.setup, ...change }));
    assert.equal(JSON.stringify(schedule), before);
  }
});

test('winter dates span the selected school year', () => {
  const model = loadModel();
  const schedule = prepared(model);
  model.configure(schedule, { ...schedule.setup, season: 'Winter', dates: ['2027-12-09', '2028-01-04', '2028-02-01'] });
  assert.throws(() => model.configure(schedule, { ...schedule.setup, dates: ['2027-02-01'] }), /schedule year/);
});

test('review exposes missing pairings, same-day games, unselected dates and repeated hosts', () => {
  const model = loadModel();
  const schedule = prepared(model);
  model.add(schedule, { date, home, away });
  model.add(schedule, { date, home, away: other });
  model.configure(schedule, { ...schedule.setup, dates: ['2027-09-09'] });
  const issues = model.review(schedule).issues.join('\n');
  assert.match(issues, /more than one game/);
  assert.match(issues, /0 of 1/);
  assert.match(issues, /outside the selected/);
  assert.match(issues, /2 home and 0 away/);
  const pair = prepared(model);
  model.configure(pair, { ...pair.setup, roster: [home, away], meetings: 2 });
  model.add(pair, { date, home, away });
  model.add(pair, { date: '2027-09-09', home, away });
  assert.match(model.review(pair).issues.join('\n'), /same host/);
});

test('backups keep master identities, reopen old preview games as unsent and reject damaged records', () => {
  const model = loadModel();
  const schedule = prepared(model);
  const removed = model.add(schedule, { date: '2027-09-07', home, away });
  model.remove(schedule, removed.id);
  const game = model.add(schedule, { date, home, away });
  assert.deepEqual(JSON.parse(JSON.stringify(model.restore(JSON.parse(JSON.stringify(schedule))))), JSON.parse(JSON.stringify(schedule)));
  const legacy = JSON.parse(JSON.stringify(schedule));
  legacy.games[0].released = true; legacy.games[0].details = { marlboro: { time: '15:30', location: 'Courts' } };
  assert.deepEqual(JSON.parse(JSON.stringify(model.restore(legacy))), JSON.parse(JSON.stringify(schedule)));
  for (const change of [input => { input.games[0].date = '2027-02-30'; }, input => { input.games.push(input.games[0]); },
    input => { input.nextId = game.id; }]) {
    const input = JSON.parse(JSON.stringify(schedule)); change(input);
    assert.throws(() => model.restore(input));
  }
});

test('only a complete and balanced master is ready for handoff; validation never creates calendar entries', () => {
  const model = loadModel(), empty = model.create();
  assert.equal(empty.games.length, 0); assert.equal(empty.setup.roster.length, 0); assert.equal(empty.setup.dates.length, 0);
  assert.equal(empty.setup.division, '');
  assert.throws(() => model.ready(empty));
  assert.deepEqual(JSON.parse(JSON.stringify(model.restore(empty))), JSON.parse(JSON.stringify(empty)));
  const schedule = prepared(model);
  model.add(schedule, { date, home, away });
  assert.throws(() => model.ready(schedule), /review items/);
  model.generate(schedule);
  const before = JSON.stringify(schedule);
  assert.equal(model.ready(schedule).issues.length, 0);
  assert.equal(JSON.stringify(schedule), before);
  assert.equal(model.release, undefined); assert.equal(model.calendar, undefined);
});

test('the committee can correct a draft without losing it on a failed change', () => {
  const model = loadModel();
  const schedule = prepared(model);
  const first = model.add(schedule, { date, home, away });
  const second = model.add(schedule, { date: '2027-09-10', home, away: other });
  assert.throws(() => model.add(schedule, { date, home: away, away: home }), /already/);
  assert.throws(() => model.update(schedule, second.id, { date: '2027-09-31', home, away: other }), /date/i);
  assert.equal(second.date, '2027-09-10');
  model.update(schedule, second.id, { date: '2027-09-09', home, away: other });
  assert.equal(second.date, '2027-09-09');
  model.remove(schedule, first.id);
  model.remove(schedule, second.id);
  assert.equal(schedule.games.length, 0);
});

test('builder standardizes legacy sport names and rejects unknown names', () => {
  const model = loadModel(), schedule = prepared(model);
  model.configure(schedule, { ...schedule.setup, sport: '  Girls   tennis ' });
  assert.equal(schedule.setup.sport, 'Tennis');
  assert.throws(() => model.configure(schedule, { ...schedule.setup, sport: 'Tenis' }), /conference list/);
  assert.equal(schedule.setup.sport, 'Tennis');
});

// Multiple legs, protections and blackout dates survive saves and regeneration.
test('blackouts and protected games take precedence, without replacing a failed draft', () => {
  const model = directoryModel(), schedule = prepared(model);
  const dates = Array.from({ length: 12 }, (_, i) => '2027-09-' + String(i + 1).padStart(2, '0'));
  const roster = [...schedule.setup.roster, 'holmdel'];
  model.configure(schedule, { ...schedule.setup, dates, roster, meetings: 3,
    blackouts: [{ date: dates[2], note: 'Courts closed' }], maxStreak: 2 });
  assert.throws(() => model.add(schedule, { date: dates[2], home, away }), /blackout/i);
  const pinned = model.add(schedule, { date: dates[9], home, away, pinned: true });
  const locked = model.add(schedule, { date: dates[9], home: other, away: 'holmdel' });
  assert.equal(model.generate(schedule), 18);
  assert.equal(model.review(schedule).issues.length, 0);
  assert.ok(schedule.games.some(game => game.id === pinned.id && game.pinned && game.home === home && game.date === dates[9]));
  assert.ok(schedule.games.some(game => game.id === locked.id && game.locked && game.home === other && game.date === dates[9]));
  assert.ok(!schedule.games.some(game => game.date === dates[2]));
  const before = JSON.stringify(schedule);
  assert.deepEqual(JSON.parse(JSON.stringify(model.restore(schedule))), JSON.parse(before));
  model.configure(schedule, { ...schedule.setup, blackouts: [{ date: dates[9], note: 'Closure' }] });
  assert.match(model.review(schedule).issues.join(' '), /blackout/i);
  assert.throws(() => model.generate(schedule), /blackout/i);
  assert.equal(JSON.stringify(schedule.games), JSON.stringify(JSON.parse(before).games));
  assert.equal(schedule.nextId, JSON.parse(before).nextId);
});

test('new work defaults to three; old games are protected until explicitly unlocked', () => {
  const model = loadModel(), schedule = prepared(model);
  assert.equal(schedule.setup.maxStreak, 3);
  model.generate(schedule);
  const game = schedule.games[0];
  assert.equal(game.locked, false);
  model.update(schedule, game.id, game);
  assert.equal(game.locked, true);
  const backup = JSON.parse(JSON.stringify(schedule));
  delete backup.setup.maxStreak; delete backup.games[0].locked; delete backup.games[0].pinned;
  const old = model.restore(backup);
  assert.equal(old.games[0].locked, true);
  assert.equal(old.setup.maxStreak, 0);
  model.setProtection(old, game.id, { pinned: false, locked: false });
  assert.equal(old.games[0].locked, false);
});

test('prior host rotates and a pin wins over host history', () => {
  const model = loadModel(), schedule = prepared(model);
  model.configure(schedule, { ...schedule.setup, roster: [home, away], meetings: 3 });
  const history = new Map([[[away,home].sort().join('|'), home]]);
  model.generate(schedule, history);
  assert.deepEqual(Array.from(schedule.games, g => g.home), [away, home, away]);
  model.update(schedule, schedule.games[0].id, { date, home, away, pinned: true });
  model.generate(schedule, history);
  assert.equal(schedule.games[0].home, home);
});

test('alternation is a preference; an explicit streak maximum blocks handoff', () => {
  const model = loadModel(), schedule = prepared(model);
  const dates = Array.from({length: 6}, (_, index) => '2027-09-0' + (index + 1));
  model.configure(schedule, { ...schedule.setup, dates, roster: [home, away], meetings: 6, maxStreak: 0 });
  for (const [index, d] of dates.entries()) model.add(schedule, { date: d, home: index < 3 ? home : away, away: index < 3 ? away : home });
  assert.equal(model.ready(schedule).issues.length, 0);
  assert.ok(model.review(schedule).preferences.length);
  model.configure(schedule, { ...schedule.setup, maxStreak: 2 });
  assert.match(model.review(schedule).issues.join(' '), /3 (consecutive|straight)/i);
  assert.throws(() => model.ready(schedule));
});

test('three or more meetings split each pair\'s hosts as evenly as possible', () => {
  const model = directoryModel();
  const dates = Array.from({ length: 60 }, (_, index) => new Date(Date.UTC(2027, 7, 1 + index)).toISOString().slice(0, 10));
  for (let count = 2; count <= 10; count++) for (const meetings of [3, 4]) {
    const schedule = prepared(model);
    model.configure(schedule, { ...schedule.setup, meetings, roster: Object.keys(model.schools).slice(0, count), dates });
    model.generate(schedule);
    assert.equal(model.review(schedule).issues.length, 0, `${count} schools, ${meetings} meetings`);
  }
  const schedule = prepared(model);
  model.configure(schedule, { ...schedule.setup, roster: [home, away, other, 'holmdel'], meetings: 3 });
  for (const day of schedule.setup.dates) model.add(schedule, { date: day, home, away, pinned: true });
  assert.match(model.review(schedule).issues.join(' '), /hosts 3 of 3/);
  assert.throws(() => model.generate(schedule), /more than 2 of the 3 meetings/);
});

test('a boys and girls schedule is a valid setup', () => {
  const model = loadModel(), schedule = prepared(model);
  model.configure(schedule, { ...schedule.setup, sport: 'Swimming', gender: 'Boys and Girls', season: 'Winter',
    dates: ['2027-12-08', '2027-12-09', '2027-12-10'] });
  assert.equal(schedule.setup.gender, 'Boys and Girls');
  assert.equal(schedule.setup.sport, 'Swimming');
  assert.equal(model.generate(schedule), 3);
});
