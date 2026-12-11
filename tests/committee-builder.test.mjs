import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const loadModel = () => {
  const source = readFileSync(new URL('../js/committee-builder.js', import.meta.url), 'utf8');
  return runInNewContext(`${source}\ncommitteeBuilder`);
};

const date = '2027-09-08';
const home = 'colts-neck';
const away = 'marlboro';
const other = 'shore-regional';

test('releasing a matchup places one assignment on each participating school’s calendar', () => {
  const model = loadModel();
  const schedule = model.create();
  model.add(schedule, { date, home, away });
  assert.equal(model.calendar(schedule, home).length, 0);
  assert.equal(model.release(schedule), 1);
  const [homeGame] = model.calendar(schedule, home);
  const [awayGame] = model.calendar(schedule, away);
  assert.equal(homeGame.date, date);
  assert.equal(homeGame.id, awayGame.id);
  assert.equal(homeGame.opponent, away);
  assert.equal(homeGame.site, 'Home');
  assert.equal(awayGame.opponent, home);
  assert.equal(awayGame.site, 'Away');
  assert.equal(awayGame.time, '');
  assert.equal(awayGame.location, '');
  assert.equal(model.calendar(schedule, other).length, 0);
});

test('each AD fills in their own game details and another release preserves the details', () => {
  const model = loadModel();
  const schedule = model.create();
  const game = model.add(schedule, { date, home, away });
  assert.throws(() => model.setDetails(schedule, game.id, home, { time: '15:45', location: 'School courts' }));
  model.release(schedule);
  assert.throws(() => model.setDetails(schedule, game.id, other, { time: '15:45', location: 'School courts' }));
  assert.throws(() => model.setDetails(schedule, game.id, home, { time: '15:45', location: '   ' }));
  model.setDetails(schedule, game.id, home, { time: '15:45', location: ' School courts ' });
  model.add(schedule, { date: '2027-09-10', home: away, away: other });
  assert.equal(model.release(schedule), 1);
  assert.equal(model.release(schedule), 0);
  assert.equal(model.calendar(schedule, home)[0].location, 'School courts');
  assert.equal(model.calendar(schedule, away)[0].time, '');
  assert.equal(model.calendar(schedule, away).length, 2);
});

test('the committee can correct a draft without losing it on a failed change', () => {
  const model = loadModel();
  const schedule = model.create();
  const first = model.add(schedule, { date, home, away });
  const second = model.add(schedule, { date: '2027-09-10', home, away: other });
  assert.throws(() => model.add(schedule, { date, home: away, away: home }), /already/);
  assert.throws(() => model.update(schedule, second.id, { date: '2027-09-31', home, away: other }), /date/i);
  assert.equal(second.date, '2027-09-10');
  model.update(schedule, second.id, { date: '2027-09-09', home, away: other });
  assert.equal(second.date, '2027-09-09');
  model.remove(schedule, first.id);
  model.release(schedule);
  assert.throws(() => model.remove(schedule, second.id), /released/);
  assert.equal(model.calendar(schedule, away).length, 0);
});
