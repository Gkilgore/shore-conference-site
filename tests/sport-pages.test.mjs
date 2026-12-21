// Tests the sport pages: the live stage by date, school names under old names, and title counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
// readableInk lives in js/site.js; the scorebug only needs some ink color.
const sandbox = vm.createContext({ URLSearchParams, readableInk: () => '#fff' });
for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'js/resource-lists.js', 'data/sport-pages.js',
  'js/sport-edits.js', 'js/sport-season.js', 'js/sport-years.js', 'js/sport-page.js']) vm.runInContext(read(file), sandbox);
const run = code => vm.runInContext(code, sandbox);
// Runs page code against a small stand-in for document.createElement and returns what it builds, as JSON.
const built = code => JSON.parse(run(`(() => {
  const fake = tag => ({ tag, children: [], className: '', style: { setProperty() {} }, attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; }, append(...parts) { this.children.push(...parts); },
    set textContent(value) { this.text = value; } });
  const saved = globalThis.document;
  globalThis.document = { createElement: fake };
  try { return JSON.stringify(${code}); } finally { globalThis.document = saved; }
})()`));

test('the live stage stays on after until next season is entered, then follows the dates', () => {
  const season = { season: '2027', start: '2027-02-06', end: '2027-02-21' };
  sandbox.season = season;
  assert.equal(run("sportLiveStage(null, '2027-02-10')"), 'after');
  assert.equal(run("sportLiveStage({ ...season, sample: true }, '2027-02-10')"), 'after');
  assert.equal(run("sportLiveStage(season, '2026-12-01')"), 'before');
  assert.equal(run("sportLiveStage(season, '2027-02-06')"), 'during');
  assert.equal(run("sportLiveStage(season, '2027-02-21')"), 'during');
  assert.equal(run("sportLiveStage(season, '2027-02-22')"), 'after');
  assert.equal(run("sportLiveStage({ ...season, result: { champion: 'manasquan' } }, '2027-02-10')"), 'after');
});

test('dates read as calendar days', () => {
  assert.equal(run("sportDateRange('2027-02-06', '2027-02-21')"), 'February 6 to February 21, 2027');
  assert.equal(run("sportDateRange('2026-12-30', '2027-01-02')"), 'December 30, 2026 to January 2, 2027');
});

test('schools keep their printed names and group for title counts', () => {
  assert.equal(run("sportSchoolName({ school: 'red-bank-regional', name: 'Red Bank' })"), 'Red Bank');
  assert.equal(run("sportTeam({ school: 'red-bank-regional', name: 'Red Bank' }).key"), 'red-bank-regional');
  assert.equal(run("sportTeam('Hoffman').slug"), null);
  assert.equal(run("sportTeam({ key: 'Mater Dei Prep', name: 'Mater Dei' }).key"), 'Mater Dei Prep');
  const counts = JSON.parse(run("JSON.stringify(sportTitleCounts(shoreSportPages['boys-basketball'].tournaments[0].history))"));
  assert.deepEqual(counts.slice(0, 2), [['neptune', 22, 37], ['christian-brothers-academy', 17, 27]]);
  const materDei = counts.find(([key]) => key === 'Mater Dei Prep');
  assert.deepEqual(materDei, ['Mater Dei Prep', 2, 4]);
});

test('every directory school named in a result exists, and no sample season shows live', () => {
  const pages = JSON.parse(run('JSON.stringify(shoreSportPages)'));
  const schools = JSON.parse(run('JSON.stringify(Object.keys(shoreSchools))'));
  for (const sport of Object.values(pages)) for (const tournament of sport.tournaments) {
    for (const row of tournament.history) for (const value of [row.champion, row.runnerUp]) {
      if (value && typeof value === 'object' && value.school) assert.ok(schools.includes(value.school), value.school);
    }
    if (tournament.current?.sample) {
      assert.equal(run(`sportLiveStage(${JSON.stringify(tournament.current)}, '2027-02-10')`), 'after', tournament.key);
    }
  }
});

test('tournament tiles follow the division sports and pick up each sport’s files and page', () => {
  const box = vm.createContext({});
  for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'js/resource-lists.js', 'data/sport-pages.js']) {
    vm.runInContext(read(file), box);
  }
  const groups = JSON.parse(vm.runInContext(
    'JSON.stringify(tournamentTileGroups(shoreConferenceResources.divisionLists, shorePublicResources.tournaments, shoreSportPages))', box));
  const tile = label => groups.flatMap(group => group.tiles).find(item => item.label === label);
  assert.equal(tile('Boys Basketball').page, true);
  assert.equal(tile('Boys Basketball').slug, 'boys-basketball');
  assert.equal(tile('Girls Basketball').page, true);
  assert.equal(tile('Baseball').page, true);
  assert.equal(tile('Softball').page, true);
  assert.equal(tile('Boys Golf').page, true);
  assert.equal(tile('Girls Golf').page, true);
  assert.equal(tile('Boys Lacrosse').page, true);
  assert.equal(tile('Girls Lacrosse').page, true);
  assert.equal(tile('Track').page, true);
  assert.equal(tile('Boys Tennis').page, true);
  assert.equal(tile('Boys Volleyball').page, true);
  // A soccer file with no gender in its title belongs to both soccer teams; a girls' volleyball file only to girls.
  assert.equal(tile('Boys Soccer').files.length, 1);
  assert.equal(tile('Girls Soccer').files.length, 1);
  assert.ok(tile('Girls Volleyball').files.length >= 2);
  assert.equal(tile('Boys Volleyball').files.length, 0);
  assert.equal(tile('Field Hockey').files.length, 3);
  assert.equal(tile('Football'), undefined, 'the conference runs no football tournament');
  assert.equal(tile('Flag Football'), undefined, 'no flag football tournament for now');
});

test('a tile counts a bracket website the office entered for this season, but never a sample season', () => {
  const host = { replaceChildren(...parts) { this.children = parts; } };
  const element = tag => ({ tag, children: [], className: '', append(...parts) { this.children.push(...parts); },
    set textContent(value) { this.text = value; } });
  const box = vm.createContext({ addEventListener() {}, window: {},
    document: { getElementById: id => id === 'tournament-tiles' ? host : null, createElement: element } });
  for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'js/resource-lists.js']) vm.runInContext(read(file), box);
  box.shoreSportPages = {
    'boys-tennis': { name: 'Boys Tennis', tournaments: [{ key: 'sct', name: 'Shore Conference Tournament', history: [],
      current: { season: '2027', start: '2027-05-01', links: { bracket: 'https://example.org/live' } } }] },
    softball: { name: 'Softball', tournaments: [{ key: 'sct', name: 'Shore Conference Tournament', history: [],
      current: { season: '2027', sample: true, links: { bracket: 'https://example.org/sample' } } }] },
  };
  vm.runInContext(read('js/tournaments.js'), box);
  const meta = label => host.children.flatMap(part => part.tag === 'div' ? part.children : [])
    .find(tile => tile.children[0].text === label).children[1].text;
  assert.equal(meta('Boys Tennis'), 'Brackets');
  assert.equal(meta('Softball'), 'Coming soon');
});

test('every sport gets a page: entered history plus its saved files on the right tab', () => {
  const page = slug => JSON.parse(run(`JSON.stringify(sportPageFor('${slug}', shoreConferenceResources.divisionLists,
    shorePublicResources.tournaments, shoreSportPages))`));
  const basketball = page('boys-basketball');
  assert.deepEqual(basketball.tournaments.map(item => item.key), ['sct', 'coaches-cup']);
  assert.ok(basketball.tournaments[0].history.length > 90);
  const hockey = page('field-hockey');
  assert.equal(hockey.season, 'Fall');
  assert.deepEqual(hockey.tournaments.map(item => [item.key, item.files.length]), [['sct', 2], ['coaches-cup', 2]], 'each tab has its bracket, and the shared rules');
  const volleyball = page('girls-volleyball');
  assert.deepEqual(volleyball.tournaments.map(item => item.key), ['sct', 'kim-cole-cup']);
  const track = page('track');
  assert.deepEqual(track.tournaments.map(item => [item.key, item.format, item.history.length]), [['sct', 'points', 4], ['girls-sct', 'points', 4]]);
  // A sport with no entered history still gets a page with an empty tab.
  const empty = JSON.parse(run(`JSON.stringify(sportPageFor('boys-volleyball', shoreConferenceResources.divisionLists,
    shorePublicResources.tournaments, Object.fromEntries(Object.entries(shoreSportPages).filter(([key]) => key !== 'boys-volleyball'))))`));
  assert.deepEqual(empty.tournaments.map(item => [item.key, item.format, item.history.length]), [['sct', 'final', 0]]);
  assert.equal(page('girls-basketball').tournaments[0].format, 'final');
  assert.equal(page('not-a-sport'), null);
  assert.equal(page('flag-football'), null, 'a hidden sport has no page');
});

test('a champion with no second team keeps one plain line; any runner-up or co-champion gets the scorebug', () => {
  assert.equal(run("sportResultLine({ format: 'points' }, { champion: 'howell', score: '212' })"), '212 points');
  assert.equal(run("sportResultLine({ format: 'points' }, { champion: 'howell' })"), '');
  // Golf's team total is strokes.
  assert.equal(run("sportResultLine({ format: 'points', scoreUnit: 'strokes' }, { champion: 'howell', score: '312' })"), '312 strokes');
  // Golf's co-champions make the heading plural; one champion keeps it singular.
  assert.equal(run("sportHeading({ heading: 'Individual champion', headingMany: 'Individual champions' }, 2)"), 'individual champions');
  assert.equal(run("sportHeading({ heading: 'Individual champion', headingMany: 'Individual champions' }, 1)"), 'individual champion');
  assert.equal(run("sportHeading({ heading: 'Individual champions' }, 3)"), 'individual champions');
  assert.equal(run("sportResultLine({ format: 'final' }, { champion: 'howell', detail: 'Individual tournament' })"),
    'Team title at the individual tournament');
  assert.equal(run("sportResultLine({ format: 'final' }, { season: '2026', champion: 'manasquan', runnerUp: 'neptune', score: '50–40' })"), '',
    'never "Beat …": the scorebug shows the final');
  assert.equal(run("sportResultLine({ format: 'points' }, { champion: 'howell', runnerUp: 'jackson-township', score: '212–180' })"), '');
});

test('the scorebug reads every score the history uses', () => {
  const parts = (format, row) => JSON.parse(run(`JSON.stringify(sportScoreParts({ format: '${format}' }, ${JSON.stringify(row)}))`));
  const final = (score, extra = {}) => parts('final', { champion: 'holmdel', runnerUp: 'howell', score, ...extra });
  assert.deepEqual(final('2–1'), { status: 'Final', won: '2', lost: '1', shared: false });
  assert.equal(final('1–0 2OT').status, 'Final · 2OT');
  assert.equal(final('55–48 OT').status, 'Final · OT');
  assert.deepEqual(final('0–0 (5–4 PKs)'), { status: 'Final · 5–4 PKs', won: '0', lost: '0', shared: false });
  assert.equal(final('3–0 (25–23, 25–11, 25–15)').status, 'Final · 25–23, 25–11, 25–15');
  assert.deepEqual(final(undefined), { status: 'Final', shared: false });
  const tie = parts('final', { champion: 'holmdel', coChampion: 'howell', score: '4–4 tie' });
  assert.deepEqual(tie, { status: 'Final · Tie', won: '4', lost: '4', shared: true });
  assert.equal(parts('final', { champion: 'holmdel', coChampion: 'howell' }).status, 'Co-champions');
  assert.equal(parts('points', { champion: 'howell', runnerUp: 'jackson-township', score: '212–180' }).status, 'Team points');
  assert.equal(parts('points', { champion: 'howell', runnerUp: 'jackson-township' }).status, 'Final standings');
});

test('co-champions each get a title', () => {
  const counts = JSON.parse(run("JSON.stringify(sportTitleCounts(shoreSportPages['boys-wrestling'].tournaments[0].history))"));
  assert.deepEqual(counts.slice(0, 3), [['brick-memorial', 15, 15], ['Jackson Memorial', 6, 6], ['howell', 5, 5]]);
  assert.deepEqual(counts.find(([key]) => key === 'brick-township'), ['brick-township', 2, 2]);
});

test('wrestling lists individual champions only for individual-format years', () => {
  const history = JSON.parse(run("JSON.stringify(shoreSportPages['boys-wrestling'].tournaments[0].history)"));
  const years = history.filter(row => row.individuals).map(row => row.season);
  assert.deepEqual(years, ['2026', '2025', '2024', '2023', '2020', '2019', '2018']);
  assert.ok(history.every(row => !row.runnerUp && !row.score));
  const bySchool = {};
  for (const row of history) for (const [, , school] of row.individuals ?? []) bySchool[school] = (bySchool[school] ?? 0) + 1;
  assert.equal(bySchool['saint-john-vianney'], 20);
  assert.equal(bySchool.howell, 13);
  assert.equal(bySchool['rumson-fair-haven-regional'], 9);
});

test('girls wrestling: team champions on points, and every individual champion', () => {
  const history = JSON.parse(run("JSON.stringify(shoreSportPages['girls-wrestling'].tournaments[0].history)"));
  assert.deepEqual(history.map(row => row.season), ['2026', '2025', '2024', '2023', '2022', '2021', '2020']);
  assert.equal(history[0].champion, 'jackson-township');
  assert.ok(history.every(row => !row.runnerUp && !row.score));
  const bySchool = {};
  for (const row of history) for (const [, , school] of row.individuals ?? []) {
    const key = typeof school === 'string' ? school : school.school;
    bySchool[key] = (bySchool[key] ?? 0) + 1;
  }
  assert.equal(bySchool['Jackson Memorial'], 22);
  assert.equal(bySchool.howell, 7);
  assert.equal(Object.values(bySchool).reduce((a, b) => a + b), 70);
});

test('no swimming winning time beats its meet record', () => {
  for (const slug of ['boys-swimming', 'girls-swimming']) checkRecords(slug);
});

function checkRecords(slug) {
  const swim = JSON.parse(run(`JSON.stringify(shoreSportPages['${slug}'].tournaments[0])`));
  assert.equal(swim.records.length, 11, slug);
  const seconds = time => time.split(':').reduce((total, part) => total * 60 + Number(part), 0);
  for (const row of swim.history) for (const [event, , , time] of row.individuals) {
    const record = swim.records.find(item => item.event === event);
    assert.ok(record, event);
    if (time) assert.ok(seconds(time) >= seconds(record.time), slug + ' ' + row.season + ' ' + event + ' ' + time + ' beats ' + record.time);
  }
}

test('the sport page never hides the browser history it uses to switch tabs', () => {
  const source = read('js/sport-page.js');
  assert.doesNotMatch(source, /\b(const|let|var)\s+history\b/);
  assert.doesNotMatch(source, /(?<!window\.)\bhistory\.replaceState/);
});

test('an uploaded bracket reaches its sport page and tab, however the sport is typed', () => {
  const box = vm.createContext({});
  for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'js/resource-lists.js', 'data/document-archive.js',
    'js/document-archive.js']) vm.runInContext(read(file), box);
  const upload = (sport, title) => ({ title, type: 'Bracket', sport, school_year: '2026-27', description: '', added: '2027-02-01',
    url: 'document.html?doc=1', fileUrl: '', schoolYear: '2026-27', uploaded: true });
  box.records = [upload('Boys Basketball', '2027 Boys Basketball Coaches Cup Bracket'), upload("girls' basketball", '2027 SCT Bracket'),
    upload('Basketball', '2027 Boys Basketball SCT Bracket')];
  box.uploaded = vm.runInContext('applyUploads({ tournaments: [], documents: [] }, records).tournaments', box);
  const groups = JSON.parse(vm.runInContext(`JSON.stringify(tournamentTileGroups(shoreConferenceResources.divisionLists, uploaded, {}))`, box));
  const tile = label => groups.flatMap(group => group.tiles).find(item => item.label === label);
  assert.equal(tile('Boys Basketball').files.length, 2);
  assert.deepEqual(tile('Girls Basketball').files.map(file => file.title), ['2027 SCT Bracket']);
  // On the page, each lands on the tab its title names.
  sandbox.uploaded = JSON.parse(JSON.stringify(box.uploaded));
  const tabs = JSON.parse(run(`JSON.stringify(sportPageFor('boys-basketball', shoreConferenceResources.divisionLists, uploaded, shoreSportPages)
    .tournaments.map(item => [item.key, item.files.map(file => file.title)]))`));
  assert.deepEqual(tabs, [['sct', ['2027 Boys Basketball SCT Bracket']], ['coaches-cup', ['2027 Boys Basketball Coaches Cup Bracket']]]);
});

test('in the page the bracket is its PDF, in white; the website is the header band’s Live bracket', () => {
  const buttons = (current, files) => {
    sandbox.args = { current, files };
    return built(`(buildStageLinks(args.current, 'during', args.files)?.children ?? []).map(item => ({ label: item.children[0].text,
      href: item.children[0].href, className: item.children[0].className }))`);
  };
  const pdf = [{ category: 'Bracket', version: '2027', url: 'assets/documents/bracket.pdf' }];
  const site = { season: '2027', links: { bracket: 'https://www.trackwrestling.com/x', bracketLabel: 'Live bracket on TrackWrestling', watch: 'https://example.org/watch' } };
  assert.deepEqual(buttons(site, []).map(item => item.label), ['Watch the final'], 'the website is not repeated in the page');
  assert.deepEqual(buttons({ season: '2027' }, pdf), [{ label: 'Bracket', href: 'assets/documents/bracket.pdf', className: 'button secondary' }]);
  assert.deepEqual(buttons(site, pdf).map(item => [item.label, item.className]),
    [['Bracket (PDF)', 'button secondary'], ['Watch the final', 'button secondary']]);
  assert.deepEqual(buttons({ season: '2028' }, pdf), [], 'a bracket from another season does not show');
});

test('brackets are buttons only, and rules stay off the public tournament pages', () => {
  const source = read('js/sport-page.js');
  assert.doesNotMatch(source, /function buildFiles|Brackets and rules/);
  assert.doesNotMatch(source, /Rules and Regulations|'regulations'/);
  assert.doesNotMatch(read('js/tournament-public.js'), /rules_url|Tournament rules/);
  assert.doesNotMatch(read('js/tournaments.js') + read('tournaments.html'), /[Rr]ules and brackets|brackets and rules/);
  // A season whose office entered a rules link still shows no rules button.
  sandbox.args = { season: '2027', links: { regulations: 'document.html?doc=1', bracket: 'tournament.html' } };
  const labels = JSON.parse(run(`(() => {
    const fake = tag => ({ tag, children: [], className: '', append(...parts) { this.children.push(...parts); }, set textContent(v) { this.text = v; } });
    const saved = globalThis.document;
    globalThis.document = { createElement: fake };
    try {
      return JSON.stringify(['before', 'during', 'after'].flatMap(stage =>
        (buildStageLinks(args, stage, [{ category: 'Regulations', version: '2027', url: 'r.pdf' }])?.children ?? []).map(item => item.children[0].text)));
    } finally { globalThis.document = saved; }
  })()`));
  assert.deepEqual(labels, ['Bracket', 'Bracket', 'Bracket']);
});

test('a bracket PDF and a bracket website each get their own button', () => {
  const buttons = links => JSON.parse(run(`JSON.stringify(sportBracketButtons(${JSON.stringify(links)}))`)).map(item => item.label);
  assert.deepEqual(buttons({ bracketPdf: 'document.html?doc=1' }), ['Bracket']);
  assert.deepEqual(buttons({ bracket: 'https://www.trackwrestling.com/x', bracketLabel: 'Live bracket on TrackWrestling' }),
    ['Live bracket on TrackWrestling']);
  assert.deepEqual(buttons({ bracket: 'https://www.trackwrestling.com/x', bracketPdf: 'document.html?doc=1' }), ['Live bracket', 'Bracket (PDF)']);
  assert.deepEqual(buttons({ bracket: 'document.html?doc=1' }), ['Bracket'], 'an older PDF in the website slot still shows as the PDF');
  assert.deepEqual(buttons({}), [], 'nothing posted, no bracket button');
  assert.deepEqual(buttons({ bracketLabel: 'Live bracket on TrackWrestling' }), [], 'a label alone makes no button');
});

test('the header band offers Live bracket (an NJ.com bracket too) and the tournament’s Game schedule', () => {
  const buttons = links => JSON.parse(run(`JSON.stringify(sportBracketButtons(${JSON.stringify(links)}))`)).map(item => item.label);
  assert.deepEqual(buttons({ bracket: 'https://highschoolsports.nj.com/boyssoccer/brackets/season/2026-2027/13081' }), ['Live bracket'],
    'NJ.com is the live scoring for now, so its bracket reads Live bracket (Greg, December 7)');
  assert.deepEqual(buttons({ bracket: 'https://highschoolsports.nj.com/x', bracketLabel: 'Final bracket' }), ['Final bracket'], 'a typed label wins');
  const header = links => built(`buildHeaderActions({ name: 'Boys Soccer' }, { name: 'Shore Conference Tournament', short: 'SCT' },
    ${JSON.stringify(links)}).map(item => ({ label: item.text, className: item.className, href: item.href, target: item.target,
      hidden: item.children.map(part => part.text).join('') }))`);
  const calendar = 'calendar.html?team=Boys+Soccer&tournament=Shore+Conference+Tournament&tournament=SCT';
  // No target of its own: js/outside-links.js shows the NJ.com page inside the site, so the window is never taken over.
  assert.deepEqual(header({ bracket: 'https://highschoolsports.nj.com/boyssoccer/brackets/season/2026-2027/13081' }), [
    { label: 'Live bracket', className: 'button primary', href: 'https://highschoolsports.nj.com/boyssoccer/brackets/season/2026-2027/13081', hidden: '' },
    { label: 'Game schedule', className: 'button secondary', href: calendar, hidden: '' }]);
  assert.deepEqual(header({ bracket: 'tournament.html' }).map(item => item.label), ['Game schedule'], 'a PDF stays in the page');
  assert.deepEqual(header(undefined).map(item => item.label), ['Game schedule'], 'no bracket yet, still the games');
  // A meet or an individual tournament plays no bracket games, so it has no Game schedule.
  const meet = tournament => built(`buildHeaderActions({ name: 'Boys Swimming' }, ${JSON.stringify(tournament)},
    { bracket: 'https://www.trackwrestling.com/x' }).map(item => item.text)`);
  assert.deepEqual(meet({ name: 'Shore Conference Championship', short: 'Shore Conference', format: 'points' }), ['Live bracket']);
  assert.deepEqual(meet({ name: 'Shore Conference Tournament', short: 'SCT', format: 'final', honors: 'individuals' }), ['Live bracket']);
  // A tournament whose short name is its name names it once.
  assert.equal(run("sportCalendarHref({ name: 'Field Hockey' }, { name: 'Coaches Cup', short: 'Coaches Cup' })"),
    'calendar.html?team=Field+Hockey&tournament=Coaches+Cup');
  // The calendar reads the same address back (js/calendar.js).
  const calendarPage = vm.createContext({ matchMedia: () => ({ matches: false }), URLSearchParams });
  vm.runInContext(read('js/calendar.js'), calendarPage);
  const request = JSON.parse(vm.runInContext(`JSON.stringify(calendarTournamentRequest(${JSON.stringify(calendar.split('?')[1])}))`, calendarPage));
  assert.equal(request.label, 'Boys Soccer · Shore Conference Tournament');
  assert.deepEqual(request.names, ['Shore Conference Tournament', 'SCT']);
});

test('a school with no logo of its own shows the Shore Conference logo; a slot to be decided shows none', () => {
  const logos = built(`['manasquan', 'Jackson Memorial', { key: 'Mater Dei Prep', name: 'Mater Dei' }, 'TBD', ''].map(value => {
    const logo = sportLogo(value);
    return logo && { src: logo.src, className: logo.className, width: logo.width, height: logo.height };
  })`);
  assert.equal(logos[0].src, run("shoreSchools.manasquan.logo"));
  assert.deepEqual(logos[0], { src: logos[0].src, className: 'sport-logo', width: 64, height: 64 });
  assert.deepEqual(logos[1], { src: 'assets/logos/shore-conference.svg', className: 'sport-logo is-conference', width: 95, height: 56 });
  assert.equal(logos[2].src, 'assets/logos/shore-conference.svg');
  assert.deepEqual(logos.slice(3), [null, null]);
  // Most titles: a tile for a school without a logo gets the conference logo, not an empty square.
  const tiles = built(`buildTitles(shoreSportPages['boys-wrestling'].tournaments[0].history, shoreSportPages['boys-wrestling'].tournaments[0])
    .children[1].children.map(item => [item.children[1].text, item.children[0].src])`);
  assert.deepEqual(tiles.find(([name]) => name === 'Jackson Memorial'), ['Jackson Memorial', 'assets/logos/shore-conference.svg']);
});

test('Christian Brothers Academy reads C.B.A. on the sport pages; an older printed name stays as printed', () => {
  assert.equal(run("sportSchoolName('christian-brothers-academy')"), 'C.B.A.');
  assert.equal(run("sportKeyName('christian-brothers-academy')"), 'C.B.A.');
  assert.equal(run("sportSchoolName({ school: 'christian-brothers-academy', name: 'Christian Brothers' })"), 'Christian Brothers');
  assert.equal(run("sportSchoolName('manasquan')"), 'Manasquan', 'other schools keep their directory names');
  assert.equal(run("sportSchoolName('Jackson Memorial')"), 'Jackson Memorial');
  // The school's own page keeps the full name: only the sport pages read sportShortSchoolNames.
  assert.equal(run("shoreSchools['christian-brothers-academy'].name"), 'Christian Brothers Academy');
  const link = built(`sportSchoolLink({ school: 'christian-brothers-academy', name: 'Christian Brothers' })`);
  assert.deepEqual([link.children[0].text, link.children[1].text], ['Christian Brothers', 'now C.B.A.']);
});

test('the header band says when the tournament was first played; past champions no longer do', () => {
  assert.match(read('sport.html'), /<p class="sport-of" id="sport-subtitle"><\/p>\s*<p class="sport-about" id="sport-about" hidden><\/p>/);
  const source = read('js/sport-page.js');
  assert.match(source, /about\.textContent = active\.about \?\? '';\s*about\.hidden = !active\.about;/);
  assert.doesNotMatch(source, /append\(sportNode\('p', tournament\.about/);
});

// buildHistory against a fuller stand-in for the page (inputs, listeners and Option), put back after each call.
// `state` is the tab's kept search (startSportPage keeps one per tab).
const historyPage = (tournament, rows, state = {}) => {
  sandbox.args = { tournament, rows, state };
  const onPage = code => run(`(() => {
    const saved = [globalThis.document, globalThis.Option];
    globalThis.document = { createElement: tag => ({ tag, children: [], className: '', dataset: {}, attributes: {}, value: '', listeners: {},
      classList: { add() {} }, setAttribute(name, value) { this.attributes[name] = value; }, removeAttribute(name) { delete this.attributes[name]; },
      addEventListener(type, fn) { this.listeners[type] = fn; }, append(...parts) { this.children.push(...parts); },
      replaceChildren(...parts) { this.children = parts; }, set textContent(value) { this.text = value; }, get textContent() { return this.text; } }) };
    globalThis.Option = function (text, value) { return { tag: 'option', text, value }; };
    try { return ${code}; } finally { [globalThis.document, globalThis.Option] = saved; }
  })()`);
  onPage(`(() => {
    const section = buildHistory(args.tournament, args.rows, () => {}, args.state);
    const [select, year] = section.children[0].children[1].children.map(label => label.children[1]);
    const [table, empty, more, status] = section.children.slice(1);
    globalThis.pastChampions = { section, select, year, table, empty, more, status };
  })()`);
  const cells = `table.children[1].children.map(row => row.children[0].text ?? row.children[0].children[0].text)`;
  const search = (school, year) => JSON.parse(onPage(`(() => {
    const { select, year, table, empty, more, status } = pastChampions;
    select.value = ${JSON.stringify(school)};
    year.value = ${JSON.stringify(year)};
    year.listeners.input();
    return JSON.stringify({ seasons: ${cells}, empty: empty.hidden ? '' : empty.text, more: !more.hidden, typed: year.value, status: status.text });
  })()`));
  const shown = () => JSON.parse(run(`(() => { const { select, year, table, status } = pastChampions;
    return JSON.stringify({ school: select.value, year: year.value, seasons: ${cells}, status: status.text, ids: [select.id, year.id],
      statusRole: status.attributes.role, statusClass: status.className, statusHidden: Boolean(status.hidden) }); })()`));
  return { search, shown, filters: JSON.parse(run(`JSON.stringify(pastChampions.section.children[0].children[1].children.map(label =>
    [label.children[0].text, label.children[1].tag, label.children[1].type ?? '', label.children[1].placeholder ?? '']))`)) };
};

test('past champions search by school and by year, together or alone', () => {
  const soccer = JSON.parse(run("JSON.stringify(shoreSportPages['boys-soccer'].tournaments[0])"));
  const page = historyPage(soccer, soccer.history);
  assert.deepEqual(page.filters, [['School', 'select', '', ''], ['Year', 'input', 'search', 'All years']]);
  const all = page.search('', '');
  assert.equal(all.seasons.length, 15, 'a long history still folds to its latest years');
  assert.ok(all.more);
  assert.deepEqual(page.search('', '2023').seasons, ['2023']);
  const nineties = page.search('', '199');
  assert.ok(nineties.seasons.length > 0 && nineties.seasons.every(season => season.startsWith('199')), 'the first digits find a decade');
  assert.equal(nineties.more, false, 'a search shows every year it finds');
  const spaced = page.search('', ' 2 0 2 3 ');
  assert.deepEqual([spaced.seasons, spaced.typed], [['2023'], '2023'], 'only the digits count, and only digits stay in the box');
  assert.equal(page.search('', "'98").typed, '98', 'an apostrophe never takes the place of a digit');
  assert.deepEqual(page.search('christian-brothers-academy', '2023').seasons, ['2023']);
  assert.deepEqual(page.search('christian-brothers-academy', '2025'),
    { seasons: [], empty: 'No finals for C.B.A. in 2025.', more: false, typed: '2025', status: 'No finals for C.B.A. in 2025.' },
    'a name ending in a period ends the sentence once');
  assert.equal(page.search('', '1950').empty, 'No finals in 1950.');
  assert.equal(page.search('', '195').empty, 'No finals in the 1950s.');
  // One or two digits search nothing yet: "98" is not the 9800s.
  for (const typed of ['98', '05', '1']) {
    const partial = page.search('', typed);
    assert.deepEqual([partial.seasons.length, partial.empty, partial.more, partial.status], [15, '', true, ''], typed);
  }
  const cba = page.search('christian-brothers-academy', '');
  assert.ok(cba.seasons.includes('2026') && cba.seasons.includes('2023') && !cba.seasons.includes('2025'));
  assert.match(cba.status, /^\d+ finals for C\.B\.A\.$/, 'a screen reader hears what a search found');
  assert.match(nineties.status, /^\d+ finals in the 1990s\.$/);
  assert.equal(page.search('', '').status, '', 'no search, nothing to announce');
  assert.equal(run("sportYearQuery('20235')"), '2023');
});

test('a late redraw keeps the Past champions search, and its status line is always on the page', () => {
  const soccer = JSON.parse(run("JSON.stringify(shoreSportPages['boys-soccer'].tournaments[0])"));
  const state = {};
  const first = historyPage(soccer, soccer.history, state);
  first.search('christian-brothers-academy', '201');
  assert.equal(state.school, 'christian-brothers-academy', 'the search is kept outside the section');
  // The page rebuilds the section with the same kept state, as startSportPage does after files or edits load.
  const shown = historyPage(soccer, soccer.history, state).shown();
  assert.equal(shown.school, 'christian-brothers-academy');
  assert.equal(shown.year, '201');
  assert.ok(shown.seasons.length > 0 && shown.seasons.every(season => season.startsWith('201')));
  assert.match(shown.status, /^\d+ finals? for C\.B\.A\. in the 2010s\.$/);
  assert.deepEqual(shown.ids, ['sport-history-school', 'sport-history-year'], 'ids let the keyboard come back to the same box');
  assert.deepEqual([shown.statusRole, shown.statusClass, shown.statusHidden], ['status', 'visually-hidden', false]);
  const source = read('js/sport-page.js');
  assert.match(source, /buildHistory\(active, rows, open, searches\.get\(active\.key\), yearHref\)/);
  assert.match(source, /element\.setSelectionRange\(\.\.\.caret\)/, 'the caret comes back too');
});

test('a Most titles tile lists the years won, newest first, instead of "13 titles · 17 finals"', () => {
  const rows = [{ season: '2019', champion: 'manasquan', runnerUp: 'howell' }, { season: '2024', champion: 'howell', coChampion: 'manasquan' },
    { season: '2026', champion: 'manasquan', runnerUp: 'wall' }, { season: '2021', champion: 'wall', runnerUp: 'manasquan' }];
  sandbox.rows = rows;
  assert.deepEqual(JSON.parse(run("JSON.stringify(sportTitleYears(rows, 'manasquan'))")), ['2026', '2024', '2019'], 'a shared title counts');
  const tile = built(`(() => {
    const item = buildTitles(rows, {}).children[1].children[0];
    const [logo, name, number, won] = item.children;
    const [heard, line] = won.children;
    return { name: [name.tag, name.className, name.text], number: [number.className, number.text, number.children[0].text, number.children[0].className],
      won: won.className, heard: [heard.className, heard.text], line: [line.className, line.attributes['aria-hidden']],
      years: line.children.map(part => [part.className, part.text ?? '', Boolean(part.hidden)]) };
  })()`);
  assert.deepEqual(tile.name, ['b', 'sport-titles-name', 'Manasquan']);
  assert.deepEqual(tile.number, ['sport-titles-number', '3', ' titles', 'visually-hidden']);
  assert.deepEqual(tile.heard, ['visually-hidden', 'Won in 2026, 2024 and 2019.'], 'a screen reader hears every year');
  assert.deepEqual(tile.line, ['sport-titles-line', 'true']);
  assert.deepEqual(tile.years, [['sport-titles-year', '2026', false], ['sport-titles-year', '2024', false],
    ['sport-titles-year', '2019', false], ['sport-titles-more', '', true]]);
  assert.doesNotMatch(read('js/sport-page.js'), /' finals'/, 'finals are no longer counted on the tiles');
});

test('the years that do not fit their tile fold into "+9", newest years kept', () => {
  // Each year is 30px wide and the "+" count 20px, 6px apart: four years take 138px.
  const fit = (years, width) => JSON.parse(run(`(() => {
    const part = (className, text) => ({ className, textContent: text, hidden: false });
    const parts = ${JSON.stringify(years)}.map(year => part('sport-titles-year', year));
    const more = part('sport-titles-more', '');
    const shown = () => [...parts, more].filter(item => !item.hidden);
    const line = { clientWidth: ${width}, get scrollWidth() { const list = shown(); return list.reduce((sum, item) => sum + (item === more ? 20 : 30), 0) + 6 * (list.length - 1); },
      querySelectorAll: () => parts, querySelector: () => more };
    sportFitTitleYears({ querySelectorAll: () => [line] });
    return JSON.stringify(shown().map(item => item.textContent));
  })()`));
  const seven = ['2026', '2025', '2024', '2023', '2022', '2021', '2020'];
  assert.deepEqual(fit(seven.slice(0, 3), 150), ['2026', '2025', '2024'], 'all fit, no count');
  assert.deepEqual(fit(seven.slice(0, 4), 138), seven.slice(0, 4), 'exactly full still shows every year');
  assert.deepEqual(fit(seven, 150), ['2026', '2025', '2024', '+4'], 'room is kept for the count');
  assert.deepEqual(fit(seven, 260), seven, 'a wide tile shows them all');
  assert.deepEqual(fit(seven, 40), ['2026', '+6'], 'the newest year always shows');
  const source = read('js/sport-page.js');
  assert.match(source, /panel\.replaceChildren\([\s\S]*?\);\s*sportFitTitleYears\(panel\);/);
  assert.match(source, /new ResizeObserver[\s\S]*?sportFitTitleYears\(panel\)[\s\S]*?\.observe\(panel\)/);
  assert.match(source, /document\.fonts\?\.ready\.then\(\(\) => sportFitTitleYears\(panel\)\)/);
});

test('a co-op name breaks after its slash, and no site script uses a regex lookbehind (Safari before 16.4)', () => {
  const parts = built(`sportBreakable('Brick Township/Memorial').map(part => typeof part === 'string' ? part : part.tag)`);
  assert.deepEqual(parts, ['Brick Township/', 'wbr', 'Memorial']);
  assert.deepEqual(built(`sportBreakable('Manasquan')`), ['Manasquan']);
  assert.deepEqual(built(`sportBreakable('A/B/C').map(part => typeof part === 'string' ? part : part.tag)`), ['A/', 'wbr', 'B/', 'wbr', 'C']);
  const scripts = ['js', 'data'].flatMap(folder => readdirSync(new URL('../' + folder, import.meta.url))
    .filter(name => name.endsWith('.js')).map(name => folder + '/' + name));
  for (const file of scripts) assert.doesNotMatch(read(file), /\(\?<[=!]/, file);
});

test('Most titles cards line up in a row even when one name wraps', () => {
  const css = read('css/sport-page.css');
  assert.match(css, /grid-template-rows: auto 1fr auto;\s*grid-template-areas: "logo number" "name name" "years years";/);
  assert.match(css, /\.sport-titles-name \{ grid-area: name; align-self: start;/);
  assert.match(css, /grid-template-rows: auto auto; grid-template-areas: "logo name number" "logo years years";/, 'phones go back to two rows');
});

test('a screen reader hears each scorebug seed as a seed, not a bare number', () => {
  const rows = built(`(() => {
    const text = part => typeof part === 'string' ? part : (part.text ?? '') + part.children.map(text).join('');
    const bug = sportScorebug({ format: 'final' }, { season: '2026', champion: 'manasquan', championSeed: 4,
      runnerUp: 'toms-river-east', runnerUpSeed: 3, score: '2–1' });
    return bug.children.filter(part => part.className.startsWith('sport-scorebug-team')).map(text);
  })()`);
  assert.deepEqual(rows, ['No. 4 seed Manasquan', 'No. 3 seed Toms River East']);
  const hidden = built(`sportScorebug({ format: 'final' }, { season: '2026', champion: 'manasquan', championSeed: 4, runnerUp: 'neptune', score: '2–1' })
    .children.find(part => part.className.startsWith('sport-scorebug-team')).children[0].children.map(part => part.className ?? 'shown')`);
  assert.deepEqual(hidden, ['visually-hidden', 'shown', 'visually-hidden'], 'only the number shows');
});

test('the tournament switch starts hidden, and a late redraw keeps the keyboard where it was', () => {
  assert.match(read('sport.html'), /<nav class="sport-tabs" id="sport-tabs" aria-label="Tournaments" hidden><\/nav>/);
  assert.match(read('sport.html'), /<div class="actions sport-actions" id="sport-actions" hidden><\/div>/);
  assert.match(read('sport.html'), /<div id="sport-tournament" data-uploaded-files>/, 'the panel is the page, not a tab panel');
  const source = read('js/sport-page.js');
  assert.match(source, /const focused = document\.activeElement\?\.id;[\s\S]*?draw\(\);\s*if \(focused && document\.activeElement === document\.body\) \{\s*const element = document\.getElementById\(focused\);\s*element\?\.focus\(\);/);
});

test('each tournament is its own page, and the switch in the header band links between them', () => {
  sandbox.URL = URL;
  sandbox.location = { href: 'https://example.org/sport.html?sport=boys-soccer&preview=1#coaches-cup' };
  try {
    // The address keeps the sport and the sample bar's settings, and drops an old #key.
    assert.equal(run("sportTournamentHref('coaches-cup')"), 'sport.html?sport=boys-soccer&preview=1&tournament=coaches-cup');
    const nav = built(`(() => {
      const nav = { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, replaceChildren(...parts) { this.children = parts; } };
      const sport = sportPageFor('boys-soccer', shoreConferenceResources.divisionLists, [], shoreSportPages);
      drawSportTabs(nav, sport, sport.tournaments[1]);
      return nav;
    })()`);
    assert.equal(nav.attributes['aria-label'], 'Boys Soccer tournaments');
    assert.deepEqual(nav.children.map(link => [link.tag, link.text, link.href, link.id, link.attributes['aria-current'] ?? null]), [
      ['a', 'Shore Conference Tournament', 'sport.html?sport=boys-soccer&preview=1&tournament=sct', 'sport-tab-sct', null],
      ['a', 'Coaches Cup', 'sport.html?sport=boys-soccer&preview=1&tournament=coaches-cup', 'sport-tab-coaches-cup', 'page']]);
  } finally {
    delete sandbox.URL;
    delete sandbox.location;
  }
  const source = read('js/sport-page.js');
  assert.match(source, /const wanted = params\.get\('tournament'\) \?\? location\.hash\.slice\(1\);/, 'older #key links still open their tournament');
  assert.match(source, /active = sport\.tournaments\.find\(item => item\.key === wanted\) \?\? sport\.tournaments\.find\(item => item\.key === active\.key\)/,
    'a tournament that arrives with uploaded files or staff edits opens when its address asked for it');
  assert.doesNotMatch(source, /role', 'tab'|aria-selected/, 'the switch is links, not in-page tabs');
});

test('a year opens a pop-up only when it has a list the page does not already show', () => {
  const label = (tournament, row) => run(`sportDetailsLabel(${JSON.stringify(tournament)}, ${JSON.stringify(row)})`);
  assert.equal(label({}, { season: '2026', champion: 'manasquan', runnerUp: 'neptune', score: '2–1' }), '', 'a plain final has no pop-up');
  // Individual champions and event winners are on the page itself, year by year (js/sport-years.js).
  assert.equal(label({ honors: 'individuals' }, { champion: 'howell', individuals: [['106', 'A. Wrestler', 'howell']] }), '');
  assert.equal(label({ honors: 'individuals', individualWords: { heading: 'Event winners' } },
    { champion: 'trinity-hall', individuals: [['50 Free', 'A. Swimmer', 'trinity-hall']] }), '');
  assert.equal(label({ honors: 'team' }, { champion: 'howell', team: [['A. Player', 'howell']] }), 'All-tournament team');
  assert.equal(label({ honors: 'mvp' }, { champion: 'howell', mvp: 'A. Player' }), '', 'an MVP already shows in the banner and table');
  assert.equal(label({}, { champion: 'howell', photos: 3 }), 'Photos');
  // Neither the old general button nor the empty photos note is drawn any more (comments may still name them).
  const code = read('js/sport-page.js').split(/\r?\n/).filter(line => !line.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(code, /'Season details'|'No photos yet\.'/);
});

test('a button to an uploaded PDF that was removed does not show', () => {
  const box = vm.createContext({});
  vm.runInContext(read('js/document-archive.js'), box);
  box.ids = new Set(['abc']);
  const exists = href => vm.runInContext(`uploadedDocumentExists(${JSON.stringify(href)}, ids)`, box);
  assert.equal(exists('document.html?doc=abc'), true);
  assert.equal(exists('document.html?doc=gone'), false);
  assert.equal(exists('assets/documents/x.pdf'), true, 'saved files are not checked');
  assert.equal(exists('https://www.trackwrestling.com/x'), true, 'websites are not checked');
  assert.equal(vm.runInContext("uploadedDocumentExists('document.html?doc=gone', undefined)", box), true,
    'if the list could not load, nothing is hidden');
});

test('files find tournaments by the names the conference gave them', () => {
  sandbox.custom = { 'ice-hockey': { tournaments: [
    { key: 'sct', name: 'Handchen Cup', short: 'Handchen Cup', history: [] },
    { key: 'dowd-cup', name: 'Dowd Cup', short: 'Dowd Cup', history: [] },
    { key: 'holiday-classic', name: 'Holiday Classic', short: 'Holiday Classic', history: [] }] } };
  sandbox.files = [
    { title: '2027 Ice Hockey Dowd Cup Bracket', sport: 'Ice Hockey', category: 'Bracket' },
    { title: '2027 Ice Hockey Holiday Classic Regulations', sport: 'Ice Hockey', category: 'Regulations', description: 'Not the Handchen Cup.' },
    { title: '2027 Ice Hockey Bracket', sport: 'Ice Hockey', category: 'Bracket' },
    { title: 'Bracket', sport: 'Ice Hockey', category: 'Bracket', competition: 'Dowd Cup' },
  ];
  const tabs = JSON.parse(run(`JSON.stringify(sportPageFor('ice-hockey', shoreConferenceResources.divisionLists, files, custom)
    .tournaments.map(item => [item.key, item.files.map(file => file.title)]))`));
  assert.deepEqual(tabs, [['sct', ['2027 Ice Hockey Bracket']], ['dowd-cup', ['2027 Ice Hockey Dowd Cup Bracket', 'Bracket']],
    ['holiday-classic', ['2027 Ice Hockey Holiday Classic Regulations']]]);
});

test('a file shared by two tournaments is sorted onto both tabs (a rules file like this one is not shown)', () => {
  const tabs = slug => JSON.parse(run(`JSON.stringify(sportPageFor('${slug}', shoreConferenceResources.divisionLists,
    shorePublicResources.tournaments, shoreSportPages).tournaments.map(item => [item.key, item.files.map(file => file.title)]))`));
  assert.deepEqual(tabs('girls-soccer'), [['sct', ['2026 Soccer Rules and Entry Information']], ['coaches-cup', ['2026 Soccer Rules and Entry Information']]]);
  assert.deepEqual(tabs('boys-soccer'), [['sct', ['2026 Soccer Rules and Entry Information']], ['coaches-cup', ['2026 Soccer Rules and Entry Information']]]);
});
