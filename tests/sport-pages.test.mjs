// Tests the sport pages: the live stage by date, school names under old names, and title counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({});
for (const file of ['data/school-directory.js', 'data/sport-pages.js', 'js/sport-page.js']) vm.runInContext(read(file), sandbox);
const run = code => vm.runInContext(code, sandbox);

test('the live stage stays on after until next season is entered, then follows the dates', () => {
  const season = { season: '2027', start: '2027-02-06', end: '2027-02-21' };
  sandbox.season = season;
  assert.equal(run("sportLiveStage(null, '2027-02-10')"), 'after');
  assert.equal(run("sportLiveStage({ ...season, sample: true }, '2027-02-10')"), 'after');
  assert.equal(run("sportLiveStage(season, '2026-12-01')"), 'before');
  assert.equal(run("sportLiveStage(season, '2027-02-06')"), 'during');
  assert.equal(run("sportLiveStage(season, '2027-02-21')"), 'during');
  assert.equal(run("sportLiveStage(season, '2027-02-22')"), 'after');
  assert.equal(run("sportLiveStage({ ...season, result: { champion: 'manasquan' } }, '2027-02-10')"), 'after');
});

test('dates read as calendar days', () => {
  assert.equal(run("sportDateRange('2027-02-06', '2027-02-21')"), 'February 6 to February 21, 2027');
  assert.equal(run("sportDateRange('2026-12-30', '2027-01-02')"), 'December 30, 2026 to January 2, 2027');
});

test('schools keep their printed names and group for title counts', () => {
  assert.equal(run("sportSchoolName({ school: 'red-bank-regional', name: 'Red Bank' })"), 'Red Bank');
  assert.equal(run("sportTeam({ school: 'red-bank-regional', name: 'Red Bank' }).key"), 'red-bank-regional');
  assert.equal(run("sportTeam('Hoffman').slug"), null);
  assert.equal(run("sportTeam({ key: 'Mater Dei Prep', name: 'Mater Dei' }).key"), 'Mater Dei Prep');
  const counts = JSON.parse(run("JSON.stringify(sportTitleCounts(shoreSportPages['boys-basketball'].tournaments[0].history))"));
  assert.deepEqual(counts.slice(0, 2), [['neptune', 22, 37], ['christian-brothers-academy', 17, 27]]);
  const materDei = counts.find(([key]) => key === 'Mater Dei Prep');
  assert.deepEqual(materDei, ['Mater Dei Prep', 2, 4]);
});

test('every directory school named in a result exists, and no sample season shows live', () => {
  const pages = JSON.parse(run('JSON.stringify(shoreSportPages)'));
  const schools = JSON.parse(run('JSON.stringify(Object.keys(shoreSchools))'));
  for (const sport of Object.values(pages)) for (const tournament of sport.tournaments) {
    for (const row of tournament.history) for (const value of [row.champion, row.runnerUp]) {
      if (value && typeof value === 'object' && value.school) assert.ok(schools.includes(value.school), value.school);
    }
    if (tournament.current?.sample) {
      assert.equal(run(`sportLiveStage(${JSON.stringify(tournament.current)}, '2027-02-10')`), 'after', tournament.key);
    }
  }
});
