// Handles read-only public calendar requests and one consistent server-side data projection.
import { parseOptions, publicSchedule, pageSchedule, buildCalendar } from './calendar.mjs';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };

export function createHandler(load, now = () => new Date()) {
  return async request => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response('Calendar requests must use GET.', { status: 405, headers: { ...cors, Allow: 'GET, HEAD, OPTIONS' } });
    }
    let options;
    try { options = parseOptions(new URL(request.url)); }
    catch (error) { return new Response(error.message, { status: 400, headers: cors }); }
    try {
      const { schools, games, seasons = [], updates = [], tournament_games = [], tournaments = [], moves = [], builder_games = [],
        combined_sports, meets = [] } = await load(options);
      if (options.school && !schools.some(school => school.slug === options.school)) {
        return new Response('School not found.', { status: 404, headers: cors });
      }
      const schedule = pageSchedule({ ...publicSchedule(schools, games, options, tournament_games, moves, builder_games, combined_sports, meets),
        seasons, updates, tournaments }, options, now());
      const json = options.format === 'json';
      const body = json ? JSON.stringify(schedule) : buildCalendar(schedule);
      return new Response(request.method === 'HEAD' ? null : body, {
        headers: { ...cors, 'Content-Type': json ? 'application/json; charset=utf-8' : 'text/calendar; charset=utf-8',
          ...(!json ? { 'Content-Disposition': 'inline; filename="shore-calendar.ics"' } : {}) },
      });
    } catch {
      return new Response('The schedule could not be loaded. Please try again later.', { status: 503, headers: cors });
    }
  };
}

// Every read starts at once, so a calendar waits for the slowest one instead of all of them in turn.
export function databaseLoader(base, key) {
  const headers = { apikey: key, Authorization: 'Bearer ' + key };
  const call = (name, body) => fetch(new URL('/rest/v1/rpc/' + name, base), {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  // Rows from a small table, or null when it can't be read; the calendar works without them.
  const rows = async path => {
    const response = await fetch(new URL('/rest/v1/' + path, base), { headers, signal: AbortSignal.timeout(15000) }).catch(() => null);
    return response?.ok ? response.json() : null;
  };
  const published = async school => {
    const response = await call('read_published_schedule', { p_school: school });
    if (!response.ok) throw new Error('Calendar data unavailable.');
    return response.json();
  };
  // Notes which schools follow other schools' schedules. Before that database update there are none.
  const mark = (data, following) => {
    const slugs = new Set((following ?? []).map(row => row.slug));
    if (slugs.size) data.schools = data.schools.map(school => slugs.has(school.slug) ? { ...school, follows_schedules: true } : school);
    return data;
  };
  const schedule = async options => {
    const followers = rows('schools?select=slug&follows_schedules=eq.true');
    if (options.scope !== 'school') return mark(...await Promise.all([published(null), followers]));
    const [data, following] = await Promise.all([published(options.school), followers]);
    mark(data, following);
    // A school that doesn't use the calendar, or follows other schools' schedules, also shows the games those schools
    // posted, which only the conference-wide read has. Its own tournaments and history stay as read above.
    const school = data.schools?.find(item => item.slug === options.school);
    if (!school?.is_conference_member || (school.on_platform !== false && !school.follows_schedules)) return data;
    const everyone = mark(await published(null), following);
    return { ...data, schools: everyone.schools,
      games: [...data.games, ...everyone.games.filter(game => game.school_id !== options.school)],
      moves: [...(data.moves ?? []), ...(everyone.moves ?? [])] };
  };
  const builderDefaults = async () => {
    const response = await call('read_schedule_builder_defaults', {});
    if (response.ok) return response.json();
    // Rolling deployment: a missing optional RPC keeps the established public calendar working.
    if (response.status !== 404) throw new Error('Conference assignments unavailable.');
    return null;
  };
  return async options => {
    const [data, defaults, combined, meets] = await Promise.all([
      schedule(options),
      options.scope === 'conference' ? builderDefaults() : null,
      // Sports whose matching boys' and girls' entries show as one. Without the table the built-in list applies.
      rows('calendar_combined_sports?select=sport'),
      // Conference meets (championships). Without the table there are none.
      rows('conference_meets?select=id,revision,document,updated_at'),
    ]);
    if (defaults) data.builder_games = defaults;
    if (combined) data.combined_sports = combined.map(row => row.sport);
    if (meets) data.meets = meets;
    return data;
  };
}
