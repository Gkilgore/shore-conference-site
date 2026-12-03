// Tests the sport pages: the live stage by date, school names under old names, and title counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({});
for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'js/resource-lists.js', 'data/sport-pages.js',
  'js/sport-edits.js', 'js/sport-page.js']) vm.runInContext(read(file), sandbox);
const run = code => vm.runInContext(code, sandbox);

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
  assert.equal(tile('Baseball').page, false);
  // A soccer file with no gender in its title belongs to both soccer teams; a girls' volleyball file only to girls.
  assert.equal(tile('Boys Soccer').files.length, 1);
  assert.equal(tile('Girls Soccer').files.length, 1);
  assert.ok(tile('Girls Volleyball').files.length >= 2);
  assert.equal(tile('Boys Volleyball').files.length, 0);
  assert.equal(tile('Field Hockey').files.length, 3);
  assert.equal(tile('Football'), undefined, 'the conference runs no football tournament');
  assert.ok(tile('Flag Football'));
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
  assert.deepEqual(track.tournaments.map(item => [item.key, item.format, item.history.length]), [['sct', 'points', 0]]);
  assert.equal(page('girls-basketball').tournaments[0].format, 'final');
  assert.equal(page('not-a-sport'), null);
});

test('a points result reads as a team title, with or without points', () => {
  assert.equal(run("sportResultLine({ format: 'points' }, { champion: 'howell', runnerUp: 'jackson-township', score: '212–180' })"),
    'Ahead of Jackson Township, 212–180 points');
  assert.equal(run("sportResultLine({ format: 'points' }, { champion: 'howell', runnerUp: 'jackson-township' })"), 'Ahead of Jackson Township');
  assert.equal(run("sportResultLine({ format: 'final' }, { season: '2026', champion: 'manasquan', runnerUp: 'neptune', score: '50–40' })"),
    'Beat Neptune 50–40 in the 2026 final');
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

test('the bracket button takes a website, a saved PDF, or both', () => {
  const labels = (current, files) => {
    sandbox.args = { current, files };
    return JSON.parse(run(`(() => {
      const made = [];
      const fake = tag => ({ tag, children: [], className: '', append(...parts) { this.children.push(...parts); }, set textContent(v) { this.text = v; } });
      const saved = globalThis.document;
      globalThis.document = { createElement: fake };
      try {
        const list = buildStageLinks(args.current, 'during', args.files);
        return JSON.stringify(list ? list.children.map(item => ({ label: item.children[0].text, href: item.children[0].href,
          newTab: item.children[0].target === '_blank' })) : []);
      } finally { globalThis.document = saved; }
    })()`));
  };
  const pdf = [{ category: 'Bracket', version: '2027', url: 'assets/documents/bracket.pdf' }];
  const site = { season: '2027', links: { bracket: 'https://www.trackwrestling.com/x', bracketLabel: 'Live bracket on TrackWrestling' } };
  assert.deepEqual(labels(site, []), [{ label: 'Live bracket on TrackWrestling', href: 'https://www.trackwrestling.com/x', newTab: true }]);
  assert.deepEqual(labels({ season: '2027' }, pdf), [{ label: 'Bracket', href: 'assets/documents/bracket.pdf', newTab: false }]);
  assert.deepEqual(labels(site, pdf).map(item => item.label), ['Live bracket on TrackWrestling', 'Bracket (PDF)']);
  assert.deepEqual(labels({ season: '2028' }, pdf), [], 'a bracket from another season does not show');
});

test('rules and brackets are buttons only, never a separate list', () => {
  const source = read('js/sport-page.js');
  assert.doesNotMatch(source, /function buildFiles|Brackets and rules/);
  assert.match(source, /regulations: 'Rules and Regulations'/);
  assert.match(source, /after: \[[^\]]*'regulations'/);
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

test('a file shared by two tournaments shows on both tabs', () => {
  const tabs = slug => JSON.parse(run(`JSON.stringify(sportPageFor('${slug}', shoreConferenceResources.divisionLists,
    shorePublicResources.tournaments, shoreSportPages).tournaments.map(item => [item.key, item.files.map(file => file.title)]))`));
  assert.deepEqual(tabs('girls-soccer'), [['sct', ['2026 Soccer Rules and Entry Information']], ['coaches-cup', ['2026 Soccer Rules and Entry Information']]]);
  assert.deepEqual(tabs('boys-soccer'), [['sct', ['2026 Soccer Rules and Entry Information']], ['coaches-cup', ['2026 Soccer Rules and Entry Information']]]);
});
