// Checks that saved schedule text renders as a readable team and matchup.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const context = vm.createContext({ matchMedia: () => ({ matches: false }) });
vm.runInContext(readFileSync(new URL('../js/calendar.js', import.meta.url), 'utf8'), context);

test('calendar card removes repeated gender and away markers from saved game text', () => {
  const parts = context.splitTeamTitle('Girls Varsity Girls Basketball at @ Wall / VS/JV 6 quarters',
    { gender: 'Girls', level: 'Varsity', sport: 'Girls Basketball' });
  assert.equal(parts.team, 'Girls Varsity Basketball');
  assert.equal(parts.matchup, '@ Wall');
});

test('game details show the opponent once without the imported format text', () => {
  const slots = new Map();
  const element = name => {
    if (!slots.has(name)) slots.set(name, {
      textContent: '', hidden: false, children: [], setAttribute() {},
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
    });
    return slots.get(name);
  };
  const dialog = element('dialog');
  dialog.querySelector = element;
  dialog.showModal = () => {};
  const screen = vm.createContext({
    matchMedia: () => ({ matches: false }),
    document: { createElement: tag => tag === 'dialog' ? dialog : element(tag + '-' + slots.size) },
  });
  vm.runInContext(readFileSync(new URL('../js/calendar.js', import.meta.url), 'utf8'), screen);
  const show = screen.createGameDetails({ after() {} });
  show({ title: 'Girls Varsity Girls Basketball at @ Wall / VS/JV 6 quarters',
    extendedProps: { gender: 'Girls', level: 'Varsity', sport: 'Girls Basketball', status: 'Scheduled' } });
  assert.equal(element('.game-card-team').textContent, 'Girls Varsity Basketball');
  assert.equal(element('.game-card-versus').textContent, '@ Wall');
  assert.ok(!element('.game-card-info').children.some(child => child.textContent?.includes('VS/JV 6 quarters')));
});

test('school List rows lead with the time and Home or Away, and put the bus first in bold', () => {
  const source = readFileSync(new URL('../js/calendar.js', import.meta.url), 'utf8');
  assert.match(source, /time\.className = 'list-time';[\s\S]*?word\.className = 'list-home-away';[\s\S]*?timeCell\.replaceChildren\(time, word\)/);
  assert.match(source, /const details = \[bus, earlyDismissal && 'Early dismissal ' \+ earlyDismissal, location\]/);
  assert.match(source, /className: 'game-list-bus', textContent: bus/);
  const css = readFileSync(new URL('../css/site.css', import.meta.url), 'utf8');
  assert.match(css, /#calendar \.school-colored \.game-list-details \{ display: block; \}/, 'school rows keep the bus line on phones');
  // Desktop: the row fills the width in columns (game, bus, venue, Directions).
  assert.match(source, /content\.classList\.add\('list-columns'\)/);
  assert.match(css, /#calendar \.game\.list-columns \{ display: grid; grid-template-columns:/);
});

test('List day headings read weekday first, with the day as an ordinal', () => {
  const heading = (y, m, d) => vm.runInContext(`listDayHeading(${y}, ${m}, ${d})`, context);
  assert.equal(heading(2026, 11, 8), 'Tuesday, December 8th, 2026');
  assert.equal(heading(2026, 11, 1), 'Tuesday, December 1st, 2026');
  assert.equal(heading(2027, 0, 2), 'Saturday, January 2nd, 2027');
  assert.equal(heading(2027, 0, 3), 'Sunday, January 3rd, 2027');
  assert.equal(heading(2027, 0, 11), 'Monday, January 11th, 2027');
  assert.equal(heading(2027, 0, 22), 'Friday, January 22nd, 2027');
  assert.equal(heading(2027, 0, 13), 'Wednesday, January 13th, 2027');
});


test('divisional games get a tag in the pop-up, and only staff pages that allow it show Delete', () => {
  const slots = new Map();
  const element = name => {
    if (!slots.has(name)) slots.set(name, {
      textContent: '', hidden: false, children: [], setAttribute() {},
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
    });
    return slots.get(name);
  };
  const dialog = element('dialog');
  dialog.querySelector = element;
  dialog.showModal = () => {};
  dialog.close = () => {};
  const screen = vm.createContext({
    matchMedia: () => ({ matches: false }),
    document: { createElement: tag => tag === 'dialog' ? dialog : element(tag + '-' + slots.size) },
  });
  vm.runInContext(readFileSync(new URL('../js/calendar.js', import.meta.url), 'utf8'), screen);
  const divisional = { title: 'vs. Marlboro', extendedProps: { gender: 'Boys', level: 'Varsity', sport: 'Soccer', status: 'Scheduled',
    game: { divisional: true } } };
  const regular = { title: 'vs. Marlboro', extendedProps: { gender: 'Boys', level: 'Varsity', sport: 'Soccer', status: 'Scheduled' } };

  // Public pages: tag, never a Delete button.
  const show = screen.createGameDetails({ after() {} });
  show(divisional);
  const tags = () => element('.game-card-team').children.filter(child => child.className === 'divisional-tag');
  assert.equal(tags().length, 1);
  assert.equal(tags()[0].textContent, 'Divisional');
  assert.equal(element('[data-delete]').hidden, true);
  element('.game-card-team').children = []; // a real page clears these when the pop-up sets the team line's text
  show(regular);
  assert.equal(tags().length, 0);

  // Staff page for the conference office: Delete appears only where it allows it, and hands over the game.
  let removed = null;
  const office = screen.createGameDetails({ after() {} }, { onDelete: event => { removed = event; },
    canDelete: event => Boolean(event.extendedProps.game?.divisional) });
  office(regular);
  assert.equal(element('[data-delete]').hidden, true);
  office(divisional);
  assert.equal(element('[data-delete]').hidden, false);
  element('[data-delete]').onclick();
  assert.equal(removed, divisional);
});
