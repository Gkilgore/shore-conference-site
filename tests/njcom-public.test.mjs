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
    start: (events = []) => api.startSchoolCoverage('marlboro', {sample: true, events: Promise.resolve(events)}),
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

test('the team row labels school-wide NJ.com coverage when a season link is unavailable', async () => {
  const p = page('?year=2025&team=baseball', [{...offering, verification_status: 'missing'}]);
  await p.start();
  assert.equal(p.at('njcom-home').hidden, false);
  const [schedule, news] = p.at('school-sports-list').anchors();
  assert.equal(schedule['aria-label'], 'Boys Baseball schedule');
  assert.equal(news.href, p.at('njcom-home').href);
  assert.equal(news.children.map(part => typeof part === 'string' ? part : part.textContent).join(''), 'Boys Baseball: See on\u00a0NJ.com (school page)');
  assert.equal(p.at('njcom-team').anchors()[0].href, p.at('njcom-home').href);
});

test('a team with no NJ.com page listed for this school year links to its latest season, not the school homepage', async () => {
  // Spring teams: last spring's row and an any-year row, with nothing yet for the new school year.
  const p = page('', [{...offering, academic_year_start: 2025}, {...offering, academic_year_start: null}]);
  await p.start();
  const [, news] = p.at('school-sports-list').anchors();
  assert.equal(news.href, p.at('njcom-home').href + '/baseball/season/2025-2026');
  assert.equal(news.children.map(part => typeof part === 'string' ? part : part.textContent).join(''),
    'Boys Baseball: See on\u00a0NJ.com (2025–26 season)');
  assert.equal(news.title, 'The team’s 2025–26 NJ.com page');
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

// Posting next season's schedule moves the team's link and the year menu to it (Alexa, December 14, 2026).
const now = new Date();
const thisYear = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
const volleyball = { sport_key: 'girls-volleyball', sport: 'Volleyball', gender: 'Girls', season: 'Fall',
  enabled: true, verification_status: 'verified', njcom_slug: 'girlsvolleyball' };
const standing = { school_id: 'marlboro', sport_key: 'girls-volleyball', offered: true, enabled: true,
  academic_year_start: null, verification_status: 'verified' };
const nextFall = (thisYear + 1) + '-09-08T16:00';
const vbLink = p => p.at('school-sports-list').anchors().find(a => a.href.startsWith('school.html')).href;

test('a team whose next posted game is in a later school year links to that year', async () => {
  const p = page('?school=marlboro&sample=1', [standing], [volleyball]);
  await p.start([{ sport: 'Volleyball', gender: 'Girls', start: nextFall }]);
  assert.match(vbLink(p), new RegExp('year=' + (thisYear + 1) + '&team=girls-volleyball'));
  assert.ok(p.at('school-sports-year').children.some(option => option.value === String(thisYear + 1)), 'the year menu offers it');
});

test('a team still playing this year, or with nothing posted later, keeps this year', async () => {
  const laterToday = now.toLocaleDateString('en-CA') + 'T23:59';
  for (const events of [
    [],
    [{ sport: 'Volleyball', gender: 'Boys', start: nextFall }],
    [{ sport: 'Volleyball', gender: 'Girls', start: laterToday }, { sport: 'Volleyball', gender: 'Girls', start: nextFall }],
  ]) {
    const p = page('?school=marlboro&sample=1', [standing], [volleyball]);
    await p.start(events);
    assert.match(vbLink(p), new RegExp('year=' + thisYear + '&'));
  }
});

test('a saved link to an empty season opens the next posted one; a season with games opens as asked', async () => {
  const empty = page('?school=marlboro&sample=1&team=girls-volleyball&year=' + thisYear, [standing], [volleyball]);
  const moved = await empty.start([{ sport: 'Volleyball', gender: 'Girls', start: nextFall }]);
  assert.equal(moved.year, thisYear + 1);
  assert.equal(moved.sport, 'Volleyball');
  const played = page('?school=marlboro&sample=1&team=girls-volleyball&year=' + thisYear, [standing], [volleyball]);
  const kept = await played.start([{ sport: 'Volleyball', gender: 'Girls', start: thisYear + '-09-10T16:00' },
    { sport: 'Volleyball', gender: 'Girls', start: nextFall }]);
  assert.equal(kept.year, thisYear);
});

test('a sport offered with no year lists in future years but not past ones', () => {
  const { api } = page('');
  const mappings = { school, sports: [volleyball], offerings: [standing] };
  assert.equal(api.schoolSportsForYear(mappings, 2026, 2026).length, 1);
  assert.equal(api.schoolSportsForYear(mappings, 2027, 2026).length, 1);
  assert.equal(api.schoolSportsForYear(mappings, 2025, 2026).length, 0);
});
