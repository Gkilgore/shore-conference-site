// Conference assignments on a day the team already plays: the conference sends regardless, and the AD sees each one
// flagged (the sport page's table and the notices) and can't post it until one of the two games moves or goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.attributes = {}; this.textContent = ''; this.className = ''; this.listeners = {};
    this.classList = { add: name => { this.className = (this.className + ' ' + name).trim(); } }; }
  append(...items) { this.children.push(...items.map(item => typeof item === 'string' ? Object.assign(new Element('#text'), { textContent: item }) : item)); }
  replaceChildren(...items) { this.children = []; this.append(...items); }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  querySelectorAll() { return []; }
}
const all = element => element && typeof element === 'object' ? [element, ...element.children.flatMap(all)] : [];
const text = element => element.textContent + element.children.map(text).join('');

function table(existingGames) {
  const context = vm.createContext({ document: { createElement: tag => new Element(tag) }, Intl, Date, Math });
  vm.runInContext(source('js/staff-assignment-bulk.js') + '\nthis.build = buildAssignmentTable;', context);
  const assignment = (id, date, opponent) => ({ id, revision: 1, document: { game_date: date, home_away: 'Home', display_opponent: opponent,
    sport: 'Soccer', gender: 'Girls', level: 'Varsity', start_time: '15:45:00', location: 'Turf' } });
  return context.build({ assignments: [assignment('a1', '2027-09-14', 'Red Bank Regional'), assignment('a2', '2027-09-21', 'Raritan')],
    existingGames, schoolName: slug => ({ 'red-bank-regional': 'Red Bank Regional' })[slug] ?? '' });
}

test('a conference game on a day the team already plays is flagged and kept back from posting', () => {
  const host = table([{ id: 'g1', game_date: '2027-09-14', home_away: 'Home', opponent_school_id: 'red-bank-regional', start_time: '16:00:00', status: 'Scheduled' },
    { id: 'g2', game_date: '2027-09-21', home_away: 'Away', opponent_name: 'Ranney', status: 'Canceled' }]);
  const notice = all(host).find(item => item.className === 'assignment-clash-notice');
  assert.match(text(notice), /^1 conference game lands on a day this team already plays\./);
  const rows = all(host).filter(item => item.tag === 'tr' && /is-home/.test(item.className));
  assert.match(rows[0].className, /has-clash/);
  assert.match(text(rows[0]), /You already have a game this day: vs\. Red Bank Regional \(4:00 PM\)/);
  assert.match(text(rows[0]), /Clashes with a game/);
  assert.doesNotMatch(rows[1].className, /has-clash/, 'a canceled game on that day is no clash');
  assert.match(text(rows[1]), /Ready/);
  const post = all(host).find(item => item.tag === 'button' && /^Post/.test(item.textContent));
  assert.equal(post.textContent, 'Post 1 game to school calendar', 'only the game without a clash can post');
  assert.match(text(all(host).find(item => item.className === 'assignment-status')), /1 clash with a game this team already has\./);
});

test('with no clashes the table reads as before', () => {
  const host = table([]);
  assert.equal(all(host).some(item => item.className === 'assignment-clash-notice'), false);
  assert.equal(all(host).find(item => item.tag === 'button' && /^Post/.test(item.textContent)).textContent, 'Post 2 games to school calendar');
});

test('the notices count clashes against the school’s own games for that team', async () => {
  const elements = new Map();
  const document = { getElementById(id) { if (!elements.has(id)) elements.set(id, new Element('div')); return elements.get(id); },
    createElement: tag => new Element(tag) };
  const records = [{ id: 'a1', revision: 1, school_id: 'shore-regional', build_id: 'b1', match_id: 1, posted_at: null, team_gender: 'Girls',
    document: { game_date: '2027-09-14', sport: 'Soccer', gender: 'Girls', level: 'Varsity', display_opponent: 'Red Bank Regional' } },
    { id: 'a2', revision: 1, school_id: 'shore-regional', build_id: 'b1', match_id: 2, posted_at: null, team_gender: 'Girls',
      document: { game_date: '2027-09-21', sport: 'Soccer', gender: 'Girls', level: 'Varsity', display_opponent: 'Raritan' } }];
  const games = [{ game_date: '2027-09-14', status: 'Scheduled', teams: { sport: 'Soccer', gender: 'Girls', level: 'Varsity' } },
    { game_date: '2027-09-21', status: 'Scheduled', teams: { sport: 'Soccer', gender: 'Girls', level: 'JV' } }];
  const api = { from() { const query = { select: () => query, eq: () => query, order: async () => ({ data: records }) }; return query; } };
  const start = vm.runInNewContext(source('js/staff-builder-inbox.js') + '\nstartStaffBuilderInbox', { document });
  await start(api, { currentSchool: () => ({ slug: 'shore-regional' }), canEdit: () => true, games: () => games, openAssignment() {} }).load();
  for (const id of ['builder-inbox-games', 'teams-builder-inbox-games']) {
    assert.match(text(document.getElementById(id)), /2 games to finish and post.*1 lands on a day this team already plays\./, id);
  }
});

test('the database change only lifts the send refusal; posting still refuses a second game that day', () => {
  const migration = source('supabase/migrations/20261217140000_builder_send_with_clashes.sql');
  assert.doesNotMatch(migration.replace(/--.*$/gm, ''), /already has a school game on a selected matchup date/);
  assert.match(migration, /already has sent assignments on a matchup date/, 'duplicate masters are still refused');
});
