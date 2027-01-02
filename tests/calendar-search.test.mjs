// Typing in the calendar's Search redraws once after a pause; the other filters redraw at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

test('search waits for a pause in typing and the other filters do not', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const source = readFileSync(new URL('../js/calendar.js', import.meta.url), 'utf8');
  const context = vm.createContext({ setTimeout, clearTimeout });
  vm.runInContext(source.match(/function afterTyping[\s\S]*?\r?\n}\r?\n/)[0], context);
  let draws = 0;
  const changed = context.afterTyping(() => { draws += 1; });
  const search = { target: { name: 'search' } };
  changed(search); t.mock.timers.tick(150); changed(search); t.mock.timers.tick(150);
  assert.equal(draws, 0, 'still typing');
  t.mock.timers.tick(50);
  assert.equal(draws, 1);
  changed(search); changed({ target: { name: 'sport' } });
  assert.equal(draws, 2, 'a menu redraws at once');
  t.mock.timers.tick(500);
  assert.equal(draws, 2, 'and takes the typed search with it');
});
