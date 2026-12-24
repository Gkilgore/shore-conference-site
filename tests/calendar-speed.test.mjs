// The calendar function's speed work: lookups start together with the same failure rules, long feeds fold quickly to the
// same bytes, and the home and bracket pages can ask for only what they draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, databaseLoader } from '../supabase/functions/public-calendar/handler.mjs';
import { buildCalendar, parseOptions, publicSchedule } from '../supabase/functions/public-calendar/calendar.mjs';

const reads = { schedule: '/read_published_schedule', defaults: '/read_schedule_builder_defaults',
  combined: '/calendar_combined_sports', meets: '/conference_meets', followers: '/schools' };
const replies = { schedule: () => Response.json({ schools: [], games: [] }), defaults: () => Response.json([{ id: 'd' }]),
  combined: () => Response.json([{ sport: 'Track' }]), meets: () => Response.json([{ id: 'm' }]), followers: () => Response.json([]) };
const named = url => Object.keys(reads).find(name => url.pathname.endsWith(reads[name]));
const load = (t, changes = {}, options = { scope: 'conference' }) => {
  t.mock.method(globalThis, 'fetch', async url => ({ ...replies, ...changes })[named(url)]());
  return databaseLoader('https://example.org', 'server-only')(options);
};

test('every lookup starts before the schedule answers', async t => {
  for (const [options, expected] of [[{ scope: 'conference' }, ['combined', 'defaults', 'followers', 'meets', 'schedule']],
    [{ scope: 'school', school: 'marlboro' }, ['combined', 'followers', 'meets', 'schedule']]]) {
    const started = [];
    let answer;
    t.mock.method(globalThis, 'fetch', url => {
      started.push(named(url));
      return named(url) === 'schedule' ? new Promise(resolve => { answer = () => resolve(replies.schedule()); }) : Promise.resolve(replies[named(url)]());
    });
    const loading = databaseLoader('https://example.org', 'server-only')(options);
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.deepEqual([...started].sort(), expected);
    answer();
    await loading;
  }
});

test('a lookup that fails is treated as it was when they ran in turn', async t => {
  const down = () => { throw new TypeError('network'); };
  const status = code => () => new Response('no', { status: code });
  const all = { schools: [], games: [], builder_games: [{ id: 'd' }], combined_sports: ['Track'], meets: [{ id: 'm' }] };
  const without = key => Object.fromEntries(Object.entries(all).filter(([name]) => name !== key));
  assert.deepEqual(await load(t), all);
  for (const failure of [down, status(500), status(404)]) {
    await assert.rejects(load(t, { schedule: failure }), 'no schedule, no calendar');
    assert.deepEqual(await load(t, { combined: failure }), without('combined_sports'), 'the built-in sport list applies');
    assert.deepEqual(await load(t, { meets: failure }), without('meets'), 'the calendar works without meets');
    assert.deepEqual(await load(t, { followers: failure }), all, 'every school runs its own schedule');
  }
  assert.deepEqual(await load(t, { defaults: status(404) }), without('builder_games'), 'a missing defaults reader is allowed');
  for (const failure of [down, status(500)]) await assert.rejects(load(t, { defaults: failure }), 'any other defaults failure is an error');
  assert.equal((await load(t, { defaults: down }, { scope: 'school', school: 'marlboro' })).builder_games, undefined, 'schools never read defaults');
});

// The folding rule as first written: count each character's UTF-8 bytes, never split one, 75 bytes a line.
function plainFold(line) {
  let result = '', length = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (length + size > 75) { result += '\r\n '; length = 1; }
    result += character;
    length += size;
  }
  return result;
}
const feedOf = (title, notes = '') => buildCalendar({ scope: 'conference', name: 'Test', events: [{ id: 'g', revision: 1,
  updated_at: '2031-01-01T00:00:00Z', title, start: '2031-09-01T15:00:00', location: '', status: 'Scheduled', notes }] });

test('folding keeps the same bytes for plain, accented and emoji text at every length', () => {
  for (const character of ['a', '\u00e9', '\u2019', '\ud83c\udfdf', '\ud800']) {
    for (let length = 55; length < 160; length++) {
      const title = 'x'.repeat(length % 4) + character.repeat(length);
      assert.ok(feedOf(title).includes('\r\n' + plainFold('SUMMARY:' + title) + '\r\n'), character + ' x ' + length);
    }
  }
});

test('folding does not encode text one character at a time', t => {
  const encode = t.mock.method(TextEncoder.prototype, 'encode');
  feedOf('Girls Varsity Soccer \u00b7 Colts Neck at Marlboro', 'n'.repeat(500));
  assert.equal(encode.mock.callCount(), 0);
});

// Conference games on the dates given: both schools' matching entries for each.
const schools = ['marlboro', 'colts-neck'].map(slug => ({ slug, name: slug, is_conference_member: true, schedule_published: true, on_platform: true }));
const games = dates => dates.flatMap((date, index) => ['Home', 'Away'].map(side => ({ id: String(index).padStart(3, '0') + side, revision: 1,
  updated_at: '2031-01-01T00:00:00Z', school_id: side === 'Home' ? 'marlboro' : 'colts-neck',
  opponent_school_id: side === 'Home' ? 'colts-neck' : 'marlboro', home_away: side, game_date: date,
  start_time: String(10 + index % 8) + ':00:00', location: 'Field ' + index, status: index % 5 ? 'Scheduled' : 'Postponed', notes: '',
  teams: { sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' } })));
const day = offset => new Date(Date.UTC(2031, 8, 10 + offset)).toISOString().slice(0, 10);
const bracket = id => ({ id, document: { name: 'Cup ' + id } });
const tournamentGame = (id, date) => ({ id: 'tournament-' + id, tournament_id: id, tournament_name: 'Cup', match_id: 'f', match_label: 'Final',
  revision: 1, updated_at: '2031-01-01T00:00:00Z', game_date: date, start_time: '12:00', location: 'Main', status: 'Scheduled',
  teams: { sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' }, a: { name: 'A', school_id: 'marlboro' }, b: { name: 'B', school_id: null } });
const one = '7f2d23ed-3c84-4ba7-854c-41dd7b834c51', two = '7f2d23ed-3c84-4ba7-854c-41dd7b834c52';
const ask = async (query, data, now = '2031-09-10T15:00:00Z') => {
  const response = await createHandler(async () => data, () => new Date(now))(new Request('https://example.org/public-calendar?' + query));
  return response.status === 200 ? response.json() : response.status;
};
// What Home draws from a schedule (renderUpcoming in js/site.js): the first six games from today on.
const drawn = (schedule, today) => schedule.events.filter(game => !game.moved_to && game.start.slice(0, 10) >= today)
  .sort((a, b) => a.start.localeCompare(b.start)).slice(0, 6);

test('view=upcoming gives Home the same six games as the whole schedule', async () => {
  const cases = { busy: Array.from({ length: 90 }, (_, index) => day(Math.floor(index / 3) - 15)),
    'nothing today': [...Array(8).fill(day(-1)), ...Array(9).fill(day(5))], 'few left': [day(-3), day(1), day(2)], 'season over': [day(-9)], empty: [] };
  for (const [name, dates] of Object.entries(cases)) {
    const data = { schools, games: games(dates), moves: [{ game_id: '000Home', from_date: day(1), from_time: '09:00:00' }],
      tournament_games: [tournamentGame(one, day(0))], tournaments: [bracket(one)] };
    const whole = await ask('scope=conference&format=json', data), short = await ask('scope=conference&view=upcoming&format=json', data);
    // A visitor's clock can be a day off the server's, either way.
    for (const today of [day(-1), day(0), day(1)]) assert.deepEqual(drawn(short, today), drawn(whole, today), name + ' ' + today);
    assert.ok(short.events.every(game => game.start.slice(0, 10) >= day(-1) && !game.moved_to), name);
    assert.deepEqual(short.tournaments, [], 'Home draws no brackets');
  }
});

test('view=upcoming stays small when many seasons are posted', async () => {
  const data = { schools, games: games(Array.from({ length: 900 }, (_, index) => day(Math.floor(index / 3) - 150))) };
  assert.equal((await ask('scope=conference&format=json', data)).events.length, 900);
  assert.ok((await ask('scope=conference&view=upcoming&format=json', data)).events.length <= 12);
});

test('tournament=<id> gives the bracket page its bracket and nothing else', async () => {
  const data = { schools, games: games([day(0)]), tournaments: [bracket(one), bracket(two)],
    tournament_games: [tournamentGame(one, day(0)), tournamentGame(two, day(0))] };
  const whole = await ask('scope=conference&format=json', data), short = await ask('scope=conference&tournament=' + one + '&format=json', data);
  assert.deepEqual(short.tournaments, whole.tournaments.filter(item => item.id === one));
  assert.deepEqual(short.events, whole.events.filter(event => event.tournament_id === one));
  // An address typed in capitals finds the bracket only if the whole schedule did: ids are compared as written.
  assert.deepEqual((await ask('scope=conference&tournament=' + one.toUpperCase() + '&format=json', data)).tournaments, []);
});

test('the page options are for the website only, so a subscribed calendar is never cut short', () => {
  const parse = query => parseOptions(new URL('https://example.org/?' + query));
  for (const option of ['view=upcoming', 'tournament=' + one]) {
    assert.ok(parse('scope=conference&format=json&' + option));
    assert.throws(() => parse('scope=conference&' + option), /Invalid/);
    assert.throws(() => parse('school=marlboro&format=json&' + option), /Invalid/);
  }
  assert.throws(() => parse('format=json&view=all'), /Invalid view/);
  assert.throws(() => parse('format=json&tournament=1%27'), /Invalid tournament/);
});

test('without a page option the reply is the whole schedule, as before', async () => {
  const data = { schools, games: games([day(-200), day(0), day(200)]), tournaments: [bracket(one)] };
  const { events, tournaments } = await ask('scope=conference&format=json', data);
  assert.deepEqual(events, JSON.parse(JSON.stringify(publicSchedule(schools, data.games, { scope: 'conference' }).events)));
  assert.deepEqual(tournaments, data.tournaments);
});
