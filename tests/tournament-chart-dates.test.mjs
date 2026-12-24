// Checks that a championship's dates are entered once, on the Quick Chart, and reach the tournament pages that follow it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({ Intl });
vm.runInContext(['data/quick-chart.js', 'js/tournament-chart-dates.js', 'js/sport-edits.js'].map(read).join('\n') +
  '\nthis.chart = shoreQuickChart;', sandbox);
const plain = value => value && JSON.parse(JSON.stringify(value));
const dates = (...args) => plain(sandbox.tournamentChartDates(sandbox.chart, ...args));

test('a championship finds its row and year on the chart, however the chart names the sport', () => {
  assert.deepEqual(dates('Boys Basketball', 'sct', '2027'), { sport: 'Boys Basketball', start: '2027-02-09', end: '2027-02-21' });
  assert.deepEqual(dates('Boys Wrestling', 'sct', '2027'), { sport: 'Wrestling', start: '2027-01-22', end: '2027-01-23' });
  assert.deepEqual(dates('Track', 'girls-sct', '2027'), { sport: 'Spring Track', start: '2027-05-15', end: '2027-05-15' });
  // Fall 2026 is not the 2027 season, and a chart with only a final gives only the last day.
  assert.equal(dates('Boys Soccer', 'sct', '2026').start, '2026-10-14');
  assert.deepEqual(dates('Boys Lacrosse', 'sct', '2027'), { sport: 'Boys Lacrosse', start: '', end: '2027-05-18' });
});

test('second tournaments, blank rows and unfinished years have no chart dates', () => {
  for (const args of [['Boys Basketball', 'coaches-cup', '2027'], ['Baseball', 'sct', '2027'], ['Boys Basketball', 'sct', '20'],
    ['Boys Basketball', 'sct', '1999'], ['Curling', 'sct', '2027']]) assert.equal(dates(...args), null);
  assert.equal(sandbox.tournamentChartDates(null, 'Boys Basketball', 'sct', '2027'), null);
});

test('a saved chart moves only the tournaments that follow it', () => {
  const season = extra => ({ season: '2027', start: '2027-02-01', end: '2027-02-02', site: 'RWJ', ...extra });
  const sports = { a: { name: 'Boys Basketball', tournaments: [{ key: 'sct', current: season({ fromChart: true }) }, { key: 'coaches-cup', current: season({ fromChart: true }) }] },
    b: { name: 'Girls Basketball', tournaments: [{ key: 'sct', current: season() }] },
    c: { name: 'Baseball', tournaments: [{ key: 'sct', current: season({ fromChart: true }) }] }, d: { name: 'Softball', tournaments: [{ key: 'sct' }] } };
  assert.deepEqual(plain(sandbox.applyChartDates(sports, sandbox.chart)), ['Boys Basketball']);
  assert.deepEqual(sports.a.tournaments[0].current, season({ fromChart: true, start: '2027-02-09', end: '2027-02-21' }));
  for (const other of [sports.a.tournaments[1], sports.b.tournaments[0], sports.c.tournaments[0]]) assert.equal(other.current.start, '2027-02-01');
  assert.deepEqual(plain(sandbox.applyChartDates(sports, sandbox.chart)), [], 'a second save changes nothing');
});

test('choosing not to follow the chart holds even while the dates still match', () => {
  const chart = { start: '2027-02-09', end: '2027-02-21' };
  assert.equal(sandbox.followsChart({ ...chart, fromChart: false }, chart), false);
  assert.equal(sandbox.followsChart({ ...chart }, chart), true);
  assert.equal(sandbox.followsChart({}, chart), true);
  assert.equal(sandbox.followsChart({ start: '2027-02-06' }, chart), false);
});

test('the choice to follow the chart or not survives saving, and nothing else counts', () => {
  const saved = fromChart => sandbox.cleanSportEdits({ sports: { 'boys-basketball': { tournaments: [{ key: 'sct', name: 'SCT',
    current: { season: '2027', fromChart } }] } } })['boys-basketball'].tournaments[0].current.fromChart;
  assert.equal(saved(true), true);
  assert.equal(saved(false), false);
  assert.equal(saved('yes'), undefined);
});

// The editor with a stand-in page and database, for what saving the chart does.
function editorWith({ published = null, draft = null, fail = '' } = {}) {
  const calls = [];
  const element = () => new Proxy(function () {}, { get: (target, key) => key in target ? target[key] : key === Symbol.toPrimitive ? () => '' : element(),
    set: (target, key, value) => { target[key] = value; return true; }, apply: () => element() });
  const page = vm.createContext({ Intl, setTimeout, clearTimeout, document: { getElementById: element, createElement: element }, window: {} });
  vm.runInContext(['data/quick-chart.js', 'data/sport-pages.js', 'js/sport-edits.js', 'js/tournament-chart-dates.js', 'js/staff-tournament-editor.js'].map(read).join('\n') +
    '\nthis.chart = shoreQuickChart;', page);
  const client = { rpc: async (name, args) => {
    calls.push([name, plain(args)]);
    if (name === fail) return { error: { message: 'no' } };
    return { data: name === 'read_site_page_draft' ? { published, draft } : {}, error: null };
  } };
  const editor = page.startStaffTournamentEditor(client);
  return { calls, follow: () => editor.followChart(page.chart) };
}
const following = { sports: { 'boys-basketball': { name: 'Boys Basketball', tournaments: [{ key: 'sct', name: 'SCT',
  current: { season: '2027', fromChart: true, start: '2027-02-01', end: '2027-02-02' } }] } } };

test('saving the chart publishes the new dates, or adds them to changes still waiting', async () => {
  const live = editorWith({ published: following });
  assert.match(await live.follow(), /^The public tournament page for Boys Basketball has the new dates too\.$/);
  assert.deepEqual(live.calls.map(([name]) => name), ['read_site_page_draft', 'save_site_page_draft', 'publish_site_page']);
  assert.equal(live.calls[1][1].p_content.sports['boys-basketball'].tournaments[0].current.start, '2027-02-09');

  const waiting = editorWith({ published: null, draft: following });
  assert.match(await waiting.follow(), /Publish them there/);
  assert.deepEqual(waiting.calls.map(([name]) => name), ['read_site_page_draft', 'save_site_page_draft'], 'nothing unfinished goes public');
});

test('a chart save says so when the tournament pages could not follow, and stays quiet when none do', async () => {
  for (const fail of ['read_site_page_draft', 'save_site_page_draft', 'publish_site_page'])
    assert.match(await editorWith({ published: following, fail }).follow(), /couldn’t be updated/);
  const none = editorWith();
  assert.equal(await none.follow(), '');
  assert.equal(none.calls.length, 1);
});
