// Checks seasonal dates and the interactions that feed the builder's saved setup.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../js/playing-dates.js', import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function fixture() {
  let focused;
  class Element {
    constructor(tag) { this.tagName = tag; this.children = []; this.dataset = {}; this.attributes = {}; this.listeners = {}; this.value = ''; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(key, value) { this.attributes[key] = value; }
    addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
    dispatchEvent(event) { for (const handler of this.listeners[event.type] || []) handler(event); }
    closest() { return this.dataset.date ? this : null; }
    focus() { focused = this; }
  }
  const document = new Element('document');
  document.createElement = tag => new Element(tag);
  const timers = [];
  const model = runInNewContext(source + '\nplayingDates', { document, Event, setTimeout: callback => timers.push(callback) });
  const root = new Element('div'), input = new Element('textarea');
  input.value = '2027-10-04\n2027-10-06\n2027-10-08';
  let changes = 0;
  input.addEventListener('input', () => { changes++; });
  const picker = model.mount(root, input);
  picker.refresh('Fall', 2027, false);
  const [controls, count, message, calendar] = root.children;
  const [previous, range, next, months] = calendar.children;
  const clear = controls.children[0];
  const buttons = () => months.children.flatMap(month => month.children[1].children).filter(button => button.dataset.date);
  const day = date => buttons().find(button => button.dataset.date === date);
  const fire = (type, date, options = {}) => months.dispatchEvent({ type, target: day(date), detail: 0, preventDefault() {}, ...options });
  return { model, picker, input, months, controls, count, message, previous, next, clear, range, buttons, day, fire, document,
    focused: () => focused, changes: () => changes, endDrag: () => {
      document.dispatchEvent({ type: 'pointerup' });
      while (timers.length) timers.shift()();
    } };
}

test('season windows span four months or five winter months across the year boundary', () => {
  const { model } = fixture();
  const labels = season => plain(model.monthsFor(season, 2027)).map(index => new Date(Date.UTC(Math.floor(index / 12), index % 12, 1)).toISOString().slice(0, 7));
  assert.deepEqual(labels('Fall'), ['2027-08', '2027-09', '2027-10', '2027-11']);
  assert.deepEqual(labels('Winter'), ['2027-11', '2027-12', '2028-01', '2028-02', '2028-03']);
  assert.deepEqual(labels('Spring'), ['2027-03', '2027-04', '2027-05', '2027-06']);
  assert.equal(model.monthsFor('Fall', NaN).length, 0);
});

test('clicking adds and removes dates, announces counts and sends a bubbling setup change', () => {
  const f = fixture();
  f.fire('click', '2027-10-05');
  assert.equal(f.input.value, '2027-10-04\n2027-10-05\n2027-10-06\n2027-10-08');
  assert.equal(f.day('2027-10-05').attributes['aria-pressed'], 'true');
  assert.equal(f.count.textContent, '4 dates selected.');
  assert.equal(f.changes(), 1);
  assert.equal(f.day('2027-10-05').tabIndex, 0);
  f.fire('click', '2027-10-05');
  assert.equal(f.day('2027-10-05').attributes['aria-pressed'], 'false');
  assert.equal(f.count.textContent, '3 dates selected.');
});

test('Shift-click fills a range across months without deleting other selected dates', () => {
  const f = fixture();
  f.fire('click', '2027-09-29');
  f.fire('click', '2027-10-02', { shiftKey: true });
  for (const date of ['2027-09-29', '2027-09-30', '2027-10-01', '2027-10-02', '2027-10-04']) assert.ok(f.input.value.includes(date));
});

test('clear all removes dates outside the view and resets range selection, while released dates stay locked', () => {
  const f = fixture();
  f.fire('click', '2027-10-01');
  f.input.value += '\n2027-04-01';
  f.input.dispatchEvent(new Event('input'));
  assert.match(f.count.textContent, /outside/);
  const clear = f.clear;
  clear.dispatchEvent({ type: 'click' });
  assert.equal(f.input.value, '');
  assert.equal(f.count.textContent, '0 dates selected.');
  assert.ok(f.buttons().every(button => button.attributes['aria-pressed'] === 'false'));
  assert.equal(clear.disabled, true);
  f.fire('click', '2027-10-08', { shiftKey: true });
  assert.equal(f.input.value, '2027-10-08');
  f.picker.refresh('Fall', 2027, true);
  clear.dispatchEvent({ type: 'click' });
  assert.equal(f.input.value, '2027-10-08');
});

test('mouse dragging selects or clears the whole range and its following click does not toggle twice', () => {
  const f = fixture();
  const mouse = { pointerType: 'mouse', button: 0 };
  f.fire('pointerdown', '2027-09-29', mouse);
  f.fire('pointerover', '2027-10-02', mouse);
  f.fire('click', '2027-10-02', { detail: 1 });
  assert.ok(f.input.value.includes('2027-10-02'));
  assert.ok(f.input.value.includes('2027-09-30'));
  f.endDrag();
  f.fire('pointerdown', '2027-10-02', mouse);
  f.fire('pointerover', '2027-09-29', mouse);
  f.endDrag();
  assert.equal(f.input.value, '2027-10-04\n2027-10-06\n2027-10-08');
  f.fire('pointerdown', '2027-10-05', { pointerType: 'touch', button: 0 });
  assert.ok(!f.input.value.includes('2027-10-05'), 'touch scrolling must not start painting dates');
  f.fire('click', '2027-10-05', { detail: 1 });
  assert.ok(f.input.value.includes('2027-10-05'));
});

test('pasted dates update highlights, while invalid or duplicated text stays intact for correction', () => {
  const f = fixture();
  f.input.value = '2028-02-29';
  f.input.dispatchEvent(new Event('input'));
  f.picker.refresh('Winter', 2027, false);
  assert.equal(f.day('2028-02-29').attributes['aria-pressed'], 'true');
  assert.ok(!f.day('2028-02-30'));
  for (const text of ['2027-02-29', '2027-10-04\n2027-10-04']) {
    f.input.value = text;
    f.input.dispatchEvent(new Event('input'));
    assert.ok(f.buttons().every(button => button.disabled));
    assert.equal(f.message.hidden, false);
    assert.equal(f.input.value, text);
  }
});

test('changing years keeps selected dates visible in the count; released setups cannot be changed', () => {
  const f = fixture();
  const original = f.input.value;
  f.picker.refresh('Spring', 2028, false);
  assert.equal(f.input.value, original);
  assert.match(f.count.textContent, /3 outside/);
  f.picker.refresh('Fall', 2027, true);
  assert.ok(f.buttons().every(button => button.disabled));
  assert.ok(f.controls.children.every(button => button.disabled));
  assert.ok(f.previous.disabled && f.next.disabled);
  f.fire('click', '2027-10-05');
  assert.equal(f.input.value, original);
});

test('keyboard navigation crosses months and clamps PageDown at the last day of the next month', () => {
  const f = fixture();
  f.fire('keydown', '2027-08-31', { key: 'PageDown' });
  assert.equal(f.focused().dataset.date, '2027-09-30');
  f.fire('keydown', '2027-09-30', { key: 'ArrowRight' });
  assert.equal(f.focused().dataset.date, '2027-10-01');
  assert.equal(f.buttons().filter(button => button.tabIndex === 0).length, 1);
});

test('month arrows shift the whole view by one month without growing it or changing selected dates', () => {
  const f = fixture();
  const original = f.input.value;
  f.previous.dispatchEvent({ type: 'click' });
  assert.equal(f.months.children.length, 4);
  assert.ok(f.day('2027-07-01'));
  assert.ok(!f.day('2027-11-01'));
  assert.match(f.range.textContent, /July 2027.*October 2027/);
  f.next.dispatchEvent({ type: 'click' });
  f.next.dispatchEvent({ type: 'click' });
  assert.ok(f.day('2027-12-31'));
  assert.equal(f.next.attributes['aria-disabled'], 'true');
  assert.equal(f.next.disabled, false, 'a boundary arrow remains focusable');
  f.next.dispatchEvent({ type: 'click' });
  assert.equal(f.months.children.length, 4);
  assert.ok(!f.day('2028-01-01'));
  while (f.previous.attributes['aria-disabled'] !== 'true') f.previous.dispatchEvent({ type: 'click' });
  assert.ok(f.day('2027-01-01'));
  assert.ok(f.day('2027-04-30'));
  assert.equal(f.months.children.length, 4);
  assert.equal(f.input.value, original);
  assert.equal(f.changes(), 0);
});

test('winter navigation retains five months and handles the year boundary', () => {
  const f = fixture();
  f.picker.refresh('Winter', 2027, false);
  f.previous.dispatchEvent({ type: 'click' });
  assert.equal(f.months.children.length, 5);
  assert.match(f.range.textContent, /October 2027.*February 2028/);
  assert.ok(f.day('2028-02-29'));
  while (f.next.attributes['aria-disabled'] !== 'true') f.next.dispatchEvent({ type: 'click' });
  assert.ok(f.day('2028-06-30'));
  assert.ok(!f.day('2028-07-01'));
});

test('a selected range cannot exceed 180 dates', () => {
  const f = fixture();
  f.input.value = Array.from({ length: 150 }, (_, index) => new Date(Date.UTC(2027, 0, 1 + index)).toISOString().slice(0, 10)).join('\n');
  f.input.dispatchEvent(new Event('input'));
  assert.ok(!f.day('2028-01-01'));
  f.fire('click', '2027-09-01');
  const before = f.input.value;
  f.fire('click', '2027-11-30', { shiftKey: true });
  assert.equal(f.input.value, before);
  assert.match(f.message.textContent, /180/);
});
