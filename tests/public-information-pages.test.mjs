// Tests Home and the Information page (resources.html): labels, old addresses, and the About and History copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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
  assert.match(page, /<title>About and History \| The Shore Conference<\/title>/);
  assert.match(page, /<h1>Information<\/h1>/);
  assert.match(page, /aria-label="Conference information"/);
});
test('old addresses keep their Information panel targets', () => {
  // Documents is hidden for now, so its old address opens the Information page on About.
  for (const [page, target] of [['about', 'resources.html'], ['inside', 'resources.html']]) {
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
  for (const href of ['schools.html', 'calendar.html', 'subscribe.html', 'tournaments.html', '#history']) {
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
  // Each athlete names the sport, the school (linked) and the years, then what they are known for.
  assert.match(history, /class="history-athletes"/);
  assert.match(history, /<p class="athlete-name">Jack Arden<\/p><p class="athlete-meta">Basketball · <a href="school\.html\?school=lakewood">Lakewood<\/a> · 1950s<\/p>/);
  // The era bar jumps to every era on the page, and to the athletes and sources.
  const eras = [...history.matchAll(/<section class="era" id="(era-[0-9]{4}s)"/g)].map(match => match[1]);
  assert.ok(eras.length >= 8, 'eras by decade');
  for (const id of [...eras, 'history-athletes', 'history-record']) assert.ok(history.includes('href="#' + id + '"'), id);
  assert.match(history, /class="history-timeline"/);
  assert.match(history, /<summary>Sources<\/summary>/);
  for (const name of ['Christie Pearce Rampone', 'Al Leiter', 'Frank Molinaro']) assert.ok(history.includes(name), name);
  assert.ok(!history.includes('Bob Verga'), 'St. Rose was not a member during his school years');
});
test('About retains its conference logo and photo slots belong to History', () => {
  assert.doesNotMatch(about, /<figure|data-history-photos/i);
  assert.equal((about.match(/<img /g) ?? []).length, 1, 'conference logo');
  const dataScript = page.indexOf('src="data/history-photos.js"');
  assert.ok(dataScript >= 0 && page.indexOf('src="js/history-photos.js"') > dataScript);
  assert.match(history, /data-history-photos="before-conference"/);
  assert.match(history, /data-history-photos="athletes"/);
});
test('History photo metadata identifies cleared local images and their sources', () => {
  const photos = runInNewContext(read('data/history-photos.js') + '\nshoreHistoryPhotos');
  assert.ok(photos.length > 0);
  assert.equal(new Set(photos.map(photo => photo.id)).size, photos.length);
  for (const photo of photos) {
    assert.ok(history.includes('data-history-photos="' + photo.placement + '"'), photo.id);
    assert.match(photo.imageSrc, /^assets\/history\/[\w-]+\.webp$/);
    assert.ok(existsSync(new URL('../' + photo.imageSrc, import.meta.url)), photo.imageSrc);
    assert.ok(photo.width > 0 && photo.height > 0, photo.id);
    assert.ok(photo.alt && photo.caption && photo.credit && photo.sourceLabel, photo.id);
    assert.match(photo.sourceUrl, /^https:\/\//);
    assert.ok(['public-domain-us', 'licensed', 'permission-granted'].includes(photo.rightsStatus), photo.id);
    if (photo.rightsStatus === 'licensed') assert.ok(photo.license && photo.licenseUrl, photo.id);
  }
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
  for (const variable of ['--red', '--steel', '--paper']) assert.ok(rules.includes('var(' + variable + ')'), variable);
  assert.match(css, /\.photo \{[^}]*border: var\(--frame\)/);
  assert.match(rules, /\.history-photos \.photo \{/);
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
