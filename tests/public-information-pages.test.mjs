// Tests Home and the Information page (resources.html): labels, old addresses, and the About and History copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const mastheadPages = ['index', 'resources', 'archive', 'calendar', 'admin', 'school', 'schools', 'subscribe', 'tournament', 'tournaments', 'divisions', 'sport', 'document'];
// One tab's markup: from its opening tag to the next panel.
const panel = (html, id) => {
  const start = html.indexOf('id="' + id + '"');
  assert.ok(start > 0, id + ' panel exists');
  const end = html.indexOf('<section class="panel', start);
  return html.slice(start, end < 0 ? undefined : end);
};

test('home stays focused on schools and schedules', () => {
  const home = read('index.html');
  assert.doesNotMatch(home, /Conference resources|id="resources-title"/);
  assert.match(home, /Find your school/);
  assert.match(home, /View calendar/);
  assert.match(home, /id="upcoming"/);
  assert.match(home, /class="hero-copy">High school athletics grounded in education, sportsmanship and fair competition\.<\/p>/);
  assert.doesNotMatch(home, /home-history/);
});
test('resources urls are labeled Information in every masthead', () => {
  for (const name of mastheadPages) {
    const page = read(name + '.html');
    assert.match(page, /href="resources\.html"[^>]*>Information<\/a>/, name);
    assert.doesNotMatch(page, /href="resources\.html"[^>]*>Resources<\/a>/, name);
  }
  const page = read('resources.html');
  assert.match(page, /<title>Information \| The Shore Conference<\/title>/);
  assert.match(page, /<h1>Information<\/h1>/);
  assert.match(page, /aria-label="Conference information"/);
});
test('old addresses keep their Information panel targets', () => {
  for (const [page, target] of [['about', 'resources.html'], ['inside', 'resources.html#documents']]) {
    const html = read(page + '.html');
    assert.ok(html.includes('url=' + target + '"'), page);
    assert.match(html, /is now under Information\./, page);
    assert.doesNotMatch(html, /Resources/, page);
  }
});

const page = read('resources.html');
const visible = html => html.replace(/<!--[\s\S]*?-->/g, ''); // Notes to editors are not content.
const about = visible(panel(page, 'about'));
const history = visible(panel(page, 'history'));
// The words a visitor reads, without the markup between them (a fact's number and label are separate elements).
const words = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
test('About identifies the conference without overclaiming membership', () => {
  assert.match(about, /assets\/logos\/shore-conference\.svg/);
  assert.match(words(about), /founded in (February )?1936/i);
  assert.match(words(about), /48 schools in this scheduling directory/i);
  assert.match(about, /Monmouth and Ocean counties/);
  assert.doesNotMatch(about, /theshoreconference\.com/i);
});
test('About next steps use stable internal destinations', () => {
  for (const href of ['schools.html', 'calendar.html', 'subscribe.html', '#documents', '#history']) {
    assert.ok(about.includes('href="' + href + '"'), href);
  }
});
test('About explains the revised constitution without treating the directory as membership', () => {
  for (const heading of ['Our mission', 'Guiding principles', 'Member schools', 'How the conference works', 'Official documents']) {
    assert.match(about, new RegExp(heading, 'i'));
  }
  assert.match(about, /full and affiliate/i);
  assert.match(about, /sport-specific/i);
  assert.match(about, /Revised June 2024/);
  assert.match(about, /assets\/documents\/SC_Constitution_2024_\.pdf/);
});
test('History is a short sourced list with the original record linked', () => {
  assert.match(history, /assets\/documents\/HISTORY_OF_THE_SHORE_CONFERENCE\.pdf/);
  // Each athlete is a card naming the sport, the school (linked) and what they are known for.
  assert.match(history, /class="history-athletes"/);
  assert.match(history, /<p class="history-athlete-sport">Basketball<\/p><h4>Jack Arden<\/h4><p class="history-athlete-school"><a href="school\.html\?school=lakewood">Lakewood<\/a>/);
  assert.match(history, /class="history-timeline"/);
  assert.match(history, /<summary>Sources<\/summary>/);
  for (const name of ['Christie Pearce Rampone', 'Al Leiter', 'Frank Molinaro']) assert.ok(history.includes(name), name);
  assert.ok(!history.includes('Bob Verga'), 'St. Rose was not a member during his school years');
});
test('Information pages show no photos except the conference logo', () => {
  assert.doesNotMatch(about + history, /<figure/i);
  assert.equal((about + history).match(/<img /g).length, 1, 'only the conference logo');
});
test('History keeps its key verified milestones', () => {
  for (const fact of ['February 1936', 'girls’ sports', 'Four divisions', '27 schools']) {
    assert.match(history, new RegExp(fact, 'i'));
  }
});
test('History distinguishes founding from incorporation', () => {
  assert.match(history, /February 1936/);
  assert.match(words(history), /October 29, 1938/);
  assert.match(history, /SC_Constitution_2024_\.pdf/);
});
test('Information layouts use the shared design system', () => {
  const css = read('css/site.css');
  const rules = css.slice(css.indexOf('/* Information stories'), css.indexOf('/* End of Information stories'));
  for (const name of ['about-story', 'about-logo', 'about-facts', 'about-next', 'history-athletes', 'history-timeline']) {
    assert.ok(rules.includes('.' + name), name + ' is styled');
    assert.ok(page.includes(name), name + ' is used');
  }
  for (const variable of ['--red', '--steel', '--paper', '--frame']) assert.ok(rules.includes('var(' + variable + ')'), variable);
  assert.doesNotMatch(rules, /border-radius|box-shadow|border-(left|right|top|bottom)|#[0-9a-f]{3,6}\b|::(before|after)/i);
  for (const old of ['about-top', 'about-links', 'photo-slot', 'spread']) {
    assert.doesNotMatch(css + page + read('index.html'), new RegExp('\\.' + old + '\\b|class="[^"]*' + old), old + ' is gone');
  }
});

test('Tournaments is its own page in the top bar on every page', () => {
  for (const name of mastheadPages) {
    const page = read(name + '.html');
    assert.match(page, /<a href="calendar\.html"[^>]*>Calendar<\/a>\s*<a href="tournaments\.html"[^>]*>Tournaments<\/a>\s*<a href="divisions\.html"[^>]*>Divisions<\/a>\s*<a href="resources\.html"/, name);
  }
  const tournaments = read('tournaments.html');
  assert.match(tournaments, /<a href="tournaments\.html" aria-current="page">Tournaments<\/a>/);
  assert.ok(tournaments.includes('id="tournament-tiles"'));
  // Brackets and rules live on each sport's page, not in a list here.
  assert.doesNotMatch(tournaments, /id="tournaments-list"|All tournament files/);
  assert.doesNotMatch(tournaments, /http-equiv="refresh"/);
  for (const name of ['sport', 'tournament']) {
    assert.match(read(name + '.html'), /<a href="tournaments\.html" class="section-active">Tournaments<\/a>/, name);
  }
  // Information no longer has a Tournaments tab; its old address is sent to the new page.
  assert.doesNotMatch(read('resources.html'), /href="#tournaments"/);
  assert.match(read('js/resources.js'), /location\.hash === '#tournaments'[\s\S]*location\.replace\('tournaments\.html'\)/);
});

test('Divisions is its own page in the top bar on every page', () => {
  for (const name of mastheadPages) assert.match(read(name + '.html'), /<a href="divisions\.html"[^>]*>Divisions<\/a>/, name);
  const divisions = read('divisions.html');
  assert.match(divisions, /<a href="divisions\.html" aria-current="page">Divisions<\/a>/);
  assert.ok(divisions.includes('id="division-teams"'));
  assert.ok(divisions.indexOf('js/divisions.js') > divisions.indexOf('js/resource-lists.js'));
  assert.doesNotMatch(divisions, /http-equiv="refresh"/);
  // Information no longer has a Divisions tab; its old addresses, with a team and division, go to the new page.
  assert.doesNotMatch(read('resources.html'), /href="#divisions"|id="divisions"/);
  assert.match(read('js/resources.js'), /location\.hash === '#divisions'[\s\S]*location\.replace\('divisions\.html' \+ location\.search\)/);
  // School pages link a team's division straight to the new page.
  assert.match(read('js/team-info.js'), /'divisions\.html\?team='/);
  assert.doesNotMatch(read('js/team-info.js'), /resources\.html/);
});

// Women in Sports (Alexa, December 14, 2026): each year names only people its sources name, newest first.
test('Women in Sports lists each year with its speakers and keeps its sources', () => {
  const wis = visible(panel(page, 'women-in-sports'));
  assert.ok(page.includes('href="#women-in-sports">Women in Sports</a>'), 'the tab is in the menu');
  const years = [...wis.matchAll(/<h4 id="wis-[0-9]+"><strong>([^<]+)<\/strong>/g)].map(match => match[1]);
  assert.deepEqual(years, ['2026', '2025', '2023–2024']);
  for (const name of ['Christie Pearce Rampone', 'Ivy Harrington', 'Kim Clijsters', 'Angela Teeple', 'Beth English']) assert.ok(wis.includes(name), name);
  assert.match(wis, /<summary>Sources<\/summary>/);
  assert.match(wis, /instagram\.com\/p\/DU5H5GpleKL/);
  assert.doesNotMatch(wis, /google\.com\/search/, 'search pages are not sources');
});
test('Ranney links use its directory address', () => {
  assert.doesNotMatch(page, /school\.html\?school=ranney"/);
  assert.match(page, /school\.html\?school=ranney-school"/);
});
