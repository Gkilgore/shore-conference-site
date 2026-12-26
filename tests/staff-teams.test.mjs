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
  addEventListener(name, callback) { this['on' + name] = callback; }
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

// years: the yearly team lists ({ team_id, season_year } rows). Leave it out for a database without them.
// starts: seasons already started, as "Fall|2026"; by default every season and year in years.
function mount({ records = [], games = [], groups = [], years = null, starts = null, pending = new Map(), assignments = [], links = [], followers = [] } = {}) {
  const started = new Set(starts ?? (years ?? []).map(row => records.find(team => team.id === row.team_id)?.season + '|' + row.season_year));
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
    sport: Object.assign(new Element('select'), { value: 'Soccer' }),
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
  const openedAssignments = [];
  const finished = [];
  const seasonPosts = [];
  let seasonOffered = 1;
  const rpcs = [];
  const client = {
    async rpc(name, args) {
      rpcs.push({ name, args });
      assert.equal(name, 'start_team_season');
      const season = records.filter(team => team.season === args.p_season).map(team => team.id);
      const key = args.p_season + '|' + args.p_year;
      if (started.has(key)) return { data: 0 };
      started.add(key);
      const copied = years.filter(row => season.includes(row.team_id) && row.season_year === args.p_year - 1 &&
        !years.some(item => item.team_id === row.team_id && item.season_year === args.p_year))
        .map(row => ({ team_id: row.team_id, season_year: args.p_year }));
      years.push(...copied);
      return { data: copied.length };
    },
    from(table) {
      if (table === 'team_seasons') return seasonsTable();
      assert.equal(table, 'teams');
      const query = { filters: {}, mode: 'read' };
      query.select = () => query;
      query.eq = (field, value) => { query.filters[field] = value; return query; };
      query.order = () => query;
      query.insert = values => {
        writes.push({ type: 'insert', values });
        const added = values.map((value, index) => ({ ...value, id: 'new-' + writes.length + '-' + index }));
        records.push(...added);
        const done = Promise.resolve({ error: null });
        done.select = () => Promise.resolve({ data: added.map(team => ({ id: team.id })), error: null });
        return done;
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
  // The yearly lists: read, add and remove, with the database's rule that a year with games keeps its team.
  function seasonsTable() {
    const query = { filters: {}, mode: 'read' };
    query.select = () => query;
    query.eq = (field, value) => { query.filters[field] = value; return query; };
    query.insert = rows => {
      writes.push({ type: 'add-year', rows });
      years.push(...rows.map(({ team_id, season_year }) => ({ team_id, season_year })));
      return Promise.resolve({ error: null });
    };
    query.delete = () => { query.mode = 'delete'; return query; };
    query.then = (resolve, reject) => Promise.resolve().then(() => {
      if (!years) return { data: null, error: { code: '42P01' } };
      if (query.mode === 'delete') {
        const { team_id, season_year } = query.filters;
        const team = records.find(item => item.id === team_id);
        const busy = games.some(game => game.team_id === team_id &&
          context.staffTeamGameYear(team.season, game.game_date) === season_year);
        const gone = busy ? [] : years.filter(row => row.team_id === team_id && row.season_year === season_year);
        years = years.filter(row => !gone.includes(row));
        writes.push({ type: 'remove-year', filters: query.filters });
        return { data: gone.map(row => ({ team_id: row.team_id })), error: null };
      }
      return { data: years.map(row => ({ ...row })), error: null };
    }).then(resolve, reject);
    return query;
  }
  const context = vm.createContext({ document });
  vm.runInContext(readFileSync(new URL('../data/team-sports.js', import.meta.url), 'utf8'), context);
  vm.runInContext(readFileSync(new URL('../js/publication-review.js', import.meta.url), 'utf8'), context);
  vm.runInContext(readFileSync(new URL('../js/staff-assignment-bulk.js', import.meta.url), 'utf8'), context);
  vm.runInContext(readFileSync(new URL('../js/staff-teams.js', import.meta.url), 'utf8'), context);
  // A Map from the page's own context, as the match check makes it.
  const checked = vm.runInContext('new Map(' + JSON.stringify(links) + ')', context);
  const controller = context.startStaffTeams(client, {
    currentSchool: () => ({ slug: 'marlboro' }),
    assignments: () => assignments,
    openAssignment: row => openedAssignments.push(row),
    homeVenues: () => ['Marlboro Gym'],
    venuesFor: slug => ({ 'colts-neck': ['Colts Neck Gym'], holmdel: ['Holmdel Gym', 'Holmdel Aux Gym'] })[slug] ?? [],
    async finishAssignments(rows, posting) { finished.push({ rows: JSON.parse(JSON.stringify(rows)), posting }); return { failed: [] }; },
    games: () => games,
    groups: () => groups,
    states: () => ({ map: pending }),
    links: () => checked,
    followsSchedules: slug => followers.includes(slug),
    coaches: () => null,
    schoolName: () => '',
    filterValues: () => ({}),
    openGame() {}, addGame(team) { addedGames.push(team); }, reviewTeam() {}, unpublishTeam() {}, editCoach() {}, addCoach() {},
    async postSeason(...args) { seasonPosts.push(args); return seasonOffered; },
  });
  return { controller, context, document, form, records: () => records, years: () => years, rpcs, writes, addedGames, seasonPosts, openedAssignments, finished,
    offer: count => { seasonOffered = count; },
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

// Yearly team lists: each year runs its own set of teams, started from last year's.
function yearlySchool() {
  const { schoolYear } = staffNow();
  const team = (id, level) => ({ id, school_id: 'marlboro', sport: 'Soccer', gender: 'Boys', level, season: 'Fall' });
  const records = [team('varsity', 'Varsity'), team('freshman', 'Freshman')];
  const years = [{ team_id: 'varsity', season_year: schoolYear }, { team_id: 'freshman', season_year: schoolYear }];
  return { schoolYear, records, years };
}
const plain = value => JSON.parse(JSON.stringify(value));
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const teamPage = app => app.document.getElementById('team-detail');
const openRow = (app, name) => app.document.getElementById('team-list').children.slice(1)
  .find(row => row.children[0]?.children[0]?.textContent === name).children[0].onclick();

test('next year starts with last year’s teams, and a team can leave one year without touching the other', async () => {
  const { schoolYear, records, years } = yearlySchool();
  const app = mount({ records, years });
  await app.controller.load();
  showSeason(app, 'Fall');
  assert.deepEqual(shownRows(app), ['Boys Varsity Soccer 0', 'Boys Freshman Soccer 0']);
  assert.equal(app.rpcs.length, 0, 'nothing to copy into this year: last year had no teams');
  app.document.getElementById('team-year-next').onclick();
  await settle(); await settle();
  assert.deepEqual(plain(app.rpcs.map(call => call.args)), [{ p_school: 'marlboro', p_season: 'Fall', p_year: schoolYear + 1 }]);
  assert.match(app.status.textContent, new RegExp('Started ' + (schoolYear + 1) + '–\\d{2} with last year’s teams \\(Fall 2\\)\\. Remove any'));
  assert.deepEqual(shownRows(app), ['Boys Varsity Soccer 0', 'Boys Freshman Soccer 0']);
  // No freshman team next fall.
  openRow(app, 'Boys Freshman Soccer');
  const remove = findButton(teamPage(app), 'Remove from Fall ' + (schoolYear + 1));
  assert.ok(remove);
  remove.onclick();
  assert.equal(remove.textContent, 'Confirm removal');
  await remove.onclick();
  assert.deepEqual(shownRows(app), ['Boys Varsity Soccer 0']);
  assert.match(app.status.textContent, /taken off Fall .*Other years are unchanged/);
  assert.ok(app.records().some(team => team.id === 'freshman'), 'the team record stays for the year it ran');
  app.document.getElementById('team-year-prev').onclick();
  assert.deepEqual(shownRows(app), ['Boys Varsity Soccer 0', 'Boys Freshman Soccer 0']);
  // Back to next year: started already, so the removed freshman team is not copied back.
  app.document.getElementById('team-year-next').onclick();
  await settle();
  assert.deepEqual(shownRows(app), ['Boys Varsity Soccer 0']);
});

test('a team with a game saved early in a new year does not stop the rest of last year’s teams coming over', async () => {
  const { schoolYear, records, years } = yearlySchool();
  const tennis = { id: 'tennis', school_id: 'marlboro', sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall' };
  records.push(tennis);
  years.push({ team_id: 'tennis', season_year: schoolYear }, { team_id: 'tennis', season_year: schoolYear + 1 });
  const games = [{ id: 'g', team_id: 'tennis', game_date: (schoolYear + 1) + '-09-10', start_time: '15:30:00', home_away: 'Home',
    opponent_name: 'Opponent', location: 'Courts', status: 'Scheduled', teams: tennis }];
  const app = mount({ records, years, games, starts: ['Fall|' + schoolYear] });
  await app.controller.load();
  showSeason(app, 'Fall');
  app.document.getElementById('team-year-next').onclick();
  await settle(); await settle();
  assert.deepEqual(shownRows(app), ['Boys Varsity Soccer 0', 'Boys Freshman Soccer 0', 'Girls Varsity Tennis 1']);
  assert.match(app.status.textContent, /with last year’s teams \(Fall 2\)/);
});

test('a team with games that year cannot leave that year', async () => {
  const { schoolYear, records, years } = yearlySchool();
  const games = [{ id: 'g1', team_id: 'freshman', game_date: schoolYear + '-09-20', start_time: '15:30:00', home_away: 'Away',
    opponent_name: 'Opponent', location: 'Field', status: 'Scheduled', teams: records[1] }];
  const app = mount({ records, years, games });
  await app.controller.load();
  showSeason(app, 'Fall');
  openRow(app, 'Boys Freshman Soccer');
  assert.equal(findButton(teamPage(app), 'Remove from Fall ' + schoolYear).disabled, true);
  assert.ok(descendants(teamPage(app)).some(item => /games, conference assignments or a posted schedule in Fall \d{4}/.test(item.textContent ?? '')));
});

test('adding a team the school already has puts it back on that year, without a new team record', async () => {
  const { schoolYear, records, years } = yearlySchool();
  years.push({ team_id: 'varsity', season_year: schoolYear + 1 });
  const app = mount({ records, years, starts: ['Fall|' + schoolYear, 'Fall|' + (schoolYear + 1)] });
  await app.controller.load();
  showSeason(app, 'Fall');
  app.document.getElementById('team-year-next').onclick();
  await settle();
  assert.deepEqual(shownRows(app), ['Boys Varsity Soccer 0']);
  assert.equal(app.rpcs.length, 1);
  assert.equal(app.status.textContent, '', 'a season already started is not copied again, so the freshman team stays off');
  Object.assign(app.form.elements, { sport: { value: 'Soccer' }, gender: { value: 'Boys' }, season: { value: 'Fall' } });
  app.form.levels[2].checked = true;
  await app.form.onsubmit({ preventDefault() {} });
  assert.deepEqual(app.writes.map(write => write.type), ['add-year']);
  assert.deepEqual(plain(app.writes[0].rows), [{ school_id: 'marlboro', team_id: 'freshman', season_year: schoolYear + 1 }]);
  assert.equal(app.status.textContent, 'Team added to Fall ' + (schoolYear + 1) + '.');
  assert.deepEqual(shownRows(app), ['Boys Varsity Soccer 0', 'Boys Freshman Soccer 0']);
  // The same team again for the same year is refused.
  app.form.elements.sport.value = 'Soccer';
  app.form.levels[2].checked = true;
  await app.form.onsubmit({ preventDefault() {} });
  assert.match(app.status.textContent, /Already on the team list for Fall/);
  assert.equal(app.writes.length, 1);
});

test('a brand-new team is created and put on the year on screen only', async () => {
  const { schoolYear, records, years } = yearlySchool();
  const app = mount({ records, years });
  await app.controller.load();
  showSeason(app, 'Fall');
  Object.assign(app.form.elements, { sport: { value: 'Tennis' }, gender: { value: 'Girls' }, season: { value: 'Fall' } });
  app.form.levels[0].checked = true;
  await app.form.onsubmit({ preventDefault() {} });
  assert.deepEqual(app.writes.map(write => write.type), ['insert', 'add-year']);
  assert.equal(app.writes[1].rows[0].season_year, schoolYear);
  assert.ok(shownRows(app).includes('Girls Varsity Tennis 0'));
});

test('past years are never filled in, and taking a team off its only year removes the team', async () => {
  const { schoolYear, records, years } = yearlySchool();
  const app = mount({ records, years });
  await app.controller.load();
  showSeason(app, 'Fall');
  app.document.getElementById('team-year-prev').onclick();
  await settle();
  assert.ok(app.rpcs.every(call => call.args.p_year >= schoolYear), 'a past year is never started');
  assert.match(app.document.getElementById('team-list').children.at(-1).textContent, /No fall teams yet/);
  app.document.getElementById('team-year-next').onclick();
  openRow(app, 'Boys Freshman Soccer');
  const remove = findButton(teamPage(app), 'Remove from Fall ' + schoolYear);
  remove.onclick(); await remove.onclick();
  assert.ok(!app.records().some(team => team.id === 'freshman'), 'no year, game or posting left, so the team record goes');
  assert.deepEqual(shownRows(app), ['Boys Varsity Soccer 0']);
});

test('Post season shows on the season list when teams have games not yet public, and asks for that season', async () => {
  const { schoolYear } = staffNow();
  const team = (id, level) => ({ id, school_id: 'marlboro', sport: 'Soccer', gender: 'Girls', level, season: 'Fall' });
  const records = [team('v', 'Varsity'), team('jv', 'JV'), team('f', 'Freshman')];
  const group = (id, published, pending) => ({ team_id: id, season_year: schoolYear, season: 'Fall', sport: 'Soccer', gender: 'Girls',
    level: 'Varsity', published_at: published ? '2026-09-01T12:00:00Z' : null, pending_count: pending, games: [] });
  const groups = [group('v', true, 0), group('jv', false, 1), group('f', true, 2)];
  const app = mount({ records, groups });
  await app.controller.load();
  showSeason(app, 'Fall');
  const button = app.document.getElementById('team-post-season');
  assert.equal(button.hidden, false);
  assert.equal(button.textContent, 'Post Fall ' + schoolYear + ' (2 teams)');
  await button.onclick();
  assert.deepEqual(plain(app.seasonPosts), [['Fall', schoolYear, 'Fall ' + schoolYear]]);
  // A team page has its own Post schedule; the season button is for the list.
  app.document.getElementById('team-list').children[1].children[0].onclick();
  assert.equal(button.hidden, true);
  // Nothing left to post when the review finds the season already public.
  app.offer(0);
  app.document.getElementById('team-detail').children[0].children[0].onclick();
  await button.onclick();
  assert.match(app.status.textContent, /Everything in Fall \d{4} is already posted/);
});

test('opening My Teams for unposted games shows their season, and the team itself when only one is waiting', async () => {
  const { schoolYear } = staffNow();
  const records = [{ id: 'a', school_id: 'marlboro', sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' },
    { id: 'b', school_id: 'marlboro', sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall' }];
  const group = (team, year) => ({ team_id: team.id, season_year: year, ...team, published_at: null, pending_count: 1, games: [] });
  const groups = [group(records[0], schoolYear + 1)];
  const app = mount({ records, groups });
  await app.controller.load();
  assert.equal(app.controller.openForUnposted(), true);
  app.controller.render();
  assert.equal(app.document.getElementById('team-year-label').textContent, (schoolYear + 1) + '–' + String(schoolYear + 2).slice(-2));
  assert.equal(app.document.getElementById('team-detail').hidden, false);
  groups.push(group(records[1], schoolYear + 1));
  app.controller.openForUnposted();
  app.controller.render();
  assert.equal(app.document.getElementById('team-detail').hidden, true);
  const fall = descendants(app.document.getElementById('team-season-tabs')).find(item => item.tag === 'small');
  assert.equal(fall.textContent, '2 teams · 2 to post');
  groups.length = 0;
  assert.equal(app.controller.openForUnposted(), false);
});

test('Post season stays hidden when every team in the season is posted, or has no posting record', async () => {
  const { schoolYear } = staffNow();
  const records = [{ id: 'v', school_id: 'marlboro', sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' },
    { id: 'n', school_id: 'marlboro', sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall' }];
  const groups = [{ team_id: 'v', season_year: schoolYear, season: 'Fall', published_at: '2026-09-01T12:00:00Z', pending_count: 0, games: [] }];
  const app = mount({ records, groups });
  await app.controller.load();
  showSeason(app, 'Fall');
  assert.equal(app.document.getElementById('team-post-season').hidden, true);
});

// The team page says once whether the season is posted, instead of tagging every game.
function seasonTeam(published, pendingCount) {
  const { schoolYear } = staffNow();
  const team = { id: 'gvs', school_id: 'shore-regional', sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' };
  const games = ['09-02', '09-10', '09-14'].map((day, index) => ({ id: 'g' + index, team_id: 'gvs', game_date: schoolYear + '-' + day,
    start_time: '15:45:00', home_away: index % 2 ? 'Home' : 'Away', opponent_name: 'Opponent ' + index, location: 'Field',
    status: 'Scheduled', game_type: 'Game', teams: team }));
  const groups = [{ team_id: 'gvs', season_year: schoolYear, season: 'Fall', sport: 'Soccer', gender: 'Girls', level: 'Varsity',
    published_at: published ? '2026-08-01T12:00:00Z' : null, pending_count: pendingCount, games: [] }];
  return { schoolYear, team, games, groups };
}
// All text in an element, including plain strings appended beside child elements.
const textOf = element => (element.textContent ?? '') + ' ' + element.children.map(child => typeof child === 'string' ? child : textOf(child)).join(' ');
const pageText = app => textOf(teamPage(app));
const pageTags = app => descendants(teamPage(app)).filter(item => /staff-tag/.test(item.className ?? '')).map(item => item.textContent);

test('an unposted season shows one banner with Post schedule, and no tag on each game', async () => {
  const { schoolYear, team, games, groups } = seasonTeam(false, 3);
  const app = mount({ records: [team], games, groups, pending: new Map(games.map(game => [game.id, 'Draft'])) });
  await app.controller.load();
  showSeason(app, 'Fall');
  openRow(app, 'Girls Varsity Soccer');
  const banner = descendants(teamPage(app)).find(item => /team-post-banner/.test(item.className ?? ''));
  assert.ok(banner);
  assert.match(textOf(banner), new RegExp('Fall ' + schoolYear + ' isn’t posted yet\\.'));
  assert.match(textOf(banner), /Families can’t see these 3 games\./);
  assert.ok(findButton(banner, 'Post schedule'));
  assert.deepEqual(pageTags(app), [], 'no Not posted tag on each game');
  assert.equal(findButton(teamPage(app), 'Take down…'), undefined);
});

test('a posted season with a few edits names how many, and marks only those games', async () => {
  const { team, games, groups } = seasonTeam(true, 2);
  const app = mount({ records: [team], games, groups, pending: new Map([['g0', 'Changed'], ['g2', 'Draft']]) });
  await app.controller.load();
  showSeason(app, 'Fall');
  openRow(app, 'Girls Varsity Soccer');
  assert.match(pageText(app), /2 changes aren’t posted yet\./);
  assert.ok(findButton(teamPage(app), 'Post changes'));
  assert.deepEqual(plain(pageTags(app)), ['Changed', 'New']);
  assert.ok(findButton(teamPage(app), 'Take down…'));
});

test('a posted season shows a quiet Posted line and no banner', async () => {
  const { team, games, groups } = seasonTeam(true, 0);
  const app = mount({ records: [team], games, groups });
  await app.controller.load();
  showSeason(app, 'Fall');
  openRow(app, 'Girls Varsity Soccer');
  assert.ok(!descendants(teamPage(app)).some(item => /team-post-banner/.test(item.className ?? '')));
  assert.match(pageText(app), /✓ Posted/);
  assert.equal(findButton(teamPage(app), 'Post schedule'), undefined);
});

test('team page games read vs. before a home opponent and @ before an away one, once', async () => {
  const { team, games, groups } = seasonTeam(true, 0);
  games[0].opponent_name = 'vs. Colts Neck';
  const app = mount({ records: [team], games, groups });
  await app.controller.load();
  showSeason(app, 'Fall');
  openRow(app, 'Girls Varsity Soccer');
  const names = descendants(teamPage(app)).filter(item => item.className === 'team-game-opponent')
    .map(item => item.children.map(child => typeof child === 'string' ? child : child.textContent).join(''));
  assert.deepEqual(plain(names), ['@ Colts Neck', 'vs. Opponent 1', '@ Opponent 2']);
});
// A sent schedule is part of the real team's private work, never part of a bulk publication group.
test('conference assignments belong to their team and year, remain unposted and cannot be removed with the team', async () => {
  const { schoolYear } = yearlySchool();
  const record = { id: 'tennis', school_id: 'marlboro', sport: 'Girls Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall' };
  const assignment = { id: 'a1', posted_at: null, document: { team_id: 'tennis', sport: 'Girls Tennis',
    gender: 'Girls', level: 'Varsity', season: 'Fall', game_date: schoolYear + '-09-10', home_away: 'Home',
    opponent_name: 'Colts Neck', status: 'Scheduled' } };
  const assignments = [assignment, { ...assignment, id: 'a2', document: { ...assignment.document, game_date: schoolYear + '-09-12' } },
    { ...assignment, id: 'a3', document: { ...assignment.document, game_date: schoolYear + '-09-11' } }];
  const app = mount({ records: [record], years: [{ team_id: 'tennis', season_year: schoolYear }], assignments });
  await app.controller.load(); showSeason(app, 'Fall');
  assert.deepEqual(shownRows(app), ['Girls Varsity Tennis 3']);
  assert.ok(descendants(app.document.getElementById('team-list')).some(el => el.textContent === 'NOT POSTED'));
  openRow(app, 'Girls Varsity Tennis');
  assert.equal(findButton(teamPage(app), 'Remove from Fall ' + schoolYear).disabled, true);
  assert.equal(findButton(teamPage(app), 'Post schedule'), undefined);
  // The games are finished in one table; More details opens one in the full editor.
  findButton(teamPage(app), 'More details').onclick();
  assert.equal(app.openedAssignments[0], assignment);
  assert.equal(app.writes.length, 0);
  assignments.forEach(row => { row.posted_at = '2026-12-12'; }); app.controller.render();
  assert.equal(findButton(teamPage(app), 'More details'), undefined);
});

// My Teams' "Go to Sport Page" notice opens the assignment's team page, switching season first.
test('an assignment opens its own team page from another season', async () => {
  const { schoolYear } = yearlySchool();
  const records = [{ id: 'tennis', school_id: 'marlboro', sport: 'Girls Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall' },
    { id: 'hoops', school_id: 'marlboro', sport: 'Boys Basketball', gender: 'Boys', level: 'Varsity', season: 'Winter' }];
  const assignment = { id: 'a1', posted_at: null, document: { team_id: 'tennis', sport: 'Girls Tennis',
    gender: 'Girls', level: 'Varsity', season: 'Fall', game_date: schoolYear + '-09-10', home_away: 'Home',
    opponent_name: 'Colts Neck', status: 'Scheduled' } };
  const app = mount({ records, years: records.map(team => ({ team_id: team.id, season_year: schoolYear })), assignments: [assignment] });
  await app.controller.load(); showSeason(app, 'Winter');
  assert.equal(app.controller.openForAssignment(assignment), true);
  assert.equal(app.document.getElementById('team-detail').hidden, false);
  assert.match(pageText(app), /Girls Varsity Tennis/);
  assert.equal(app.controller.openForAssignment({ ...assignment, document: { ...assignment.document, team_id: 'gone' } }), false);
});

test('legacy assignments attach only to the matching sport, gender, level, season and year', async () => {
  const { schoolYear } = yearlySchool();
  const record = { id: 'soccer', school_id: 'marlboro', sport: 'Girls Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' };
  const doc = { sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall', game_date: schoolYear + '-09-10',
    home_away: 'Away', opponent_name: 'Shore Regional', status: 'Scheduled' };
  const assignments = [{ document: doc }, ...[{ gender: 'Boys' }, { level: 'JV' }, { season: 'Spring' },
    { sport: 'Tennis' }, { game_date: (schoolYear + 1) + '-09-10' }].map(change => ({ document: { ...doc, ...change } }))];
  const app = mount({ records: [record], years: [], assignments });
  await app.controller.load(); showSeason(app, 'Fall');
  assert.deepEqual(shownRows(app), ['Girls Varsity Soccer 1']);
});

test('the controlled sport dropdown rejects typed variants and reuses legacy team names', async () => {
  const app = mount({ records: [{ id: 's1', school_id: 'marlboro', sport: 'Girls Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' }] });
  await app.controller.load();
  assert.ok(app.form.elements.sport.children.some(el => el.value === 'Soccer'));
  assert.ok(!app.form.elements.sport.children.some(el => el.value === 'Girls Soccer'));
  app.form.elements.sport.value = 'Soccer'; app.form.levels[0].checked = true;
  await app.form.onsubmit({ preventDefault() {} });
  assert.match(app.status.textContent, /already on the team list/i);
  app.form.elements.sport.value = 'Socccer';
  await app.form.onsubmit({ preventDefault() {} });
  assert.match(app.status.textContent, /conference list/);
  assert.equal(app.writes.length, 0);
});

test('a team’s conference games are finished in one table: fill home and away, then post the ready ones together', async () => {
  const { schoolYear } = yearlySchool();
  const record = { id: 'vb', school_id: 'marlboro', sport: 'Girls Volleyball', gender: 'Girls', level: 'Varsity', season: 'Fall' };
  const doc = (id, date, side, opponent) => ({ id, posted_at: null, document: { team_id: 'vb', sport: 'Girls Volleyball', gender: 'Girls',
    level: 'Varsity', season: 'Fall', game_date: schoolYear + '-' + date, home_away: side, opponent_school_id: opponent,
    display_opponent: opponent, status: 'Scheduled', start_time: null, location: '' } });
  const assignments = [doc('a1', '09-10', 'Home', 'colts-neck'), doc('a2', '09-08', 'Away', 'colts-neck'),
    doc('a3', '09-14', 'Away', 'holmdel'), doc('a4', '09-16', 'Home', 'holmdel')];
  const app = mount({ records: [record], years: [{ team_id: 'vb', season_year: schoolYear }], assignments });
  await app.controller.load(); showSeason(app, 'Fall');
  openRow(app, 'Girls Varsity Volleyball');
  const table = descendants(teamPage(app)).find(item => item.className === 'staff-section assignment-table');
  assert.ok(table, 'the table replaces the one-by-one list');
  const inputs = descendants(table).filter(item => item.tag === 'input');
  const rowInputs = inputs.filter(item => item.attributes['aria-label']);
  const [timeOf, venueOf] = [index => rowInputs[index * 2], index => rowInputs[index * 2 + 1]];
  // Rows run by date: 9/8 away (Colts Neck), 9/10 home, 9/14 away (Holmdel), 9/16 home.
  assert.match(rowInputs[0].attributes['aria-label'], /Sep 8/);
  // Locations start from the only venue on file: the school's for home games, Colts Neck's for that away game.
  assert.deepEqual([0, 1, 2, 3].map(index => venueOf(index).value), ['Colts Neck Gym', 'Marlboro Gym', '', 'Marlboro Gym']);
  const post = findButton(table, 'Post 0 games to school calendar');
  assert.equal(post.disabled, true);
  // All home games at 4:00 PM; all away games at 3:45 PM.
  const fills = inputs.filter(item => !item.attributes['aria-label']);
  fills[0].value = '16:00';
  findButton(table, 'Apply to 2 home games').onclick();
  fills[2].value = '15:45';
  findButton(table, 'Apply to 2 away games').onclick();
  assert.deepEqual([0, 1, 2, 3].map(index => timeOf(index).value), ['15:45', '16:00', '15:45', '16:00']);
  // Holmdel has two gyms, so that away game still needs a location and is left out of posting.
  const ready = findButton(table, 'Post 3 games to school calendar');
  assert.equal(ready.disabled, false);
  await ready.onclick();
  assert.equal(app.finished.length, 1);
  assert.equal(app.finished[0].posting, true);
  assert.deepEqual(app.finished[0].rows.map(row => [row.assignment.id, row.document.start_time, row.document.location]),
    [['a2', '15:45', 'Colts Neck Gym'], ['a1', '16:00', 'Marlboro Gym'], ['a4', '16:00', 'Marlboro Gym']]);
  // Save privately keeps whatever was changed, complete or not.
  venueOf(2).value = 'Holmdel Aux Gym'; venueOf(2).oninput();
  await findButton(table, 'Save privately').onclick();
  assert.equal(app.finished[1].posting, false);
  assert.equal(app.finished[1].rows.length, 4);
});

test('no note or alert when either school follows other schools\' schedules', () => {
  const game = { id: 'a', status: 'Scheduled', game_date: '2999-01-20', opponent_school_id: 'colts-neck', opponent_name: 'Colts Neck' };
  const links = [['a', { linked: false, reason: "Time doesn't match" }]];
  const note = followers => mount({ links, followers }).controller.otherListing(game);
  assert.equal(note([]), 'Colts Neck lists a different time.');
  assert.equal(note(['colts-neck']), '');
  assert.equal(note(['marlboro']), '');
});

test('a game the other school lists differently gets a quiet note, not a warning or a second list', async () => {
  const day = new Date(); const year = day.getMonth() >= 6 ? day.getFullYear() : day.getFullYear() - 1;
  const base = { team_id: 'v1', status: 'Scheduled', home_away: 'Home', start_time: '16:00:00', location: 'Gym',
    teams: { sport: 'Basketball', gender: 'Girls', level: 'Varsity', season: 'Winter' }, game_date: (year + 1) + '-01-20' };
  const app = mount({ records: [{ id: 'v1', school_id: 'marlboro', sport: 'Basketball', gender: 'Girls', level: 'Varsity', season: 'Winter' }],
    games: [{ ...base, id: 'a', opponent_name: 'Colts Neck' }, { ...base, id: 'b', opponent_name: 'Holmdel' }],
    links: [['a', { linked: false, reason: "Time, Location doesn't match" }], ['b', { linked: false, reason: 'Holmdel has no matching game on this date' }]] });
  await app.controller.load();
  showSeason(app, 'Winter');
  app.document.getElementById('team-list').children[1].children[0].onclick();
  const text = descendants(app.document.getElementById('team-detail')).map(item => item.textContent);
  assert.doesNotMatch(text.join(' '), /Not matched|no matching game|Use theirs/);
  if (base.game_date >= new Date().toISOString().slice(0, 10)) {
    assert.equal(text.filter(words => words === 'Colts Neck lists a different time and location.').length, 1);
  }
});
