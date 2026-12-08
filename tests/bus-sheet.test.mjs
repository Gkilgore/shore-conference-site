// Tests the Transportation bus sheet: what a row shows, what counts as a change, and what a save sends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({});
vm.runInContext(read('js/staff-reports.js') + read('js/staff-bus-sheet.js'), sandbox);
const run = code => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', sandbox));

const game = { id: 'g', transportation: { bus_departure: '14:30:00', pickup_location: 'Main entrance', early_dismissal_time: null, return_time: null } };

test('a row shows the saved bus details as the inputs expect them', () => {
  assert.deepEqual(run(`busSheetSaved(${JSON.stringify(game)})`),
    { bus_departure: '14:30', pickup_location: 'Main entrance', early_dismissal_time: '', return_time: '' });
  assert.deepEqual(run(`busSheetSaved({ id: 'x' })`), { bus_departure: '', pickup_location: '', early_dismissal_time: '', return_time: '' });
});

test('only a real change is saved, and a save sends all four bus fields', () => {
  assert.equal(run(`busSheetChanges(${JSON.stringify(game)}, { bus_departure: '14:30', pickup_location: ' Main entrance ' })`), null);
  assert.deepEqual(run(`busSheetChanges(${JSON.stringify(game)}, { bus_departure: '13:45', early_dismissal_time: '13:30' })`),
    { bus_departure: '13:45', pickup_location: 'Main entrance', early_dismissal_time: '13:30', return_time: null });
  assert.deepEqual(run(`busSheetChanges(${JSON.stringify(game)}, { pickup_location: '' })`),
    { bus_departure: '14:30', pickup_location: null, early_dismissal_time: null, return_time: null }, 'clearing a field saves it empty');
});

test('the four-week range covers 28 days', () => {
  assert.deepEqual(run("reportRange('next28', '2026-12-08')"), { from: '2026-12-08', to: '2027-01-04' });
});

test('a bus saves through the game’s normal save and keeps everything else about the game', () => {
  const schedule = read('js/staff-schedule.js');
  assert.match(schedule, /async function saveBus\(game, bus\) \{\s*const input = \{ \.\.\.quickTimeSaveValues\(game, '', null\), \.\.\.bus \};/);
  assert.match(schedule, /const completion = await finishGameSave\(savedId, input\);/);
  const admin = read('admin.html');
  assert.ok(admin.indexOf('js/staff-reports.js') < admin.indexOf('js/staff-bus-sheet.js'));
  assert.ok(admin.indexOf('js/staff-bus-sheet.js') < admin.indexOf('js/staff-schedule.js'));
  assert.match(admin, /<ul id="bus-list" class="game-list" hidden><\/ul>/);
});
