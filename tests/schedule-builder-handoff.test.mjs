// Checks private assignment editing, truthful delivery receipts, and conference-only defaults without a live connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { publicSchedule, buildCalendar } from '../supabase/functions/public-calendar/calendar.mjs';

const source = name => readFileSync(new URL('../js/' + name, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
class Element {
  constructor() { this.children = []; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
}
function inbox({ records = [], failure = false, canEdit = true, games = [], response } = {}) {
  const elements = new Map(), calls = [], opened = [], openedGames = [], teamsOpened = [];
  const document = { getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement: () => new Element() };
  const api = { from(table) {
    const query = { select: () => query, eq: (field, value) => { calls.push({ table, field, value }); return query; },
      order: async () => response ? response() : failure ? { error: { code: '42P01' } } : { data: records } };
    return query;
  }, rpc: async (name, args) => { calls.push({ name, args: plain(args) }); return { data: { game_id: args.p_post ? 'game-1' : null } }; } };
  const start = vm.runInNewContext(source('staff-builder-inbox.js') + '\nstartStaffBuilderInbox', { document });
  const controller = start(api, { currentSchool: () => ({ slug: 'marlboro' }), canEdit: () => canEdit, games: () => games,
    openAssignment: record => opened.push(record), openGame: game => openedGames.push(game), openTeams: () => teamsOpened.push(true) });
  return { controller, calls, opened, openedGames, teamsOpened, element: id => document.getElementById(id) };
}
// The Schedule tab shows a short notice per shared schedule; My Teams lists the games under the schedule's heading.
const views = ['builder-inbox', 'teams-builder-inbox'];
const teams = 'teams-builder-inbox';
const row = (f, index = 0) => f.element(teams + '-games').children[index + 1];
const action = (f, index = 0) => row(f, index).children[2].children[0];
const notice = f => f.element('builder-inbox-games').children[0];
const noticeText = f => { const [strong, rest] = notice(f).children[0].children; return strong.textContent + rest; };
const assignment = { id: 'a1', revision: 3, school_id: 'marlboro', game_id: null, posted_at: null,
  document: { game_date: '2027-09-08', sport: 'Tennis', gender: 'Girls', level: 'Varsity', display_opponent: 'Colts Neck' } };

test('receiving and opening school assignments makes no save or publication request', async () => {
  const f = inbox({ records: [assignment] });
  await f.controller.load();
  for (const id of views) assert.equal(f.element(id).hidden, false);
  // Schedule tab: one short notice, with a button to My Teams instead of the games.
  assert.equal(f.element('builder-inbox-games').children.length, 1);
  assert.equal(noticeText(f), 'The Girls Varsity Tennis divisional schedule has been shared from the conference. 1 game to finish and post in My Teams.');
  notice(f).children[1].onclick();
  assert.equal(f.teamsOpened.length, 1);
  // My Teams: the schedule's heading, then its games.
  assert.equal(f.element(teams + '-games').children[0].textContent, 'Girls Varsity Tennis divisional schedule · 1 to finish');
  assert.equal(row(f).children[1].textContent, 'NOT POSTED');
  assert.match(f.element(teams + '-status').textContent, /1 game NOT POSTED/);
  action(f).onclick();
  assert.equal(f.opened[0], assignment);
  assert.deepEqual(f.calls, [{ table: 'schedule_assignments', field: 'school_id', value: 'marlboro' }]);
});

test('the notice names the division once assignments carry it', async () => {
  const f = inbox({ records: [{ ...assignment, document: { ...assignment.document, sport: 'Volleyball', division: 'B North' } }] });
  await f.controller.load();
  assert.match(noticeText(f), /^The Girls Varsity Volleyball · B North divisional schedule has been shared/);
});

test('assignment private save and explicit posting stay separate and send the reviewed revision', async () => {
  const f = inbox();
  assert.equal((await f.controller.save(assignment, { game_date: '2027-09-09' }, false)).data, null);
  assert.equal((await f.controller.save(assignment, { game_date: '2027-09-09' }, true)).data, 'game-1');
  assert.deepEqual(f.calls.map(call => [call.name, call.args.p_id, call.args.p_revision, call.args.p_post]),
    [['save_schedule_assignment', 'a1', 3, false], ['save_schedule_assignment', 'a1', 3, true]]);
});

test('a missing installation, office view, or removed posted game cannot offer a misleading assignment action', async () => {
  const missing = inbox({ failure: true }); await missing.controller.load();
  const office = inbox({ canEdit: false }); await office.controller.load(); assert.equal(office.calls.length, 0);
  const posted = inbox({ records: [{ ...assignment, game_id: null, posted_at: '2027-08-01' }] });
  await posted.controller.load();
  for (const id of views) {
    assert.equal(missing.element(id).hidden, true);
    assert.equal(office.element(id).hidden, true);
  }
  // Nothing left to post: no notice on the Schedule tab; My Teams keeps the posted game, which can't be reopened.
  assert.equal(posted.element('builder-inbox').hidden, true);
  assert.equal(action(posted).disabled, true);
  posted.controller.reset();
  for (const id of views) assert.equal(posted.element(id).hidden, true);
});

test('private edits stay NOT POSTED in both tabs; approved assignments open the normal school game', async () => {
  const record = structuredClone(assignment), game = { id: 'game-1' };
  const f = inbox({ records: [record], games: [game] });
  await f.controller.save(record, { ...record.document, game_date: '2027-09-09' }, false);
  record.document.game_date = '2027-09-09'; record.revision++;
  await f.controller.load();
  assert.match(row(f).children[0].textContent, /2027-09-09/);
  assert.equal(row(f).children[1].textContent, 'NOT POSTED');
  assert.equal(f.element('builder-inbox').hidden, false);
  await f.controller.save(record, record.document, true);
  record.game_id = game.id; record.posted_at = '2027-08-01';
  await f.controller.load();
  assert.equal(row(f).children[1].textContent, 'Added to school schedule');
  assert.equal(action(f).textContent, 'Open game');
  action(f).onclick();
  assert.deepEqual(f.openedGames, [game]);
  assert.equal(f.element('builder-inbox').hidden, true, 'the notice goes once every game is posted');
});

test('clearing or stopping the school inbox discards pending replies in both tabs', async () => {
  for (const method of ['reset', 'stop']) {
    let reply;
    const f = inbox({ response: () => new Promise(resolve => { reply = resolve; }) });
    const loading = f.controller.load();
    f.controller[method]();
    reply({ data: [assignment] });
    await loading;
    for (const id of views) {
      assert.equal(f.element(id).hidden, true);
      assert.equal(f.element(id + '-games').children.length, 0);
    }
  }
});

test('shared save uses a checked revision and reports send failures without manufacturing a receipt', async () => {
  const calls = [];
  const start = vm.runInNewContext(source('schedule-builder-store.js') + '\nstartScheduleBuilderStore');
  const store = start({ rpc: async (name, args) => {
    calls.push({ name, args: plain(args) });
    return name === 'send_schedule_build' ? { error: { code: '40001' } } : { data: { id: 'master', revision: 4, state: 'draft' } };
  } });
  const receipt = await store.save({ id: 'master', revision: 3 }, { games: [] });
  assert.equal(receipt.state, 'draft');
  await assert.rejects(() => store.send(receipt), /Someone changed/);
  assert.deepEqual(calls, [
    { name: 'save_schedule_build', args: { p_id: 'master', p_revision: 3, p_document: { games: [] } } },
    { name: 'send_schedule_build', args: { p_id: 'master', p_revision: 4 } },
  ]);
});

const directory = [
  { slug: 'marlboro', name: 'Marlboro', is_conference_member: true, on_platform: true, schedule_published: true },
  { slug: 'shore-regional', name: 'Shore Regional', is_conference_member: true, on_platform: false, schedule_published: false },
];
const fallback = { id: 'builder-master-1', home: 'marlboro', away: 'shore-regional', date: '2027-09-09',
  sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall', revision: 1, updated_at: '2027-08-01T12:00:00Z' };
const project = (options, games = [], schools = directory, defaults = [fallback]) => publicSchedule(schools, games, options, [], [], defaults);

test('sent defaults for a non-platform school appear on the conference only, with TBD dates and no transportation', () => {
  const calendar = project({ scope: 'conference' });
  assert.equal(calendar.events.length, 1); assert.equal(calendar.events[0].builder_default, true);
  assert.equal(calendar.events[0].transportation, undefined);
  assert.match(buildCalendar(calendar), /DTSTART;VALUE=DATE:20270909/);
  assert.equal(project({ scope: 'school', school: 'marlboro' }).events.length, 0);
  assert.equal(project({ scope: 'school', school: 'shore-regional' }).events.length, 0);
  assert.equal(project({ scope: 'conference' }, [], directory.map(row => ({ ...row, on_platform: true }))).events.length, 0);
});

test('a real opponent listing takes precedence over the default and duplicate defaults are combined', () => {
  const game = { id: 'posted-game', school_id: 'marlboro', opponent_school_id: 'shore-regional', home_away: 'Home',
    game_date: fallback.date, start_time: '15:30:00', location: 'Courts', status: 'Scheduled', revision: 1,
    updated_at: fallback.updated_at, teams: { sport: fallback.sport, gender: fallback.gender, level: fallback.level, season: fallback.season } };
  const calendar = project({ scope: 'conference' }, [game]);
  assert.equal(calendar.events.length, 1); assert.equal(calendar.events[0].id, 'posted-game');
  assert.equal(calendar.events[0].builder_default, undefined);
  assert.equal(project({ scope: 'conference' }, [], directory, [fallback, { ...fallback, id: 'another-copy' }]).events.length, 1);
  assert.equal(project({ scope: 'conference', gender: 'Boys' }).events.length, 0);
});

test('a waiting boys and girls pair shows as one row that opens the boys assignment', async () => {
  const pair = gender => ({ ...assignment, id: 'pair-' + gender, build_id: 'b1', match_id: 1, team_gender: gender,
    document: { ...assignment.document, sport: 'Swimming', gender } });
  const [boys, girls] = [pair('Boys'), pair('Girls')];
  const f = inbox({ records: [girls, boys] });
  await f.controller.load();
  const rows = f.element(teams + '-games').children;
  assert.equal(rows.length, 2, 'the heading and one row for the pair');
  assert.match(row(f).children[0].textContent, /Swimming · Boys & Girls · Varsity/);
  assert.match(f.element(teams + '-status').textContent, /2 games NOT POSTED/);
  assert.match(noticeText(f), /Boys & Girls Varsity Swimming divisional schedule .* 1 game to finish/);
  action(f).onclick();
  assert.equal(f.opened[0], boys);
  assert.equal(f.opened[0].partner, girls);
  // Once both are posted, each team's game is listed on its own.
  const posted = record => ({ ...record, posted_at: '2027-11-01T12:00:00Z', game_id: record.id + '-game' });
  const after = inbox({ records: [posted(girls), posted(boys)] });
  await after.controller.load();
  assert.equal(after.element(teams + '-games').children.length, 3);
});
