// Exercises calendar feed identity, matching, publication and iCalendar interoperability.
import test from 'node:test';
import assert from 'node:assert/strict';
import { publicSchedule, buildCalendar, parseOptions } from '../supabase/functions/public-calendar/calendar.mjs';

const schools = [
  { slug: 'marlboro', name: 'Marlboro', is_conference_member: true, schedule_published: true },
  { slug: 'colts-neck', name: 'Colts Neck', is_conference_member: true, schedule_published: true },
  { slug: 'shore-regional', name: 'Shore Regional', is_conference_member: true, schedule_published: false },
];
const home = {
  id: 'game-one', school_id: 'marlboro', team_id: 'team-one', game_date: '2026-11-09', start_time: '15:45:00',
  home_away: 'Home', opponent_school_id: 'colts-neck', opponent_name: null, location: 'Marlboro Turf',
  status: 'Scheduled', revision: 1, updated_at: '2026-11-06T12:00:00Z', notes: 'Arrive early.',
  teams: { sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' },
  transportation: { bus_departure: '14:00:00', pickup_location: 'School lot', return_time: '19:00:00',
    early_dismissal_time: '13:15:00', notes: 'PRIVATE' },
};
const away = { ...home, id: 'game-two', school_id: 'colts-neck', home_away: 'Away', opponent_school_id: 'marlboro' };
const options = { scope: 'school', school: 'marlboro' };
const project = (games, opts = options, directory = schools) => publicSchedule(directory, games, opts);

test('fictional games keep their deployed DEMO label on school and conference calendars and feeds', () => {
  const demo = { ...home, notes: 'DEMO ONLY: fictional presentation game.' };
  for (const schedule of [project([demo]), project([demo, away], { scope: 'conference' })]) {
    assert.match(schedule.events[0].title, /^\[DEMO\] /);
    assert.match(buildCalendar(schedule), /SUMMARY:\[DEMO\] /);
  }
  assert.doesNotMatch(project([home]).events[0].title, /^\[DEMO\]/);
});

test('public school and conference events retain the home-side value for calendar labels', () => {
  const homeEvent = project([home]).events[0];
  const awayEvent = project([away], {scope: 'school', school: 'colts-neck'}).events[0];
  const conferenceEvent = project([home, away], {scope: 'conference'}).events[0];
  assert.equal(homeEvent.home_away, 'Home');
  assert.equal(awayEvent.home_away, 'Away');
  assert.equal(conferenceEvent.home_away, 'Home');
});

test('rescheduling updates the same UID and sequence, with Eastern daylight-saving timezone', () => {
  const before = buildCalendar(project([home]));
  const after = buildCalendar(project([{ ...home, revision: 2, game_date: '2027-03-15', start_time: '16:30:00' }]));
  assert.match(before, /UID:school-game-one@shore-calendar/);
  assert.match(after, /UID:school-game-one@shore-calendar/);
  assert.match(after, /SEQUENCE:2\r\n/);
  assert.match(before, /DTSTART;TZID=America\/New_York:20261109T154500/);
  assert.match(after, /DTSTART;TZID=America\/New_York:20270315T163000/);
  assert.match(after, /RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU/);
  assert.match(after, /RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU/);
});

test('early dismissal appears on the owning school calendar and feed only when entered', () => {
  const schoolSchedule = project([home]);
  assert.equal(schoolSchedule.events[0].transportation.early_dismissal_time, '13:15:00');
  assert.match(buildCalendar(schoolSchedule), /Early dismissal: 1:15 PM ET/);

  const noEarlyDismissal = project([{ ...home, transportation: { ...home.transportation, early_dismissal_time: null } }]);
  assert.equal(Object.hasOwn(noEarlyDismissal.events[0].transportation, 'early_dismissal_time'), false);
  assert.doesNotMatch(buildCalendar(noEarlyDismissal), /Early dismissal/);

  const conferenceSchedule = project([home, away], { scope: 'conference' });
  assert.equal(Object.hasOwn(conferenceSchedule.events[0], 'transportation'), false);
  assert.doesNotMatch(buildCalendar(conferenceSchedule), /Early dismissal/);
});

test('cancellation and postponement preserve event identity', () => {
  const canceled = buildCalendar(project([{ ...home, status: 'Canceled', revision: 3 }]));
  assert.match(canceled, /UID:school-game-one@shore-calendar/);
  assert.match(canceled, /STATUS:CANCELLED/);
  const postponed = buildCalendar(project([{ ...home, status: 'Postponed' }]));
  assert.match(postponed, /STATUS:TENTATIVE/);
  assert.match(postponed, /Postponed/);
});

test('TBD game times appear as all-day entries in school feeds', () => {
  const schedule = project([{ ...home, start_time: null }]);
  assert.equal(schedule.events[0].start, '2026-11-09');
  assert.doesNotMatch(schedule.events[0].title, / · TBD/);
  const ics = buildCalendar(schedule);
  assert.match(ics, /DTSTART;VALUE=DATE:20261109\r\nDTEND;VALUE=DATE:20261110/);
  assert.match(ics, /SUMMARY:Girls Varsity Soccer vs\. Colts Neck · TBD/);
  assert.doesNotMatch(ics, /DTSTART;TZID=America\/New_York:20261109T/);
});

test('unpublished school returns an empty calendar without leaking game or bus fields', () => {
  const result = project([{ ...home, school_id: 'shore-regional' }], { scope: 'school', school: 'shore-regional' });
  assert.equal(result.published, false);
  assert.deepEqual(result.events, []);
  assert.doesNotMatch(buildCalendar(result), /BEGIN:VEVENT|Arrive early|School lot/);
});

test('conference requires two published members and mirrored entries, and keeps changed games', () => {
  const opts = { scope: 'conference' };
  assert.equal(project([home, away], opts).events.length, 1);
  for (const change of [
    { game_date: '2026-11-10' },
    { home_away: 'Home' },
    { opponent_school_id: 'shore-regional' }, { teams: { ...away.teams, gender: 'Boys' } },
    { teams: { ...away.teams, level: 'JV' } }, { teams: { ...away.teams, sport: 'Tennis' } },
  ]) assert.equal(project([home, { ...away, ...change }], opts).events.length, 0);
  for (const status of ['Canceled', 'Postponed']) {
    for (const pair of [[home, { ...away, status }], [{ ...home, status }, away]]) {
      const events = project(pair, opts).events;
      assert.equal(events.length, 1);
      assert.equal(events[0].status, status);
      assert.ok(events[0].title.endsWith(' · ' + status));
    }
  }
  assert.equal(project([{ ...home, status: 'Postponed' }, { ...away, status: 'Canceled' }], opts).events[0].status, 'Canceled');
  assert.equal(project([home], opts).events.length, 0);
  assert.equal(project([home, away], opts, schools.map(s => ({ ...s, schedule_published: false }))).events.length, 0);
  assert.equal(project([{ ...home, start_time: null }, { ...away, start_time: null }], opts).events.length, 0);
});

test('when two schools list a game differently, the conference calendar shows the home school\'s version', () => {
  const show = (games, directory) => project(games, { scope: 'conference' }, directory).events;
  const agreed = show([home, away])[0];
  for (const change of [{ start_time: '16:00:00' }, { start_time: null }, { location: 'Another field' },
    { start_time: '16:00:00', location: '', teams: { ...away.teams, sport: 'Girls Soccer' } }]) {
    const events = show([home, { ...away, ...change }]);
    assert.equal(events.length, 1);
    assert.deepEqual([events[0].start, events[0].location, events[0].title], ['2026-11-09T15:45:00', 'Marlboro Turf', agreed.title]);
    // The same identity as when they agree, so a subscribed calendar updates the game instead of adding one.
    assert.equal(events[0].id, agreed.id);
    assert.equal(events[0].matched, undefined);
  }
  // The home school's own change shows, and a cancellation by either school does too.
  assert.equal(show([{ ...home, start_time: '17:00:00' }, away])[0].start, '2026-11-09T17:00:00');
  assert.equal(show([home, { ...away, start_time: '16:00:00', status: 'Canceled' }])[0].status, 'Canceled');
  // A move only the visitor recorded is not pinned on the home school's version.
  assert.equal(publicSchedule(schools, [home, { ...away, start_time: '16:00:00' }], { scope: 'conference' }, [],
    [{ game_id: away.id, from_date: '2026-11-05', from_time: null }]).events.length, 1);
  // Each school's own calendar still says what that school entered.
  assert.equal(project([home, { ...away, start_time: '16:00:00' }], { scope: 'school', school: 'colts-neck' }).events[0].start, '2026-11-09T16:00:00');
});

test('games listed differently are never shown twice or paired with the wrong game', () => {
  const show = games => project(games, { scope: 'conference' }, schools.map(school => ({ ...school, schedule_published: true })))
    .events.map(event => event.start.slice(11, 16) + ' ' + event.status);
  // A doubleheader: one game agrees, the other differs.
  const late = { start_time: '18:00:00' };
  assert.deepEqual(show([home, away, { ...home, id: 'late-home', ...late }, { ...away, id: 'late-away', start_time: '18:30:00' }]),
    ['15:45 Scheduled', '18:00 Scheduled']);
  assert.deepEqual(show([home, away, { ...home, id: 'late-home', ...late }]), ['15:45 Scheduled']);
  // A school's entry typed twice, and a visitor's old canceled entry beside its new one.
  assert.deepEqual(show([home, { ...home, id: 'typed-twice' }, away, { ...away, id: 'other', start_time: '16:00:00' }]), ['15:45 Scheduled']);
  assert.deepEqual(show([home, { ...away, id: 'a-old', start_time: '14:00:00', status: 'Canceled' }, { ...away, start_time: '16:00:00' }]),
    ['15:45 Scheduled']);
  // A tri-meet both visitors list differently is still one event.
  const third = { opponent_school_id: 'shore-regional', opponent_name: null };
  assert.deepEqual(show([{ ...home, extra_opponents: [third] }, { ...away, start_time: '16:00:00' },
    { ...away, id: 'game-three', school_id: 'shore-regional', start_time: '16:15:00' }]), ['15:45 Scheduled']);
});

test('an enrolled nonmember school can publish its calendar without entering the conference calendar', () => {
  const directory = [...schools, {
    slug: 'north-harbor', name: 'North Harbor High School',
    is_conference_member: false, schedule_published: true,
  }];
  const externalHome = {
    ...home, id: 'outside-home', school_id: 'north-harbor', opponent_school_id: 'marlboro',
    opponent_name: null, home_away: 'Home',
  };
  const memberAway = {
    ...home, id: 'member-away', opponent_school_id: 'north-harbor', home_away: 'Away',
  };
  assert.equal(project([externalHome], {scope: 'school', school: 'north-harbor'}, directory).events.length, 1);
  assert.equal(project([externalHome, memberAway], {scope: 'conference'}, directory).events.length, 0);
});

test('conference omits all transportation; school projection omits staff-only fields', () => {
  const conference = JSON.stringify(project([home, away], { scope: 'conference' }));
  assert.doesNotMatch(conference, /14:00|School lot|19:00|13:15|PRIVATE|transportation/);
  const own = JSON.stringify(project([home]));
  assert.match(own, /School lot|13:15/);
  assert.doesNotMatch(own, /PRIVATE/);
  assert.doesNotMatch(JSON.stringify(project([home], { ...options, school: 'colts-neck' })), /School lot/);
});

test('duplicate school entries produce one conference event with a deterministic UID', () => {
  const games = [home, { ...home, id: 'home-duplicate' }, away, { ...away, id: 'away-duplicate' }];
  const first = project(games, { scope: 'conference' });
  const reversed = project(games.toReversed(), { scope: 'conference' });
  assert.equal(first.events.length, 1);
  assert.equal(reversed.events.length, 1);
  assert.equal(first.events[0].id, reversed.events[0].id);
});

test('team filters combine sport, gender, level and season without limiting calendar dates', () => {
  const games = [home, { ...home, id: 'boys', teams: { ...home.teams, gender: 'Boys' } },
    { ...home, id: 'future', game_date: '2027-11-10' }];
  const result = project(games, { ...options, sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' });
  assert.deepEqual(result.events.map(e => e.id), ['game-one', 'future']);
  assert.equal(project(games, { ...options, sport: 'Tennis' }).events.length, 0);
});

test('calendar text cannot inject properties and physical lines respect 75 UTF-8 octets', () => {
  const text = 'Field, 1; East\\West\r\nBEGIN:VEVENT\n' + 'é🏈'.repeat(80);
  const ics = buildCalendar(project([{ ...home, location: text }]));
  assert.equal((ics.match(/\r\nBEGIN:VEVENT\r\n/g) || []).length, 1);
  assert.match(ics.replace(/\r\n /g, ''), /LOCATION:Field\\, 1\\; East\\\\West\\nBEGIN:VEVENT\\n/);
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('invalid scopes, extra parameters and malformed selectors are rejected', () => {
  assert.throws(() => parseOptions(new URL('https://example.org/?scope=staff')));
  assert.throws(() => parseOptions(new URL('https://example.org/?scope=school')));
  assert.throws(() => parseOptions(new URL('https://example.org/?school=marlboro&select=*')));
  assert.throws(() => parseOptions(new URL('https://example.org/?school=marlboro&school=colts-neck')));
  assert.throws(() => parseOptions(new URL('https://example.org/?school=marlboro&gender=unknown')));
  assert.equal(parseOptions(new URL('https://example.org/?school=marlboro&sport=Ice%20Hockey')).sport, 'Ice Hockey');
});

test('a postponed game posted at a new slot leaves a note on its old date for the website only', () => {
  const moved = { ...home, game_date: '2026-11-12', start_time: '16:00:00' };
  const moves = [{ game_id: home.id, from_date: '2026-11-09', from_time: '15:45:00' }];
  const schedule = publicSchedule(schools, [moved], options, [], moves);
  assert.equal(schedule.events.length, 2);
  const [note, game] = schedule.events;
  assert.equal(note.start, '2026-11-09T15:45:00');
  assert.equal(note.status, 'Moved');
  assert.deepEqual(note.moved_to, { start: '2026-11-12T16:00:00', text: 'Nov 12, 4:00 PM' });
  assert.match(note.title, /Moved to Nov 12, 4:00 PM$/);
  assert.equal(note.transportation, undefined, 'the note carries no bus details');
  assert.deepEqual(game.moved_from, { date: '2026-11-09', time: '15:45:00', text: 'Nov 9, 3:45 PM' });
  const feed = buildCalendar(schedule);
  assert.equal(feed.match(/BEGIN:VEVENT/g).length, 1, 'subscribed calendars only see the game move');
  assert.ok(feed.includes('Originally Nov 9\\, 3:45 PM.'), 'the moved game says where it was');
  assert.doesNotMatch(feed, /-moved@/);
});

test('a conference game shows a move recorded by either school, and nothing without one', () => {
  const movedHome = { ...home, game_date: '2026-11-12' };
  const movedAway = { ...away, game_date: '2026-11-12' };
  const conference = { scope: 'conference' };
  const withMove = publicSchedule(schools, [movedHome, movedAway], conference, [],
    [{ game_id: away.id, from_date: '2026-11-09', from_time: null }]);
  assert.equal(withMove.events.length, 2);
  assert.equal(withMove.events[0].start, '2026-11-09');
  assert.equal(withMove.events[0].moved_to.text, 'Nov 12, 3:45 PM');
  assert.equal(withMove.events[1].moved_from.text, 'Nov 9, time TBD');
  assert.equal(publicSchedule(schools, [movedHome, movedAway], conference).events.length, 1);
  assert.equal(publicSchedule(schools, [home], options, [], [{ game_id: 'other-game', from_date: '2026-11-01' }]).events.length, 1);
});

// One-school listings: Colts Neck has no AD account, so Marlboro's posted entry shows by itself.
const optedOut = schools.map(school => ({ ...school, on_platform: school.slug !== 'colts-neck' }));

test('an old reciprocal entry from an off-platform school does not override the active school listing', () => {
  const [event] = project([home, { ...away, status: 'Canceled' }], { scope: 'conference' }, optedOut).events;
  assert.deepEqual(event.listed_by, { school: 'marlboro', name: 'Marlboro' });
  assert.equal(event.matched, undefined);
  assert.equal(event.status, 'Scheduled');
  assert.equal(event.id, home.id);
});

test('an off-platform home entry cannot claim the active away school listing', () => {
  const directory = schools.map(school => ({ ...school, on_platform: school.slug !== 'marlboro' }));
  const [event] = project([home, away], { scope: 'conference' }, directory).events;
  assert.deepEqual(event.listed_by, { school: 'colts-neck', name: 'Colts Neck' });
  assert.equal(event.id, away.id);
  assert.equal(event.matched, undefined);
});

test('old reciprocal entries from two off-platform schools do not appear on the conference calendar', () => {
  const directory = schools.map(school => ({ ...school, on_platform: false }));
  assert.equal(project([home, away], { scope: 'conference' }, directory).events.length, 0);
});

test('a game against a conference school that is not on the platform is listed by the posting school', () => {
  const events = project([home], { scope: 'conference' }, optedOut).events;
  assert.equal(events.length, 1);
  assert.equal(events[0].title, 'Girls Varsity Soccer · Colts Neck at Marlboro');
  assert.deepEqual(events[0].listed_by, { school: 'marlboro', name: 'Marlboro' });
  assert.equal(events[0].matched, undefined);
  assert.deepEqual(events[0].schools, ['marlboro', 'colts-neck']);
  assert.match(buildCalendar(project([home], { scope: 'conference' }, optedOut)).replace(/\r\n /g, ''),
    /DESCRIPTION:Arrive early\.\\nListed by Marlboro\./);
});

test('an away listing is written from the home school side and keeps the posting school\'s location', () => {
  const awayOnly = { ...home, home_away: 'Away', location: 'Colts Neck Field 2' };
  const [event] = project([awayOnly], { scope: 'conference' }, optedOut).events;
  assert.equal(event.title, 'Girls Varsity Soccer · Marlboro at Colts Neck');
  assert.deepEqual(event.schools, ['colts-neck', 'marlboro']);
  assert.equal(event.location, 'Colts Neck Field 2');
  assert.equal(event.home_away, 'Away');
});

test('schools on the platform still need both entries, and older data without the flag is unchanged', () => {
  assert.equal(project([home], { scope: 'conference' }).events.length, 0);
  const onPlatform = schools.map(school => ({ ...school, on_platform: true }));
  assert.equal(project([home], { scope: 'conference' }, onPlatform).events.length, 0);
  const [matched] = project([home, away], { scope: 'conference' }, onPlatform).events;
  assert.equal(matched.listed_by, undefined);
  assert.equal(matched.matched, true);
  assert.equal(project([home]).events[0].matched, undefined);
});

test('one-school listings need a posted schedule, a conference opponent and a start time', () => {
  const unpublished = optedOut.map(school => school.slug === 'marlboro' ? { ...school, schedule_published: false } : school);
  assert.equal(project([home], { scope: 'conference' }, unpublished).events.length, 0);
  assert.equal(project([{ ...home, start_time: null }], { scope: 'conference' }, optedOut).events.length, 0);
  const nonmember = optedOut.map(school => school.slug === 'colts-neck' ? { ...school, is_conference_member: false } : school);
  assert.equal(project([home], { scope: 'conference' }, nonmember).events.length, 0);
  assert.equal(project([home, { ...home, id: 'game-copy' }], { scope: 'conference' }, optedOut).events.length, 1);
});

test('a sport calendar finds games however the school typed the sport', () => {
  const boys = { ...home, id: 'game-boys', teams: { sport: 'Boys Basketball', gender: 'Boys', level: 'Varsity', season: 'Winter' } };
  const girls = { ...home, id: 'game-girls', teams: { sport: 'basketball', gender: 'Girls', level: 'Varsity', season: 'Winter' } };
  const ids = opts => project([home, boys, girls], { ...options, ...opts }).events.map(event => event.id).sort();
  assert.deepEqual(ids({ sport: 'Basketball' }), ['game-boys', 'game-girls']);
  assert.deepEqual(ids({ sport: 'Basketball', gender: 'Boys' }), ['game-boys']);
  assert.deepEqual(ids({ sport: 'Boys Basketball' }), ['game-boys', 'game-girls']);
  assert.deepEqual(ids({ sport: 'Soccer' }), ['game-one']);
});

test('a scrimmage is labeled in the event and its title; older games without a type are regular games', () => {
  const scrimmage = { ...home, game_type: 'Scrimmage' };
  const event = project([scrimmage]).events[0];
  assert.equal(event.game_type, 'Scrimmage');
  assert.match(event.title, / · Scrimmage$/);
  assert.match(buildCalendar(project([scrimmage])), /SUMMARY:.* · Scrimmage/);
  const old = project([home]).events[0];
  assert.equal(old.game_type, 'Game');
  assert.doesNotMatch(old.title, /Scrimmage/);
  // A postponed scrimmage keeps both words, the type first.
  assert.match(project([{ ...scrimmage, status: 'Postponed' }]).events[0].title, / · Scrimmage · Postponed$/);
});

test('a matched game is a scrimmage when either school marked it one, and then stays off the conference calendar', () => {
  for (const [homeType, awayType, listed] of [['Scrimmage', 'Game', false], ['Game', 'Scrimmage', false],
    ['Game', 'Game', true], [undefined, undefined, true]]) {
    const events = project([{ ...home, game_type: homeType }, { ...away, game_type: awayType }], { scope: 'conference' }).events;
    assert.equal(events.length, listed ? 1 : 0, homeType + '/' + awayType);
    if (listed) assert.equal(events[0].game_type, 'Game');
  }
});

test('a multi-team event names every team on a school calendar', () => {
  const quad = { ...home, extra_opponents: [{ opponent_school_id: 'shore-regional' }, { opponent_name: 'Holy Spirit' }] };
  const event = project([quad]).events[0];
  assert.match(event.title, /Soccer vs\. Colts Neck, Shore Regional & Holy Spirit$/);
  assert.deepEqual(event.schools, ['marlboro', 'colts-neck', 'shore-regional']);
  const awayQuad = { ...away, extra_opponents: [{ opponent_school_id: 'shore-regional' }] };
  assert.match(project([awayQuad], { scope: 'school', school: 'colts-neck' }).events[0].title, /at Marlboro \(with Shore Regional\)$/);
  // One opponent reads as it always has.
  assert.match(project([home]).events[0].title, /Soccer vs\. Colts Neck$/);
});

test('a tri-meet shows once on the conference calendar, under the host, whoever entered it', () => {
  const directory = schools.map(school => ({ ...school, schedule_published: true }));
  const host = { ...home, extra_opponents: [{ opponent_school_id: 'shore-regional' }] };
  const visitorOne = { ...away, id: 'cn-entry' };
  const visitorTwo = { ...away, id: 'sr-entry', school_id: 'shore-regional' };
  const events = publicSchedule(directory, [host, visitorOne, visitorTwo], { scope: 'conference' }).events;
  assert.equal(events.length, 1);
  assert.match(events[0].title, /· Colts Neck & Shore Regional at Marlboro$/);
  // Only the second visitor entered it: still one listing, paired through the extra team.
  const onlySecond = publicSchedule(directory, [host, visitorTwo], { scope: 'conference' }).events;
  assert.equal(onlySecond.length, 1);
  assert.equal(onlySecond[0].matched, true);
});

test('the conference calendar shows varsity by default, other levels on request, never scrimmages; school calendars keep all', () => {
  const jv = team => ({ ...team, teams: { ...team.teams, level: 'JV' } });
  const jvHome = { ...jv(home), id: 'jv-one' };
  const jvAway = { ...jv(away), id: 'jv-two' };
  const freshman = { ...home, id: 'fr-one', teams: { ...home.teams, level: 'Freshman' } };
  const conference = project([home, away, jvHome, jvAway, freshman], { scope: 'conference' });
  assert.deepEqual(conference.events.map(event => event.level), ['Varsity']);
  // Asking for a level shows that level; level=All shows every level, named "All levels".
  assert.deepEqual(project([home, away, jvHome, jvAway], { scope: 'conference', level: 'JV' }).events.map(event => event.level), ['JV']);
  const all = project([home, away, jvHome, jvAway, freshman], { scope: 'conference', level: 'All' });
  assert.deepEqual(all.events.map(event => event.level).sort(), ['JV', 'Varsity']);
  assert.equal(all.name, 'Shore Conference \u00b7 All levels');
  // A one-school listing (opponent not on the platform) follows the same rule.
  const offPlatform = schools.map(school => ({ ...school, on_platform: school.slug !== 'colts-neck' }));
  assert.deepEqual(project([home, jvHome], { scope: 'conference' }, offPlatform).events.map(event => event.level), ['Varsity']);
  // A scrimmage, marked by either school, stays off the conference calendar.
  const scrimmageHome = { ...home, id: 'scrim-one', game_date: '2026-11-12', game_type: 'Scrimmage' };
  const scrimmageAway = { ...away, id: 'scrim-two', game_date: '2026-11-12' };
  assert.deepEqual(project([home, away, scrimmageHome, scrimmageAway], { scope: 'conference' }).events.map(event => event.start),
    ['2026-11-09T15:45:00']);
  assert.deepEqual(project([home, away, scrimmageHome, scrimmageAway], { scope: 'conference', level: 'All' }).events.map(event => event.start),
    ['2026-11-09T15:45:00']);
  // The school's own calendar is untouched.
  assert.deepEqual(project([home, jvHome, freshman]).events.map(event => event.level).sort(), ['Freshman', 'JV', 'Varsity']);
  assert.equal(project([home, scrimmageHome]).events.filter(event => event.game_type === 'Scrimmage').length, 1);
});

test('divisional games are marked on school and conference calendars and in feeds; others are not', () => {
  const divisional = { ...home, divisional: true };
  const schoolEvent = project([divisional]).events[0];
  assert.equal(schoolEvent.divisional, true);
  assert.match(buildCalendar(project([divisional])).replace(/\r\n /g, ''), /DESCRIPTION:[^\r\n]*Divisional game: counts toward the division title\./);
  // A matched conference game is divisional when either school's posted entry came from the conference schedule.
  assert.equal(project([home, { ...away, divisional: true }], { scope: 'conference' }).events[0].divisional, true);
  assert.equal(project([home]).events[0].divisional, undefined);
  assert.equal(project([home, away], { scope: 'conference' }).events[0].divisional, undefined);
  assert.doesNotMatch(buildCalendar(project([home])), /Divisional/);
  // The title is unchanged so subscribed calendars are not cluttered.
  assert.equal(schoolEvent.title, project([home]).events[0].title);
});

// A school that doesn't use the calendar: its own page follows the schools that do.
const coltsNeck = { scope: 'school', school: 'colts-neck' };

test('a posted game shows on the page of a school that does not use the calendar, from its side', () => {
  const schedule = project([home], coltsNeck, optedOut.map(school => ({ ...school, schedule_published: school.slug === 'marlboro' })));
  const [event] = schedule.events;
  assert.equal(schedule.events.length, 1);
  assert.equal(schedule.published, true);
  assert.equal(event.title, 'Girls Varsity Soccer at Marlboro');
  assert.deepEqual([event.home_away, event.school, event.location, event.not_confirmed_by], ['Away', 'colts-neck', 'Marlboro Turf', 'Colts Neck']);
  assert.equal(event.transportation, undefined);
  const feed = buildCalendar(schedule).replace(/\r\n /g, '');
  assert.match(feed, /UID:school-game-one-colts-neck@shore-calendar/);
  assert.match(feed, /Not confirmed by Colts Neck\./);
  assert.doesNotMatch(feed, /Bus departure|PRIVATE/);
});

test('an edit, a postponement and a removal by the active school carry over', () => {
  const show = game => project(game ? [game] : [], coltsNeck, optedOut).events;
  assert.equal(show({ ...home, start_time: '17:00:00' })[0].start, '2026-11-09T17:00:00');
  assert.equal(show({ ...home, status: 'Postponed' })[0].status, 'Postponed');
  assert.equal(show({ ...home, home_away: 'Away', location: 'Colts Neck Turf' })[0].title, 'Girls Varsity Soccer vs. Marlboro');
  assert.deepEqual(show(null), []);
});

test('an old entry from before the school left gives way to the active school\'s version', () => {
  const ids = games => project(games, coltsNeck, optedOut).events.map(event => event.id);
  assert.deepEqual(ids([{ ...home, start_time: '17:00:00' }, away]), ['game-one-colts-neck']);
  // Also after the active school moves the game to another day, or removes it.
  assert.deepEqual(ids([{ ...home, game_date: '2026-11-20' }, away]), ['game-one-colts-neck']);
  assert.deepEqual(ids([away]), []);
  // Its games against schools nobody else posts for stay.
  assert.deepEqual(ids([{ ...away, id: 'outside', opponent_school_id: null, opponent_name: 'Princeton' }]), ['outside']);
});

test('two schools that both use the calendar never change each other\'s', () => {
  const events = project([home], coltsNeck, schools.map(school => ({ ...school, on_platform: true }))).events;
  assert.deepEqual(events, []);
  assert.deepEqual(project([home], coltsNeck).events, []);
});

test('a multi-team event shows once, with the host as the opponent', () => {
  const directory = schools.map(school => ({ ...school, schedule_published: true, on_platform: school.slug !== 'colts-neck' }));
  const host = { ...home, opponent_school_id: 'shore-regional', extra_opponents: [{ opponent_school_id: 'colts-neck', opponent_name: null }] };
  const visitor = { ...away, id: 'game-three', school_id: 'shore-regional', extra_opponents: [{ opponent_school_id: 'colts-neck', opponent_name: null }] };
  for (const games of [[host, visitor], [visitor]]) {
    const events = project(games, coltsNeck, directory).events;
    assert.deepEqual(events.map(event => event.title), ['Girls Varsity Soccer at Marlboro (with Shore Regional)']);
  }
});

// Colts Neck uses the calendar but follows other schools' schedules (School settings, Schedule).
const follower = schools.map(school => ({ ...school, on_platform: true, ...(school.slug === 'colts-neck' ? { follows_schedules: true } : {}) }));

test('when one school follows, the other school\'s version shows, home or away', () => {
  const conference = games => project(games, { scope: 'conference' }, follower).events;
  const page = games => project(games, coltsNeck, follower).events;
  const late = { start_time: '17:00:00', location: 'Colts Neck Turf' };
  // Marlboro runs its schedule here and is the visitor; Colts Neck is home and lists something else.
  const visiting = { ...home, home_away: 'Away', ...late }, hosting = { ...away, home_away: 'Home' };
  const [event, ...more] = conference([visiting, hosting]);
  assert.deepEqual(more, []);
  assert.deepEqual([event.start, event.location, event.title], ['2026-11-09T17:00:00', 'Colts Neck Turf', 'Girls Varsity Soccer · Marlboro at Colts Neck']);
  const [own, ...others] = page([visiting, hosting]);
  assert.deepEqual(others, []);
  assert.deepEqual([own.start, own.home_away, own.not_confirmed_by], ['2026-11-09T17:00:00', 'Home', undefined]);
  // It also shows when the following school hasn't entered it, and at home.
  assert.equal(conference([home]).length, 1);
  assert.equal(page([home])[0].title, 'Girls Varsity Soccer at Marlboro');
  // Marlboro's own page never changes.
  assert.equal(project([visiting, hosting], options, follower).events[0].start, '2026-11-09T17:00:00');
});

test('a following school keeps its other games, and its bus for the same time', () => {
  const page = games => project(games, coltsNeck, follower).events;
  // The other school hasn't posted this team's games: the entry stays on its own page.
  assert.deepEqual(page([away]).map(event => event.id), ['game-two']);
  // It has, and this one was removed: the page follows.
  assert.deepEqual(page([away, { ...home, id: 'later', game_date: '2026-11-20' }]).map(event => event.id), ['later-colts-neck']);
  assert.deepEqual(page([{ ...away, id: 'outside', opponent_school_id: null, opponent_name: 'Princeton' }, home]).map(event => event.id).sort(),
    ['game-one-colts-neck', 'outside']);
  assert.equal(page([home, away])[0].transportation.bus_departure, '14:00:00');
  assert.equal(page([{ ...home, start_time: '17:00:00' }, away])[0].transportation, undefined);
  assert.equal(page([home])[0].transportation, undefined, 'never the other school\'s bus');
});

test('following applies only between unlike schools', () => {
  const both = follower.map(school => ({ ...school, follows_schedules: true }));
  // Two following schools work as two ordinary ones do.
  assert.equal(project([home, away], { scope: 'conference' }, both).events[0].matched, true);
  assert.deepEqual(project([home], coltsNeck, both).events, []);
  // A following school still leads a school that doesn't use the calendar at all.
  const off = follower.map(school => school.slug === 'marlboro' ? { ...school, on_platform: false } : school);
  assert.equal(project([home, away], { scope: 'conference' }, off).events[0].id, 'game-two');
  assert.equal(project([away], options, off).events[0].not_confirmed_by, 'Marlboro');
});

test('a conference assignment stays until the school that runs its schedule posts the game', () => {
  const master = { id: 'm', home: 'colts-neck', away: 'marlboro', date: '2026-11-09', sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' };
  const show = games => publicSchedule(follower, games, { scope: 'conference' }, [], [], [master]).events.map(event => event.id);
  assert.deepEqual(show([{ ...away, home_away: 'Home' }]), ['m']);
  assert.deepEqual(show([{ ...home, home_away: 'Away' }]), ['game-one']);
});
