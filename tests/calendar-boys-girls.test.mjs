// Boys' and girls' entries that match apart from gender, notes and bus show once as "Boys & Girls".
import test from 'node:test';
import assert from 'node:assert/strict';
import { publicSchedule, buildCalendar, BOTH_GENDERS } from '../supabase/functions/public-calendar/calendar.mjs';

const schools = [
  { slug: 'marlboro', name: 'Marlboro', is_conference_member: true, schedule_published: true },
  { slug: 'colts-neck', name: 'Colts Neck', is_conference_member: true, schedule_published: true },
];
const team = gender => ({ sport: 'Swimming', gender, level: 'Varsity', season: 'Winter' });
const boys = {
  id: 'boys-home', school_id: 'marlboro', game_date: '2027-12-08', start_time: '16:00:00', home_away: 'Home',
  opponent_school_id: 'colts-neck', opponent_name: null, location: 'Marlboro Natatorium', status: 'Scheduled',
  revision: 1, updated_at: '2027-11-01T12:00:00Z', notes: 'Boys warm up at 3:15.', teams: team('Boys'),
  transportation: { bus_departure: '14:30:00', pickup_location: 'Front lot', return_time: '18:30:00' },
};
const girls = { ...boys, id: 'girls-home', revision: 2, updated_at: '2027-11-02T12:00:00Z', notes: 'Girls warm up at 3:30.',
  teams: team('Girls'), transportation: { bus_departure: '14:45:00', pickup_location: 'Front lot', return_time: '18:30:00' } };
const school = { scope: 'school', school: 'marlboro' };
// Feeds fold long lines; unfold them before reading a description.
const unfold = feed => feed.replace(/\r\n /g, '');

test('a school calendar shows matching boys and girls meets once, keeping each team\'s notes and bus', () => {
  const schedule = publicSchedule(schools, [boys, girls], school);
  assert.equal(schedule.events.length, 1);
  const [meet] = schedule.events;
  assert.equal(meet.title, 'Boys & Girls Varsity Swimming vs. Colts Neck');
  assert.equal(meet.gender, BOTH_GENDERS);
  assert.deepEqual(meet.genders, ['Boys', 'Girls']);
  assert.equal(meet.id, 'boys-home+girls-home');
  assert.equal(meet.revision, 3);
  assert.equal(meet.updated_at, girls.updated_at);
  assert.equal(meet.notes, 'Boys: Boys warm up at 3:15.\nGirls: Girls warm up at 3:30.');
  assert.equal(meet.transportation, undefined);
  assert.deepEqual(meet.teams.map(item => item.transportation.bus_departure), ['14:30:00', '14:45:00']);
  const feed = unfold(buildCalendar(schedule));
  assert.match(feed, /SUMMARY:Boys & Girls Varsity Swimming vs. Colts Neck/);
  assert.match(feed, /Boys bus departure: 2:30 PM ET/);
  assert.match(feed, /Girls bus departure: 2:45 PM ET/);
});

test('one shared bus and the same notes stay a single line', () => {
  const [meet] = publicSchedule(schools, [boys, { ...girls, notes: boys.notes, transportation: boys.transportation }], school).events;
  assert.equal(meet.notes, boys.notes);
  assert.deepEqual(meet.transportation, boys.transportation);
  const feed = unfold(buildCalendar(publicSchedule(schools, [boys, { ...girls, notes: boys.notes, transportation: boys.transportation }], school)));
  assert.match(feed, /\\nBus departure: 2:30 PM ET/);
  assert.doesNotMatch(feed, /(Boys|Girls) bus departure/);
});

test('any other difference, or a one-gender calendar, keeps the two entries', () => {
  for (const change of [{ start_time: '17:00:00' }, { location: 'Colts Neck Pool' }, { status: 'Postponed' },
    { game_type: 'Scrimmage' }, { teams: { ...team('Girls'), level: 'JV' } }, { opponent_school_id: null, opponent_name: 'Ranney' }]) {
    assert.equal(publicSchedule(schools, [boys, { ...girls, ...change }], school).events.length, 2, JSON.stringify(change));
  }
  const onlyGirls = publicSchedule(schools, [boys, girls], { ...school, gender: 'Girls' }).events;
  assert.deepEqual(onlyGirls.map(event => [event.gender, event.title]), [['Girls', 'Girls Varsity Swimming vs. Colts Neck']]);
  // Two boys' entries never combine with each other.
  assert.equal(publicSchedule(schools, [boys, { ...boys, id: 'boys-again' }], school).events.length, 2);
});

test('the conference calendar combines matched boys and girls meets', () => {
  const away = game => ({ ...game, id: game.id.replace('home', 'away'), school_id: 'colts-neck', home_away: 'Away', opponent_school_id: 'marlboro' });
  const events = publicSchedule(schools, [boys, girls, away(boys), away(girls)], { scope: 'conference' }).events;
  assert.equal(events.length, 1);
  assert.equal(events[0].title, 'Boys & Girls Varsity Swimming · Colts Neck at Marlboro');
  assert.equal(events[0].matched, true);
});

test('a Boys and Girls conference default shows once, and only for a team that has not posted', () => {
  const directory = [schools[0], { ...schools[1], on_platform: false }];
  const master = { id: 'builder-m-1', home: 'marlboro', away: 'colts-neck', date: '2027-12-08', sport: 'Swimming',
    gender: 'Boys and Girls', level: 'Varsity', season: 'Winter', revision: 1, updated_at: '2027-11-01T12:00:00Z' };
  const both = publicSchedule(directory, [], { scope: 'conference' }, [], [], [master]).events;
  assert.deepEqual(both.map(event => [event.gender, event.title]),
    [[BOTH_GENDERS, 'Boys & Girls Varsity Swimming · Colts Neck at Marlboro']]);
  // Marlboro posted the boys' meet: it is listed by Marlboro, and only the girls' default remains.
  const after = publicSchedule(directory, [boys], { scope: 'conference' }, [], [], [master]).events;
  // The untimed default sorts ahead of the timed listing on the same day.
  assert.deepEqual(after.map(event => [event.gender, Boolean(event.builder_default)]), [['Girls', true], ['Boys', false]]);
});

test('only the chosen sports combine: meet sports by default, others when the office adds them', () => {
  const hoops = game => ({ ...game, notes: '', teams: { ...game.teams, sport: game.teams.gender + ' Basketball' } });
  assert.equal(publicSchedule(schools, [hoops(boys), hoops(girls)], school).events.length, 2);
  const chosen = publicSchedule(schools, [hoops(boys), hoops(girls)], school, [], [], [], ['Swimming', 'Basketball']).events;
  assert.deepEqual(chosen.map(event => event.title), ['Boys & Girls Varsity Basketball vs. Colts Neck']);
  // Old track spellings count as Track; an empty list combines nothing.
  const track = game => ({ ...game, teams: { ...game.teams, sport: 'Winter Track and Field' } });
  assert.equal(publicSchedule(schools, [track(boys), track(girls)], school).events.length, 1);
  assert.equal(publicSchedule(schools, [boys, girls], school, [], [], [], []).events.length, 2);
  // One school's teams may be spelled differently ("Swimming" and "Girls Swimming").
  const spelled = publicSchedule(schools, [boys, { ...girls, teams: { ...girls.teams, sport: 'Girls Swimming' } }], school).events;
  assert.deepEqual(spelled.map(event => [event.title, event.sport]), [['Boys & Girls Varsity Swimming vs. Colts Neck', 'Swimming']]);
});
