// Covers school-team creation, duplicate prevention and safe removal in the AD Teams tab.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

class Element {
  constructor(tag = 'div') {
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.classList = { add: name => { this.className = [this.className, name].filter(Boolean).join(' '); } };
  }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  setAttribute(name, value) { this.attributes[name] = value; }
  focus() {}
  querySelectorAll(selector) {
    if (this.id === 'team-form' && selector === '[name="level"]:checked') return this.levels.filter(level => level.checked);
    if (selector === '.team-row') return descendants(this).filter(item => item.className === 'team-row');
    return [];
  }
}

function descendants(element) {
  return element.children.flatMap(child => child instanceof Element ? [child, ...descendants(child)] : []);
}

function mount({ records = [], games = [], groups = [] } = {}) {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    createElement(tag) { return new Element(tag); },
  };
  const form = document.getElementById('team-form');
  form.id = 'team-form';
  form.elements = {
    sport: { value: 'Soccer' },
    gender: { value: 'Girls' },
    season: { value: 'Fall' },
  };
  form.levels = ['Varsity', 'JV', 'Freshman'].map(value => ({ value, checked: false }));
  form.reset = () => {
    form.elements.sport.value = '';
    form.levels.forEach(level => { level.checked = false; });
  };

  const writes = [];
  const addedGames = [];
  const client = {
    from(table) {
      assert.equal(table, 'teams');
      const query = { filters: {}, mode: 'read' };
      query.select = () => query;
      query.eq = (field, value) => { query.filters[field] = value; return query; };
      query.order = () => query;
      query.insert = values => {
        writes.push({ type: 'insert', values });
        records.push(...values.map((value, index) => ({ ...value, id: 'new-' + writes.length + '-' + index })));
        return Promise.resolve({ error: null });
      };
      query.delete = () => { query.mode = 'delete'; return query; };
      query.then = (resolve, reject) => Promise.resolve().then(() => {
        if (query.mode === 'delete') {
          const before = records.length;
          records = records.filter(record => record.id !== query.filters.id || record.school_id !== query.filters.school_id);
          const deleted = before !== records.length ? [{ id: query.filters.id }] : [];
          writes.push({ type: 'delete', filters: query.filters });
          return { data: deleted, error: null };
        }
        return { data: records.filter(record => record.school_id === query.filters.school_id), error: null };
      }).then(resolve, reject);
      return query;
    },
  };
  const context = vm.createContext({ document });
  vm.runInContext(readFileSync(new URL('../js/publication-review.js', import.meta.url), 'utf8'), context);
  vm.runInContext(readFileSync(new URL('../js/staff-teams.js', import.meta.url), 'utf8'), context);
  const controller = context.startStaffTeams(client, {
    currentSchool: () => ({ slug: 'marlboro' }),
    games: () => games,
    groups: () => groups,
    states: () => ({ map: new Map() }),
    links: () => new Map(),
    coaches: () => null,
    schoolName: () => '',
    filterValues: () => ({}),
    openGame() {}, addGame(team) { addedGames.push(team); }, reviewTeam() {}, unpublishTeam() {}, editCoach() {}, addCoach() {},
  });
  return { controller, context, document, form, records: () => records, writes, addedGames,
    status: document.getElementById('teams-status') };
}

function findButton(root, label) {
  return descendants(root).find(item => item.tag === 'button' && item.textContent === label);
}

// The season buttons read "Fall 2026" with "3 teams" under it.
const seasonButton = (app, season) => app.document.getElementById('team-season-tabs').children
  .find(item => item.children[0].textContent.startsWith(season));
function showSeason(app, season) { seasonButton(app, season).onclick(); }
// The team rows on screen (after the column headings): name and game count.
const shownRows = app => app.document.getElementById('team-list').children.slice(1)
  .map(row => row.children[0]).filter(Boolean).map(row => row.children[0].textContent + ' ' + row.children[1].textContent);

test('AD can add multiple levels for one sport and season', async () => {
  const app = mount();
  await app.controller.load();
  app.form.levels[0].checked = true;
  app.form.levels[1].checked = true;
  await app.form.onsubmit({ preventDefault() {} });
  assert.deepEqual(Array.from(app.writes[0].values, team => team.level), ['Varsity', 'JV']);
  assert.ok(app.records().every(team => team.school_id === 'marlboro'));
  assert.equal(app.status.textContent, '2 teams added.');
});

test('AD cannot add a team level twice', async () => {
  const app = mount({ records: [
    { id: 'v1', school_id: 'marlboro', sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' },
  ] });
  await app.controller.load();
  app.form.levels[0].checked = true;
  await app.form.onsubmit({ preventDefault() {} });
  assert.equal(app.writes.length, 0);
  assert.match(app.status.textContent, /already on the team list/i);
});

test('Schedule tab sports come from the loaded school team list', async () => {
  const app = mount({ records: [
    { id: 'soccer-fall', school_id: 'marlboro', sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' },
    { id: 'soccer-spring', school_id: 'marlboro', sport: 'Soccer', gender: 'Boys', level: 'JV', season: 'Spring' },
    { id: 'track', school_id: 'marlboro', sport: 'Track and Field', gender: 'Girls', level: 'Varsity', season: 'Spring' },
  ] });
  assert.equal(app.controller.loadState(), 'loading');
  await app.controller.load();
  assert.equal(app.controller.loadState(), 'ready');
  assert.deepEqual(Array.from(app.controller.sports()), ['Soccer', 'Track and Field']);
});

test('AD must confirm removing an unused team and cannot remove one with games', async () => {
  const unused = mount({ records: [
    { id: 'empty', school_id: 'marlboro', sport: 'Soccer', gender: 'Girls', level: 'JV', season: 'Fall' },
  ] });
  await unused.controller.load();
  showSeason(unused, 'Fall');
  unused.document.getElementById('team-list').children[1].children[0].onclick();
  const remove = findButton(unused.document.getElementById('team-detail'), 'Remove team');
  remove.onclick();
  assert.equal(unused.writes.length, 0);
  await remove.onclick();
  assert.deepEqual(unused.writes.map(write => write.type), ['delete']);
  assert.equal(unused.records().length, 0);

  const withGames = mount({
    records: [{ id: 'active', school_id: 'marlboro', sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' }],
    games: [{ id: 'game-1', team_id: 'active', game_date: '2031-09-01', start_time: '15:00',
      home_away: 'Home', opponent_name: 'Opponent', location: 'Field', status: 'Scheduled',
      teams: { sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' } }],
  });
  await withGames.controller.load();
  showSeason(withGames, 'Fall');
  withGames.document.getElementById('team-list').children[1].children[0].onclick();
  assert.equal(findButton(withGames.document.getElementById('team-detail'), 'Remove team').disabled, true);
  assert.equal(withGames.writes.length, 0);
});

test('a team schedule is always in date order, then start time', async () => {
  const team = { id: 't1', school_id: 'marlboro', sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' };
  const game = (id, game_date, start_time) => ({ id, team_id: 't1', game_date, start_time, teams: team });
  const games = [game('c', '2026-10-02', '16:00:00'), game('a', '2026-09-05', '10:00:00'),
    game('d', '2026-10-02', null), game('b', '2026-10-02', '09:30:00')];
  const order = list => list.map(item => item.id).join(',');
  // Teams built from the saved games.
  const fromGames = mount({ records: [team], games });
  await fromGames.controller.load();
  assert.equal(order(fromGames.controller.all()[0].games), 'a,b,c,d');
  // Teams built from posting records, whose entries come in any order.
  const groups = [{ team_id: 't1', season_year: 2026, sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall',
    games: ['d', 'c', 'b', 'a'].map(id => ({ id, draft: {} })) }];
  const fromGroups = mount({ records: [team], games, groups });
  await fromGroups.controller.load();
  assert.equal(order(fromGroups.controller.all()[0].games), 'a,b,c,d');
});

test('the season on screen starts from today: fall July–November, winter December–February, spring March–June', () => {
  const app = mount();
  const now = (y, m) => { const r = app.context.staffTeamSeasonNow(new Date(y, m - 1, 15)); return r.season + ' ' + r.schoolYear; };
  assert.equal(now(2026, 9), 'Fall 2026');
  assert.equal(now(2026, 12), 'Winter 2026');
  assert.equal(now(2027, 1), 'Winter 2026');
  assert.equal(now(2027, 4), 'Spring 2026');
  assert.equal(now(2027, 7), 'Fall 2027');
});

test('one row per team in the chosen season, and next year shows the same team with that year’s games', async () => {
  const tennis = { id: 'tennis', school_id: 'marlboro', sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall' };
  const hoops = { id: 'hoops', school_id: 'marlboro', sport: 'Basketball', gender: 'Boys', level: 'Varsity', season: 'Winter' };
  const { schoolYear } = staffNow();
  const game = (id, date) => ({ id, team_id: 'tennis', game_date: date, start_time: '15:30:00', home_away: 'Home',
    opponent_name: 'Opponent', status: 'Scheduled', teams: tennis });
  const games = [game('this-year', schoolYear + '-09-10'), game('next-year-1', (schoolYear + 1) + '-09-08'),
    game('next-year-2', (schoolYear + 1) + '-09-15')];
  const groups = [{ team_id: 'tennis', season_year: schoolYear + 1, sport: 'Tennis', gender: 'Girls', level: 'Varsity',
    season: 'Fall', published_at: null, pending_count: 2, games: [] }];
  const app = mount({ records: [tennis, hoops], games, groups });
  await app.controller.load();
  const labels = () => app.document.getElementById('team-season-tabs').children.map(item => item.children[0].textContent);
  assert.deepEqual(labels(), ['Fall ' + schoolYear, 'Winter ' + schoolYear + '–' + String(schoolYear + 1).slice(-2),
    'Spring ' + (schoolYear + 1)]);
  showSeason(app, 'Fall');
  assert.equal(seasonButton(app, 'Fall').attributes['aria-pressed'], 'true');
  assert.deepEqual(shownRows(app), ['Girls Varsity Tennis 1']);
  // Next school year: the same team, its two games, and the not-yet-posted record for that year.
  app.document.getElementById('team-year-next').onclick();
  assert.equal(app.document.getElementById('team-year-label').textContent, (schoolYear + 1) + '–' + String(schoolYear + 2).slice(-2));
  assert.deepEqual(shownRows(app), ['Girls Varsity Tennis 2']);
  const row = app.document.getElementById('team-list').children[1].children[0];
  assert.equal(row.dataset.team, 'tennis|' + (schoolYear + 1), 'the key matches the posting record, so Post schedule finds it');
  row.onclick();
  const detail = descendants(app.document.getElementById('team-detail'));
  assert.ok(detail.some(item => item.id === 'team-title' && item.textContent === 'Girls Varsity Tennis · Fall ' + (schoolYear + 1)));
  assert.ok(findButton(app.document.getElementById('team-detail'), 'Post schedule'));
  // Winter lists only the winter team.
  app.document.getElementById('team-detail').children[0].children[0].onclick();
  showSeason(app, 'Winter');
  assert.deepEqual(shownRows(app), ['Boys Varsity Basketball 0']);
});

test('a season with no teams says so, and Add a team starts in that season', async () => {
  const app = mount({ records: [{ id: 'v', school_id: 'marlboro', sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' }] });
  await app.controller.load();
  showSeason(app, 'Spring');
  assert.match(app.document.getElementById('team-list').children.at(-1).textContent, /No spring teams yet/);
  assert.equal(app.controller.shownSeason(), 'Spring');
  app.form.elements.season.value = 'Spring';
  app.form.levels[0].checked = true;
  await app.form.onsubmit({ preventDefault() {} });
  assert.deepEqual(shownRows(app), ['Girls Varsity Soccer 0']);
});

function staffNow() {
  const date = new Date(), year = date.getFullYear(), month = date.getMonth() + 1;
  return { schoolYear: month >= 7 ? year : year - 1 };
}
