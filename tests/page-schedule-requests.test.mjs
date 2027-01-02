// Home and bracket pages ask the calendar function for only what they draw, and still work with an older function.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const id = '7f2d23ed-3c84-4ba7-854c-41dd7b834c53';
// Runs one page's script; the calendar refuses the options named in `refuses` with that status.
async function page(script, elements, refuses = {}) {
  const requests = [];
  const context = vm.createContext({ URL, URLSearchParams, AbortSignal, location: { search: '?id=' + id, hash: '' }, shoreSupabase: { url: 'https://example.test' },
    document: { getElementById: name => elements[name] ?? null }, fetch: async () => ({ ok: true, json: async () => [] }),
    setSubscriptionLink() {}, renderUpcoming() {}, publicCalendarEvents: schedule => schedule.events,
    loadPublicCalendar: async options => {
      requests.push(JSON.parse(JSON.stringify(options)));
      const status = Object.keys(options).map(key => refuses[key]).find(Boolean);
      if (status) throw Object.assign(new Error('refused'), { status });
      return { events: [], tournaments: [] };
    } });
  vm.runInContext(read(script), context);
  await new Promise(resolve => setTimeout(resolve, 10));
  return requests;
}
const whole = { scope: 'conference' };
const cases = [['js/conference.js', { upcoming: {} }, 'view', 'upcoming'],
  ['js/tournament-public.js', { 'tournament-bracket': {}, 'tournament-status': {} }, 'tournament', id]];

test('each page asks for its own part, and for everything only when an older function refuses the option', async () => {
  for (const [script, elements, option, value] of cases) {
    const short = { ...whole, [option]: value };
    assert.deepEqual(await page(script, elements), [short]);
    assert.deepEqual(await page(script, elements, { [option]: 400 }), [short, whole]);
    assert.deepEqual(await page(script, elements, { [option]: 503 }), [short], 'one wait when the calendar is down');
  }
});
