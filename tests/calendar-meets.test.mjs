// Conference meets show each day once on the conference calendar and on every participating school's calendar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { publicSchedule, buildCalendar } from '../supabase/functions/public-calendar/calendar.mjs';

const schools = [
  { slug: 'marlboro', name: 'Marlboro', is_conference_member: true, schedule_published: true },
  { slug: 'colts-neck', name: 'Colts Neck', is_conference_member: true, schedule_published: false },
  { slug: 'shore-regional', name: 'Shore Regional', is_conference_member: true, schedule_published: true },
];
const meet = { id: 'm1', revision: 3, updated_at: '2027-04-01T12:00:00Z', document: {
  title: 'Shore Conference Championship', sport: 'Track', gender: 'Boys and Girls', level: 'Varsity', season: 'Spring',
  schools: ['marlboro', 'colts-neck'], notes: 'Field events start at 9.',
  days: [{ id: 'd2', date: '2027-05-15', start_time: '09:00', location: 'Central Regional', status: 'Scheduled', notes: 'Finals' },
    { id: 'd1', date: '2027-05-14', start_time: '15:00', location: 'Central Regional', status: 'Scheduled', notes: '' }] } };
const run = (options, change = {}, meets = [{ ...meet, ...change }]) => publicSchedule(schools, [], options, [], [], [], undefined, meets);
const unfold = feed => feed.replace(/\r\n /g, '');

test('each day of a meet shows once on the conference calendar, in date order', () => {
  const { events } = run({ scope: 'conference' });
  assert.deepEqual(events.map(event => [event.id, event.title, event.start]), [
    ['meet-m1-d1', 'Boys & Girls Varsity Track · Shore Conference Championship · Day 1 of 2', '2027-05-14T15:00'],
    ['meet-m1-d2', 'Boys & Girls Varsity Track · Shore Conference Championship · Day 2 of 2', '2027-05-15T09:00']]);
  assert.equal(events[1].notes, 'Field events start at 9.\nFinals');
  assert.deepEqual(events[0].schools, ['marlboro', 'colts-neck']);
});

test('participating schools see the meet, even before posting their own schedule; other schools do not', () => {
  assert.equal(run({ scope: 'school', school: 'marlboro' }).events.length, 2);
  const unpublished = run({ scope: 'school', school: 'colts-neck' });
  assert.equal(unpublished.events.length, 2);
  assert.equal(unpublished.published, true);
  assert.equal(run({ scope: 'school', school: 'shore-regional' }).events.length, 0);
});

test('gender and level filters treat a meet like a game', () => {
  assert.equal(run({ scope: 'conference', gender: 'Girls' }).events.length, 2);
  assert.equal(run({ scope: 'conference', gender: 'Boys' }).events.length, 2);
  const girls = { document: { ...meet.document, gender: 'Girls' } };
  assert.match(run({ scope: 'conference' }, girls).events[0].title, /^Girls Varsity Track/);
  assert.equal(run({ scope: 'conference', gender: 'Boys' }, girls).events.length, 0);
  const jv = { document: { ...meet.document, level: 'JV' } };
  assert.equal(run({ scope: 'conference' }, jv).events.length, 0);
  assert.equal(run({ scope: 'conference', level: 'All' }, jv).events.length, 2);
});

test('moving or postponing a day keeps its feed identity; a day without a time is all day', () => {
  const [later, first] = meet.document.days;
  const moved = { revision: 4, document: { ...meet.document,
    days: [{ ...first, date: '2027-05-21', status: 'Postponed' }, { ...later, start_time: null }] } };
  const schedule = run({ scope: 'school', school: 'marlboro' }, moved);
  assert.deepEqual(schedule.events.map(event => [event.id, event.start, event.status]),
    [['meet-m1-d2', '2027-05-15', 'Scheduled'], ['meet-m1-d1', '2027-05-21T15:00', 'Postponed']]);
  assert.match(schedule.events[1].title, /Day 2 of 2 · Postponed$/);
  const feed = unfold(buildCalendar(schedule));
  assert.match(feed, /UID:school-meet-m1-d1@shore-calendar/);
  assert.match(feed, /SEQUENCE:4/);
  assert.match(feed, /STATUS:TENTATIVE/);
  assert.match(feed, /Day 1 of 2 · TBD/);
});

test('separate boys and girls meets on the same days show as one, like games', () => {
  const boys = { ...meet, id: 'b', document: { ...meet.document, gender: 'Boys' } };
  const girls = { ...meet, id: 'g', document: { ...meet.document, gender: 'Girls' } };
  const { events } = run({ scope: 'conference' }, {}, [boys, girls]);
  assert.deepEqual(events.map(event => event.title), [
    'Boys & Girls Varsity Track · Shore Conference Championship · Day 1 of 2',
    'Boys & Girls Varsity Track · Shore Conference Championship · Day 2 of 2']);
});
