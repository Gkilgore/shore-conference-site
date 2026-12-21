// Tests the conference office's published sport page changes: what is kept, what is dropped, and how they replace
// the built-in history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({});
for (const file of ['data/school-directory.js', 'data/sport-pages.js', 'js/sport-edits.js']) vm.runInContext(read(file), sandbox);
const run = code => vm.runInContext(code, sandbox);
const clean = content => JSON.parse(run(`JSON.stringify(cleanSportEdits(${JSON.stringify(content)}))`));

const edited = {
  sports: {
    'boys-wrestling': {
      tournaments: [{
        key: 'sct', name: 'Shore Conference Tournament', short: 'SCT', honors: 'individuals', format: 'final',
        current: { season: '2028', start: '2028-01-14', end: '2028-01-15', site: '  Lakewood   High School ',
          links: { regulations: 'document.html?doc=abc-123', bracket: 'https://www.trackwrestling.com/x', bracketLabel: 'Live bracket on TrackWrestling' } },
        history: [
          { season: '2027', champion: 'howell', individuals: [['106', 'A Wrestler', 'howell'], ['113', 'B Wrestler', 'Jackson Memorial', '', 'Meet record']] },
          { season: '2026', champion: 'howell' },
          { season: '2026', champion: 'brick-memorial' },
          { season: '2021', note: 'No tournament (COVID-19)' },
          { season: 'bad', champion: 'howell' },
          { season: '2020' },
        ],
      }],
    },
  },
};

test('office changes keep the fields the page uses, trimmed and in order', () => {
  const sport = clean(edited)['boys-wrestling'];
  const tournament = sport.tournaments[0];
  assert.equal(tournament.current.site, 'Lakewood High School');
  assert.equal(tournament.current.links.regulations, 'document.html?doc=abc-123');
  assert.equal(tournament.current.links.bracketLabel, 'Live bracket on TrackWrestling');
  assert.deepEqual(tournament.history.map(row => row.season), ['2027', '2026', '2021']);
  assert.equal(tournament.history[1].champion, 'howell', 'the first of two rows for one year is kept');
  assert.deepEqual(tournament.history[0].individuals[1], ['113', 'B Wrestler', 'Jackson Memorial', null, 'Meet record']);
});

test('unsafe links and malformed content are dropped', () => {
  const content = JSON.parse(JSON.stringify(edited));
  content.sports['boys-wrestling'].tournaments[0].current.links = { regulations: 'javascript:alert(1)', bracket: '//evil.example/x' };
  const links = clean(content)['boys-wrestling'].tournaments[0].current.links;
  assert.equal(links, undefined);
  assert.deepEqual(clean({ sports: [] }), {});
  assert.deepEqual(clean({ sports: { 'Bad Slug!': edited.sports['boys-wrestling'] } }), {});
  assert.deepEqual(clean({ sports: { 'boys-wrestling': { tournaments: [{ key: 'sct' }] } } }), {}, 'a tournament needs a name');
});

test('published changes replace a sport and keep its built-in name and season', () => {
  const pages = JSON.parse(run('JSON.stringify(shoreSportPages)'));
  sandbox.pages = pages;
  const changed = run(`applySportEdits(pages, ${JSON.stringify(edited)})`);
  assert.equal(changed, 1);
  assert.equal(pages['boys-wrestling'].name, 'Boys Wrestling');
  assert.equal(pages['boys-wrestling'].season, 'Winter');
  assert.equal(pages['boys-wrestling'].tournaments[0].current.season, '2028');
  assert.ok(pages['boys-basketball'].tournaments[0].history.length > 90, 'other sports are untouched');
});

test('a sport with no built-in page can be added by the office', () => {
  const pages = {};
  sandbox.pages = pages;
  run(`applySportEdits(pages, { sports: { baseball: { name: 'Baseball', season: 'Spring',
    tournaments: [{ key: 'sct', name: 'Shore Conference Tournament', short: 'SCT', history: [{ season: '2026', champion: 'manasquan' }] }] } } })`);
  assert.equal(run('pages.baseball.tournaments[0].history[0].champion'), 'manasquan');
});

test('a past year keeps its own links, and unsafe ones are dropped', () => {
  const row = links => clean({ sports: { 'girls-soccer': { tournaments: [{ key: 'sct', name: 'SCT', history: [{ season: '2026', champion: 'trinity-hall', links }] }] } } })
    ['girls-soccer'].tournaments[0].history[0].links;
  assert.deepEqual(row({ bracket: 'https://highschoolsports.nj.com/x', bracketLabel: 'Bracket on NJ.com' }),
    { bracket: 'https://highschoolsports.nj.com/x', bracketLabel: 'Bracket on NJ.com' });
  assert.equal(row({ bracket: 'javascript:alert(1)' }), undefined);
});

test('office changes keep golf\'s score and course words, a tie for second and the course', () => {
  const golf = clean({ sports: { 'boys-golf': { tournaments: [{ key: 'sct', name: 'Shore Conference Tournament', format: 'points',
    scoreLabel: 'Team score', scoreUnit: 'strokes', siteLabel: 'Course', singleEvent: true, individualWords: { heading: 'Medalist', headingMany: 'Medalists' },
    history: [{ season: '2026', champion: 'christian-brothers-academy', runnerUp: 'ranney-school', coRunnerUp: 'wall-township',
      score: '312–318', site: ' Charleston  Springs ' }] }] } } })['boys-golf'].tournaments[0];
  assert.equal(golf.scoreLabel, 'Team score');
  assert.equal(golf.scoreUnit, 'strokes');
  assert.equal(golf.siteLabel, 'Course');
  assert.equal(golf.singleEvent, true);
  assert.equal(golf.individualWords.headingMany, 'Medalists');
  assert.equal(golf.history[0].coRunnerUp, 'wall-township');
  assert.equal(golf.history[0].site, 'Charleston Springs');
});
