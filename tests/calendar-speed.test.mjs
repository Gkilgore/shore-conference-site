// The calendar function's speed work: lookups start together with the same failure rules, long feeds fold quickly to the
// same bytes, and the home and bracket pages can ask for only what they draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, databaseLoader } from '../supabase/functions/public-calendar/handler.mjs';
import { buildCalendar, parseOptions, publicSchedule } from '../supabase/functions/public-calendar/calendar.mjs';

const reads = { schedule: '/read_published_schedule', defaults: '/read_schedule_builder_defaults',
  combined: '/calendar_combined_sports', meets: '/conference_meets' };
const replies = { schedule: () => Response.json({ schools: [], games: [] }), defaults: () => Response.json([{ id: 'd' }]),
  combined: () => Response.json([{ sport: 'Track' }]), meets: () => Response.json([{ id: 'm' }]) };
const named = url => Object.keys(reads).find(name => url.pathname.endsWith(reads[name]));
const load = (t, changes = {}, options = { scope: 'conference' }) => {
  t.mock.method(globalThis, 'fetch', async url => ({ ...replies, ...changes })[named(url)]());
  return databaseLoader('https://example.org', 'server-only')(options);
};

test('every lookup starts before the schedule answers', async t => {
  for (const [options, expected] of [[{ scope: 'conference' }, ['combined', 'defaults', 'meets', 'schedule']],
    [{ scope: 'school', school: 'marlboro' }, ['combined', 'meets', 'schedule']]]) {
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

