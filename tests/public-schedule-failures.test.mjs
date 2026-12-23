// What visitors are told when the schedule can't load: the site's own words, in a place they can see, without a second wait.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const message = 'The schedule didn’t load. Refresh to try again.';

function calendar(fetch) {
  const context = vm.createContext({ fetch, URL, AbortSignal, shoreSupabase: { url: 'https://example.test' } });
  vm.runInContext(read('js/public-calendar.js'), context);
  return context;
}

// Runs the conference page with a calendar that answers as `load` says; returns the requests and the status line.
async function conferencePage(load) {
  const requests = [];
  const elements = { 'public-schedule-status': { textContent: 'Loading schedule…' }, 'calendar-filters': { hidden: false, elements: { level: {} } } };
  const context = vm.createContext({ URL, URLSearchParams, AbortSignal, location: { search: '' }, shoreSupabase: { url: 'https://example.test' },
    document: { getElementById: id => elements[id] ?? null }, fetch: async () => ({ ok: true, json: async () => [] }),
    setSubscriptionLink() {}, publicCalendarEvents: schedule => schedule.events,
    loadPublicCalendar: async options => { requests.push(options.level ?? 'varsity'); return load(options); } });
  vm.runInContext(read('js/conference.js'), context);
  await new Promise(resolve => setTimeout(resolve, 10));
  return { requests, status: elements['public-schedule-status'].textContent };
}
const refused = status => { throw Object.assign(new Error(message), { status }); };

test('a refused, failing or garbled reply gets the site’s own message', async () => {
  for (const fetch of [async () => { throw new TypeError('Failed to fetch'); }, async () => ({ ok: false, status: 503 }),
    async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } })]) {
    await assert.rejects(calendar(fetch).loadPublicCalendar({ scope: 'conference' }), error => error.message === message);
  }
  await assert.rejects(calendar(async () => ({ ok: false, status: 404 })).loadPublicCalendar({}), /School not found/);
});

test('the conference calendar tries again only when the calendar refuses the level option', async () => {
  const older = await conferencePage(({ level }) => level ? refused(400) : { events: [] });
  assert.deepEqual(older.requests, ['All', 'varsity']);
  assert.equal(older.status, '');
  const down = await conferencePage(() => refused(503));
  assert.deepEqual(down.requests, ['All'], 'one wait, not two');
  assert.equal(down.status, message);
});

test('a school page puts the message on its Schedule tab', () => {
  const failure = read('js/school.js').split('} catch (error) {').at(-1);
  assert.match(failure, /status\.textContent = error\.message;/);
  const schedule = read('school.html').split('id="schedule" data-panel="schedule"')[1];
  assert.ok(schedule.includes('id="public-schedule-status"'), 'the status line is on the tab that opens');
});
