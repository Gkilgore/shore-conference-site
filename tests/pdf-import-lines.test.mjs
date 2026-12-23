// Runs the real PDF import on text pieces shaped like the ones PDF.js returns (position in transform, no x or y fields).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../js/staff-import.js', import.meta.url), 'utf8');
const piece = (str, x, y, width = str.length * 5) => ({ str, dir: 'ltr', width, height: 10, transform: [10, 0, 0, 10, x, y], fontName: 'f', hasEOL: false });

async function importPdf(items, team = { sport: 'Boys Soccer' }) {
  const asked = [];
  const pdfjsLib = { getDocument: options => { asked.push(options); return { promise: Promise.resolve({ numPages: 1,
    getPage: async () => ({ getTextContent: async () => ({ items }) }) }) }; } };
  const context = vm.createContext({ window: { pdfjsLib }, console });
  vm.runInContext(source, context);
  const file = { name: 'schedule.pdf', size: 100, arrayBuffer: async () => new ArrayBuffer(8) };
  const result = await context.previewScheduleFiles([file],
    (cells, header) => ({ game: Object.fromEntries(header.map((name, index) => [name, cells[index]])) }), team);
  return { ...JSON.parse(JSON.stringify(result)), asked };
}
const facts = ({ rows }) => rows.map(({ game }) => [game.date, game.start_time, game.home_away, game.opponent, game.location, game.sport]);

test('a schedule with one detail per line gives its games', async () => {
  const lines = ['TUESDAY, DEC 08, 2026', '4:00pm', 'H', '@ Marlboro / Main Gym', 'GAME', 'WEDNESDAY, DEC 09, 2026', '6:00pm', 'A', 'vs. Colts Neck / Colts Neck High School', 'SCRIMMAGE'];
  const result = await importPdf(lines.map((line, index) => piece(line, 50, 700 - index * 14)));
  assert.deepEqual(result.errors, []);
  assert.equal(result.asked[0].isEvalSupported, false, 'PDF.js may not run code from a file (CVE-2024-4367)');
  assert.deepEqual(facts(result), [
    ['2026-12-08', '16:00', 'Home', 'Marlboro', 'Main Gym', 'Boys Soccer'],
    ['2026-12-09', '18:00', 'Away', 'Colts Neck', 'Colts Neck High School', 'Boys Soccer'],
  ]);
});

test('a schedule table keeps each opponent with its own game', async () => {
  const row = (y, ...cells) => cells.map((cell, index) => piece(cell, 50 + index * 120, y + (index % 2)));
  const result = await importPdf([...row(700, 'TUESDAY, DEC 08, 2026'), ...row(680, '4:00pm', 'H', 'vs. Colts Neck', 'Main Gym', 'GAME'),
    ...row(660, '5:30pm', 'A', '@ Shore Regional', 'High School Gym', 'GAME')]);
  assert.deepEqual(facts(result), [
    ['2026-12-08', '16:00', 'Home', 'Colts Neck', 'Main Gym', 'Boys Soccer'],
    ['2026-12-08', '17:30', 'Away', 'Shore Regional', 'High School Gym', 'Boys Soccer'],
  ]);
});

test('words split into pieces join back up, and nothing is guessed', async () => {
  const result = await importPdf([piece('TUESDAY, ', 50, 700, 45), piece('DEC 08, 2026', 95, 700), piece('4:00', 50, 680, 20), piece('pm', 70, 680),
    piece('vs. Wall', 50, 660), piece('GAME', 50, 640)], null);
  assert.deepEqual(facts(result), [['2026-12-08', '16:00', '', 'Wall', 'TBD', '']], 'a missing H or A and team are left for the preview to ask');
});

test('a PDF that cannot be opened is reported, not thrown', async () => {
  const context = vm.createContext({ window: { pdfjsLib: { getDocument: () => ({ promise: Promise.reject(new Error('Password')) }) } } });
  vm.runInContext(source, context);
  const { errors } = await context.previewScheduleFiles([{ name: 'locked.pdf', size: 1, arrayBuffer: async () => new ArrayBuffer(1) }], () => ({}), null);
  assert.equal(errors.length, 1);
});

test('PDF.js is fetched once for a PDF, never for a CSV, and tried again after a failed load', async () => {
  const scripts = [];
  let online = false;
  const window = {};
  const document = { createElement: () => ({}), head: { append(script) {
    scripts.push(script);
    setImmediate(() => {
      if (!online) return script.onerror(new Error('blocked'));
      window.pdfjsLib = { getDocument: () => ({ promise: Promise.reject(new Error('Password')) }) };
      script.onload();
    });
  } } };
  const context = vm.createContext({ window, document, console });
  vm.runInContext(source, context);
  const pdf = { name: 'a.pdf', size: 1, arrayBuffer: async () => new ArrayBuffer(1) };
  await context.previewScheduleFiles([{ name: 'a.csv', size: 1, text: async () => 'x' }], () => ({}), null);
  assert.equal(scripts.length, 0);
  assert.match((await context.previewScheduleFiles([pdf], () => ({}), null)).errors[0], /could not be converted\. Try uploading as CSV/);
  online = true;
  await context.previewScheduleFiles([pdf, pdf], () => ({}), null);
  assert.equal(scripts.length, 2, 'one failed load, one good one');
  assert.match(scripts[1].integrity, /^sha384-/);
});
