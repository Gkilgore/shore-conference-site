// Tests the one-time PDF copy on the Subscribe page: the rows it prints, its file name, and the button wiring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({});
vm.runInContext(read('js/schedule-pdf.js'), sandbox);
const run = code => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', sandbox));

test('a school PDF lists every game in date and time order, with Home/Away and Eastern times as written', () => {
  const schedule = { scope: 'school', name: 'Shore Regional', events: [
    { title: 'Girls Varsity Basketball vs. Holmdel', start: '2026-12-08T18:30:00', location: 'Shore Regional High School', home_away: 'Home' },
    { title: 'Boys Varsity Basketball at Keyport', start: '2026-12-08T16:00:00', location: 'Keyport High School', home_away: 'Away' },
    { title: 'Coed Varsity Swimming vs. Long Branch', start: '2027-01-04', location: '', home_away: 'Home' },
    { title: 'Old slot', start: '2026-12-01T16:00:00', moved_to: { start: '2026-12-08T16:00:00' } },
    { title: 'Noon game', start: '2026-12-09T12:05:00' },
    { title: 'No date', start: '' },
  ] };
  assert.deepEqual(run(`schedulePdfTable(${JSON.stringify(schedule)})`), {
    head: ['Date', 'Time', 'Home/Away', 'Game', 'Location'],
    body: [
      ['Tue, Dec 8, 2026', '4:00 PM', 'Away', 'Boys Varsity Basketball at Keyport', 'Keyport High School'],
      ['Tue, Dec 8, 2026', '6:30 PM', 'Home', 'Girls Varsity Basketball vs. Holmdel', 'Shore Regional High School'],
      ['Wed, Dec 9, 2026', '12:05 PM', '', 'Noon game', ''],
      ['Mon, Jan 4, 2027', 'TBA', 'Home', 'Coed Varsity Swimming vs. Long Branch', ''],
    ],
  });
  assert.deepEqual(run('schedulePdfTable({})').body, []);
});

test('a conference PDF reads Home/Away from the chosen school, and leaves it out when no school is chosen', () => {
  const schedule = { scope: 'conference', name: 'Shore Conference', events: [
    { title: 'Girls Varsity Soccer · Holmdel at Marlboro', start: '2026-10-01T16:00:00', schools: ['marlboro', 'holmdel'], home_away: 'Home' },
    { title: 'Boys Varsity Soccer · Marlboro at Colts Neck', start: '2026-10-02T16:00:00', schools: ['colts-neck', 'marlboro'], home_away: 'Home' },
  ] };
  const table = school => run(`schedulePdfTable(${JSON.stringify(schedule)}, ${JSON.stringify(school)})`);
  assert.deepEqual(table('marlboro').body.map(row => row[2]), ['Home', 'Away']);
  assert.deepEqual(table('').head, ['Date', 'Time', 'Game', 'Location']);
});

test('the PDF keeps only the chosen team, even when the calendar service sent every game', () => {
  const games = [['Basketball', 'Girls', 'Varsity'], ['Basketball', 'Girls', 'JV'], ['Swimming', 'Girls', 'Varsity'], ['Basketball', 'Boys', 'Varsity']]
    .map(([sport, gender, level], index) => ({ title: [gender, level, sport].join(' ') + ' vs. Holmdel', start: '2026-12-1' + index + 'T16:00:00',
      location: 'Shore Regional High School', home_away: 'Home', schools: ['shore-regional', 'holmdel'], sport, gender, level }));
  const schedule = { scope: 'school', name: 'Shore Regional · Girls', events: games };
  assert.equal(run(`schedulePdfTable(${JSON.stringify(schedule)}, '', { level: 'All' })`).body.length, 4);
  const combined = { ...games[0], gender: 'Boys & Girls', genders: ['Boys', 'Girls'] };
  for (const gender of ['Boys', 'Girls', 'Coed']) {
    const result = run(`schedulePdfMatches(${JSON.stringify(combined)}, { gender: '${gender}' })`);
    assert.equal(result, gender !== 'Coed');
  }
  const filters = { school: 'shore-regional', gender: 'Girls', level: 'Varsity', sport: 'Basketball' };
  assert.deepEqual(run(`schedulePdfTable(${JSON.stringify(schedule)}, 'shore-regional', ${JSON.stringify(filters)})`).body.map(row => row[3]),
    ['Girls Varsity Basketball vs. Holmdel']);
  assert.equal(run(`schedulePdfTable(${JSON.stringify(schedule)}, '', { search: 'swimming' })`).body.length, 1);
  assert.equal(run(`schedulePdfTable(${JSON.stringify(schedule)})`).body.length, 4, 'no choices, every game');
  assert.equal(run(`schedulePdfHeading(${JSON.stringify(schedule)}, ${JSON.stringify(filters)}, 'Shore Regional')`),
    'Shore Regional · Girls · Varsity · Basketball');
  assert.equal(run(`schedulePdfHeading({ scope: 'conference', name: 'Shore Conference' }, { level: 'JV' })`), 'Shore Conference · JV');
});

test('a sport matches however the school typed it, and the repeated team word is dropped from the game', () => {
  const schedule = { scope: 'school', name: 'Shore Regional', events: [
    { title: 'Boys Varsity Boys Basketball vs. Holmdel', start: '2026-12-12T16:00:00', schools: ['shore-regional'], sport: 'Boys Basketball', gender: 'Boys', level: 'Varsity' },
    { title: 'Girls Varsity Basketball vs. Holmdel', start: '2026-12-13T16:00:00', schools: ['shore-regional'], sport: 'basketball ', gender: 'Girls', level: 'Varsity' },
    { title: 'Girls Varsity Swimming vs. Holmdel', start: '2026-12-14T16:00:00', schools: ['shore-regional'], sport: 'Swimming', gender: 'Girls', level: 'Varsity' },
  ] };
  const games = filters => run(`schedulePdfTable(${JSON.stringify(schedule)}, '', ${JSON.stringify(filters)})`).body.map(row => row[3]);
  assert.deepEqual(games({ sport: 'Basketball' }), ['Boys Varsity Basketball vs. Holmdel', 'Girls Varsity Basketball vs. Holmdel']);
  assert.deepEqual(games({ sport: 'Basketball', gender: 'Boys' }), ['Boys Varsity Basketball vs. Holmdel']);
  assert.deepEqual(games({ sport: 'Boys Basketball' }), ['Boys Varsity Basketball vs. Holmdel', 'Girls Varsity Basketball vs. Holmdel']);
});

test('the file is named after the calendar', () => {
  assert.equal(run(`schedulePdfFileName({ name: 'Shore Regional · Girls Basketball' })`), 'shore-regional-girls-basketball-schedule.pdf');
  assert.equal(run('schedulePdfFileName({})'), 'shore-conference-schedule.pdf');
});

test('the one-time copy is a PDF button, and the PDF tool is pinned and checked', () => {
  const page = read('subscribe.html');
  assert.match(page, /<button id="download-calendar" class="button secondary" type="button">Download PDF<span class="visually-hidden"> \(opens in a new tab\)<\/span><\/button>/);
  assert.doesNotMatch(page, /\.ics file/);
  assert.ok(page.indexOf('js/schedule-pdf.js') < page.indexOf('js/subscribe.js'));
  const source = read('js/schedule-pdf.js');
  for (const [, version, hash] of source.matchAll(/npm\/(jspdf(?:-autotable)?@\d+\.\d+\.\d+)[^']*', '(sha384-[A-Za-z0-9+/=]+)'/g)) {
    assert.ok(version && hash.length > 70, version);
  }
  assert.equal([...source.matchAll(/sha384-/g)].length, 2);
  const subscribe = read('js/subscribe.js');
  // The new tab is opened before any waiting, so browsers allow it.
  assert.ok(subscribe.indexOf('openSchedulePdfTab()') < subscribe.indexOf('await downloadSchedulePdf'));
  assert.match(subscribe, /downloadSchedulePdf\(shown, \{ tab, filters: \{ school: chosen, \.\.\.shown\.choice \}/);
});

test('with a school chosen, the Subscribe page offers that school’s own teams instead of sport, boys or girls, and level', () => {
  const page = read('subscribe.html');
  assert.match(page, /id="subscription-team-label">Team<select name="team">/);
  for (const name of ['sport', 'gender', 'level']) assert.match(page, new RegExp('id="subscription-' + name + '-label" hidden'));
  assert.doesNotMatch(page, /name="search"/);
  const subscribe = read('js/subscribe.js');
  // The team list comes from the teams the school posted, and a team sends back exactly what the school saved.
  assert.match(subscribe, /loaded\.seasons/);
  assert.match(subscribe, /JSON\.stringify\(\[team\.sport, team\.gender, team\.level\]\)/);
});

