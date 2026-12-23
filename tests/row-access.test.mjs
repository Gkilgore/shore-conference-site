// Game rows and calendar changes for keyboard and screen reader visitors.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
function element(tag) {
  const classes = new Set();
  return { tag, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; },
    classList: { add: name => classes.add(name), contains: name => classes.has(name) } };
}
function calendarScript(document) {
  const context = vm.createContext({ document, matchMedia: () => ({ matches: true }), Intl });
  vm.runInContext(read('js/calendar.js'), context);
  return context;
}

test('a row opens from a real button that names the game and lets the mouse through to the row', () => {
  const { rowOpenButton } = calendarScript({ createElement: element });
  const button = rowOpenButton('View details: Wall at Manasquan');
  assert.equal(button.tag, 'button');
  assert.equal(button.type, 'button');
  assert.deepEqual(button.attributes, { 'aria-label': 'View details: Wall at Manasquan', 'aria-haspopup': 'dialog' });
  assert.equal(rowOpenButton('Go to the new date', false).attributes['aria-haspopup'], undefined, 'a moved note opens no pop-up');
  assert.match(read('css/site.css'), /\.row-open \{[^}]*pointer-events: none;/);
});

test('list items and table rows are never given a button role, which would hide the list from screen readers', () => {
  const upcoming = read('js/site.js').split('function renderMatchupList')[1].split('\nfunction ')[0];
  assert.doesNotMatch(upcoming, /'role'|tabIndex/);
  const mounted = read('js/calendar.js').split('const rowTitle = ')[1];
  assert.ok(mounted.indexOf('return;') < mounted.indexOf("setAttribute('role', 'button')"), 'only calendar squares take the role');
});

test('focus moves to the calendar title only when a key press removed the control that had it', () => {
  const listeners = {}, body = {}, title = { focused: 0, focus() { this.focused++; } };
  const document = { body, activeElement: body, createElement: element, addEventListener: (name, run) => { listeners[name] = run; } };
  const keep = calendarScript(document).calendarFocusKeeper({ querySelector: () => title });
  keep();
  assert.equal(title.focused, 0, 'not while the page loads');
  listeners.keydown();
  document.activeElement = {};
  keep();
  assert.equal(title.focused, 0, 'not while the pressed button is still there, such as Next');
  document.activeElement = body;
  keep();
  assert.equal(title.focused, 1);
  assert.equal(title.tabIndex, -1);
  listeners.pointerdown();
  keep();
  assert.equal(title.focused, 1, 'not after a mouse click or tap');
});
