// Tests AD reports: date ranges, which games a report holds, and its title.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({});
vm.runInContext(read('js/staff-reports.js'), sandbox);
const run = code => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', sandbox));

test('date presets count from today and include both ends', () => {
  assert.deepEqual(run("reportRange('next7', '2026-12-08')"), { from: '2026-12-08', to: '2026-12-14' });
  assert.deepEqual(run("reportRange('next14', '2026-12-29')"), { from: '2026-12-29', to: '2027-01-11' });
  assert.deepEqual(run("reportRange('month', '2027-02-10')"), { from: '2027-02-10', to: '2027-02-28' });
  assert.deepEqual(run("reportRange('season', '2026-12-08')"), { from: '2026-12-08', to: '' });
  assert.deepEqual(run("reportRange('custom', '2026-12-08', '2027-01-01', '2027-01-31')"), { from: '2027-01-01', to: '2027-01-31' });
  assert.deepEqual(run("reportRange('all', '2026-12-08')"), { from: '', to: '' });
});

const team = (gender, sport, level) => ({ gender, sport, level, season: 'Winter' });
const games = [
  { id: 'a', game_date: '2026-12-10', start_time: '16:00:00', home_away: 'Away', status: 'Scheduled', teams: team('Girls', 'Basketball', 'Varsity') },
  { id: 'b', game_date: '2026-12-09', start_time: '16:00:00', home_away: 'Home', status: 'Scheduled', teams: team('Girls', 'Basketball', 'JV') },
  { id: 'c', game_date: '2026-12-10', start_time: '15:00:00', home_away: 'Away', status: 'Postponed', teams: team('Boys', 'Basketball', 'Varsity') },
  { id: 'd', game_date: '2026-12-30', start_time: null, home_away: 'Away', status: 'Scheduled', teams: team('Girls', 'Basketball', 'Varsity') },
];
const ids = choice => run(`reportGames(${JSON.stringify(games)}, ${JSON.stringify(choice)}).map(game => game.id)`);

test('a report holds only the chosen games, earliest first', () => {
  assert.deepEqual(ids({}), ['b', 'a', 'd'], 'postponed and canceled stay out unless asked for');
  assert.deepEqual(ids({ includeOff: true }), ['b', 'c', 'a', 'd'], 'a 3:00 game comes before a 4:00 game that day');
  assert.deepEqual(ids({ side: 'Away', from: '2026-12-08', to: '2026-12-21' }), ['a']);
  assert.deepEqual(ids({ team: ['Girls', 'Basketball', 'Winter'], level: 'Varsity' }), ['a', 'd']);
  assert.deepEqual(ids({ team: ['Girls', 'Basketball', 'Winter'] }), ['b', 'a', 'd']);
});

test('the title names the school and every choice', () => {
  assert.equal(run(`reportTitle('Shore Regional', { side: 'Away', from: '2026-12-08', to: '2026-12-21' }, '2026-12-08')`),
    'Shore Regional · Away games · Dec 8–21');
  assert.equal(run(`reportTitle('Shore Regional', { side: '', team: ['Girls', 'Girls Basketball', 'Winter'], level: 'Varsity',
    from: '2026-12-22', to: '2027-01-04' }, '2026-12-08')`), 'Shore Regional · All games · Girls Basketball · Varsity · Dec 22–Jan 4, 2027');
  assert.equal(run(`reportTitle('Shore Regional', { side: 'Home', from: '2026-12-08', to: '' }, '2026-12-08')`), 'Shore Regional · Home games · From Dec 8');
});

test('Reports is its own staff tab, and its PDF opens in a new tab', () => {
  const admin = read('admin.html');
  assert.match(admin, /id="staff-reports-tab"[^>]*hidden>Reports</);
  assert.ok(admin.indexOf('js/schedule-pdf.js') < admin.indexOf('js/staff-reports.js'));
  assert.ok(admin.indexOf('js/staff-reports.js') < admin.indexOf('js/staff-schedule.js'));
  const source = read('js/staff-reports.js');
  assert.ok(source.indexOf('openSchedulePdfTab()') < source.indexOf('await downloadReportPdf'));
  assert.match(source, /orientation: landscape \? 'landscape' : 'portrait'/);
  assert.match(read('js/staff-schedule.js'), /reportsTab\.hidden = !canEdit;/);
});

test('a report note holds the game notes, and the bus notes when transportation is included', () => {
  const game = JSON.stringify({ notes: 'Senior Night  - arrive early', transportation: { notes: 'Two buses' } });
  assert.equal(run('reportNote(' + game + ')'), 'Senior Night - arrive early');
  assert.equal(run('reportNote(' + game + ', true)'), 'Senior Night - arrive early · Bus: Two buses');
  assert.equal(run('reportNote({ notes: "VS/JV 2 quarters" })'), '', 'imported format text is left out');
  assert.equal(run('reportNote({ notes: "Varsity first · VS/JV 2 quarters" })'), 'Varsity first');
  assert.equal(run('reportNote({ notes: null })'), '');
});

test('the PDF puts a game’s note on a full-width line under it, in the same shade', () => {
  const body = run('reportPdfBody([["Mon", "A"], ["Tue", "B"], ["Wed", "C"]], ["", "Senior Night", ""], 2)');
  assert.equal(body.length, 4, 'three games and one note');
  assert.deepEqual(body[2], [{ content: 'Note: Senior Night', colSpan: 2,
    styles: { fillColor: [244, 246, 248], fontStyle: 'italic', textColor: [55, 65, 75], cellPadding: { top: 0, right: 4.5, bottom: 5, left: 4.5 },
      lineWidth: { top: 0, right: 0.5, bottom: 0.5, left: 0.5 } } }]);
  assert.equal(body[1][0].styles.lineWidth.bottom, 0, 'no rule between a game and its note');
  assert.equal(body[0][0].styles.lineWidth, undefined);
  assert.deepEqual(body[1][0].styles.fillColor, body[2][0].styles.fillColor, 'the note shares its game’s shade');
  assert.deepEqual(body[0][0].styles.fillColor, [255, 255, 255]);
  assert.deepEqual(body[3][0].styles.fillColor, [255, 255, 255], 'shading alternates by game, not by row');
});
