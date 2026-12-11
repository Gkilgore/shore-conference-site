// Exercises the school directory, calendar destinations and selected team using offline link settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const school = { school_id: 'marlboro', enabled: true, verification_status: 'verified', njcom_slug: 'marlboro-marlboro' };
const baseball = { sport_key: 'baseball', sport: 'Baseball', gender: 'Boys', season: 'Spring',
  enabled: true, verification_status: 'verified', njcom_slug: 'baseball' };
const offering = { school_id: 'marlboro', sport_key: 'baseball', offered: true, enabled: true,
  academic_year_start: 2025, verification_status: 'verified' };

function page(search, offerings = [offering], sports = [baseball], schoolRow = school) {
  class Element {
    children = [];
    hidden = true;
    listeners = {};
    constructor(tag) { this.tag = tag; }
    append(...parts) { this.children.push(...parts); }
    replaceChildren(...parts) { this.children = parts; }
    setAttribute(key, value) { this[key] = value; }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    anchors() { return this.children.flatMap(item => item.tag === 'a' ? [item] : item.anchors?.() ?? []); }
  }
  const elements = new Map(), window = new Element('window');
  const document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, new Element('div'));
    return elements.get(id);
  }, createElement: tag => new Element(tag) };
  const location = { search, hash: '#school-sports', assign(href) { this.next = href; } };
  const api = vm.createContext({ URLSearchParams, Date, location, document, window,
    matchMedia: () => ({}), Option: class { constructor(label, value) { this.value = value; } },
    njcomPilotMappings: { schools: [schoolRow], offerings, sports } });
  for (const name of ['public-calendar','calendar','team-info','seasons','njcom-links','njcom-public']) {
    vm.runInContext(readFileSync(new URL('../js/' + name + '.js', import.meta.url), 'utf8'), api);
  }
  return { api, location, at: id => document.getElementById(id),
    start: () => api.startSchoolCoverage('marlboro', {sample: true}),
    view: detail => window.listeners['shore:calendar-view']({detail}) };
}

test('historical sport directory links internally to the filtered schedule and externally to the exact season', async () => {
  const p = page('?school=marlboro&sample=1&team=baseball&year=2025');
  const selection = await p.start();
  assert.equal(selection.sport, 'Baseball');
  assert.equal(selection.gender, 'Boys');
  assert.equal(selection.year, 2025);
  assert.equal(p.at('njcom-home').hidden, false, 'home link needs no games or AD');
  const [internal, external] = p.at('school-sports-list').anchors();
  assert.equal(internal.href, 'school.html?school=marlboro&year=2025&team=baseball&sample=1#school-calendar');
  assert.equal(external.href, p.at('njcom-home').href + '/baseball/season/2025-2026');
  assert.equal(external.target, undefined, 'plain link: js/outside-links.js opens it in the viewer, like Live bracket');
  assert.equal(p.at('njcom-team').anchors()[0].href, external.href, 'selected link works before the calendar loads');
  assert.equal(p.api.schoolCalendarOpening([], selection, '2026-12-10'), '2026-03-01', 'an empty historic spring opens in that spring');
  const games = [
    ['Girls','2026-05-30'], ['Boys','2026-04-15'], ['Boys','2026-05-01'], ['Boys','2027-05-15'],
  ].map(([gender, start]) => ({sport: 'Baseball', gender, start}));
  assert.equal(p.api.schoolCalendarOpening(games, selection, '2026-12-10'), '2026-05-01');
  assert.equal(p.api.schoolCalendarOpening(games, selection, '2026-04-20'), '2026-05-01');
  p.view({ date: '2026-04-15', sport: 'Baseball', gender: 'Boys', level: 'JV' });
  assert.equal(p.at('njcom-team').hidden, true, 'no JV destination was checked');
  p.view({ date: '2027-04-15', sport: 'Baseball', gender: 'Boys' });
  assert.equal(p.at('njcom-team').hidden, true);
  assert.equal(p.at('school-sports-list').anchors().length, 0, 'another year does not inherit past offerings');
  p.at('school-sports-year').value = '2025';
  p.at('school-sports-year').listeners.change();
  assert.equal(p.location.next, internal.href, 'the year picker restores the same team when listed');
});

test('a year-specific exclusion wins over the default in either row order', () => {
  const { api } = page('');
  const normal = {...offering, academic_year_start: null};
  const off = {...offering, offered: false};
  for (const offerings of [[normal,off],[off,normal]]) {
    const mappings = {school,sports:[baseball],offerings};
    assert.equal(api.schoolSportsForYear(mappings, 2025, 2025).length, 0);
    assert.equal(api.schoolSportsForYear(mappings, 2024, 2025).length, 0);
  }
});

test('disabled links, another school’s offering and an unlisted team never create external links', async () => {
  for (const [rows, schoolRow] of [
    [[{...offering, enabled:false}], school],
    [[{...offering, school_id:'colts-neck'}], school],
    [[offering], {...school, enabled:false}],
  ]) {
    const p = page('?year=2025&team=unlisted', rows, [baseball], schoolRow);
    const selection = await p.start();
    assert.equal(selection.sport, undefined);
    assert.equal(p.at('school-sports-list').anchors().filter(a => a.href.startsWith('https:')).length, 0);
    assert.equal(p.at('njcom-team').hidden, true);
    if (!schoolRow.enabled) assert.equal(p.at('njcom-home').hidden, true);
  }
});

test('a generic calendar selection cannot pick a boys team over the girls team', () => {
  const { api } = page('');
  const teams = ['Boys','Girls'].map(gender => ({ sport: {sport: 'Wrestling', gender} }));
  assert.equal(api.schoolSportInView(teams, {sport: 'Wrestling'}), null);
  assert.equal(api.schoolSportInView(teams, {sport: 'Girls Wrestling'}).sport.gender, 'Girls');
  assert.equal(api.schoolSportInView(teams, {sport: 'Girls Wrestling', gender: 'Boys'}), null);
});
