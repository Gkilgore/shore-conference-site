// Checks the public endpoint at its data boundary without contacting a live database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, databaseLoader } from '../supabase/functions/public-calendar/handler.mjs';
import { publicSchedule } from '../supabase/functions/public-calendar/calendar.mjs';

const schools = [{ slug: 'marlboro', name: 'Marlboro', schedule_published: false, is_conference_member: true }];
const request = query => new Request('https://example.org/public-calendar?' + query);

test('unpublished subscriptions are valid empty calendars, allowing clients to remove old events', async () => {
  const handle = createHandler(async () => ({ schools, games: [] }));
  const response = await handle(request('school=marlboro'));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/calendar/);
  assert.doesNotMatch(await response.text(), /BEGIN:VEVENT/);
  const json = await handle(request('school=marlboro&format=json'));
  assert.equal((await json.json()).published, false);
});

test('bad selectors and write methods never reach the database', async () => {
  const handle = createHandler(() => { throw new Error('Must not read'); });
  assert.equal((await handle(request('scope=private'))).status, 400);
  assert.equal((await handle(new Request('https://example.org', { method: 'POST' }))).status, 405);
});

test('database failure returns an error, not an empty feed that would clear subscriptions', async () => {
  const handle = createHandler(() => { throw new Error('PRIVATE DATABASE DETAILS'); });
  const response = await handle(request('school=marlboro'));
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /PRIVATE|BEGIN:VCALENDAR/);
});

test('subscriptions are served inline; .ics downloads are gone; unknown school returns 404', async () => {
  const handle = createHandler(async () => ({ schools, games: [] }));
  const response = await handle(request('school=marlboro'));
  assert.match(response.headers.get('content-disposition'), /^inline; filename="shore-calendar.ics"/);
  assert.equal((await handle(request('school=marlboro&download=1'))).status, 400, 'the one-time copy is the Subscribe page PDF');
  assert.equal((await handle(request('school=missing'))).status, 404);
});

test('published season and update metadata reach school JSON without entering ICS content', async () => {
  const seasons=[{season:'Spring',season_year:2034,teams:[{team_id:'v',sport:'Soccer',gender:'Girls',level:'Varsity'}]}];
  const updates=[{id:1,kind:'team_posted',season:'Spring',season_year:2034,occurred_at:'2034-03-01T12:00:00Z'}];
  const handle=createHandler(async()=>({schools,games:[],seasons,updates}));
  const data=await (await handle(request('school=marlboro&format=json'))).json();
  assert.deepEqual(data.seasons,seasons);
  assert.deepEqual(data.updates,updates);
  assert.doesNotMatch(await (await handle(request('school=marlboro'))).text(),/team_posted/);
});

test('the complete publication and separate builder defaults are read without a 1000-row truncation', async t => {
  let calls=0;
  t.mock.method(globalThis,'fetch',async (url,request) => {
    calls++;
    if (url.pathname.endsWith('/read_schedule_builder_defaults')) return Response.json([]);
    if (url.pathname.endsWith('/schools')) return new Response('no such column',{status:400});
    if (url.pathname.endsWith('/calendar_combined_sports')) return Response.json([{sport:'Swimming'},{sport:'Basketball'}]);
    if (url.pathname.endsWith('/conference_meets')) return Response.json([{id:'m1',revision:1,document:{}}]);
    assert.equal(url.pathname,'/rest/v1/rpc/read_published_schedule');
    assert.equal(request.method,'POST');
    assert.deepEqual(JSON.parse(request.body),{p_school:null});
    return Response.json({schools:[],games:Array.from({length:1500},(_,id)=>({id}))});
  });
  const data=await databaseLoader('https://example.org','server-only')({scope:'conference'});
  assert.equal(data.games.length,1500);
  assert.deepEqual(data.combined_sports,['Swimming','Basketball']);
  assert.deepEqual(data.meets,[{id:'m1',revision:1,document:{}}]);
  assert.equal(calls,5);
});

test('missing combined-sports and meets tables keep the calendar working', async t => {
  t.mock.method(globalThis,'fetch',async url => /calendar_combined_sports|conference_meets|\/schools$/.test(url.pathname)
    ? new Response('missing',{status:404}) : Response.json({schools:[],games:[]}));
  const data=await databaseLoader('https://example.org','server-only')({scope:'school',school:'marlboro'});
  assert.equal(data.combined_sports,undefined);
  assert.equal(data.meets,undefined);
});

test('public calendars use approved copies even when the working game is changed', async t => {
  const payload = { id: 'game-1', school_id: 'marlboro', team_id: 'team-1', game_date: '2031-09-01',
    start_time: '15:00:00', home_away: 'Home', opponent_name: 'Visitor', location: 'Main field',
    status: 'Scheduled', teams: { sport: 'Soccer', gender: 'Girls', level: 'Varsity', season: 'Fall' } };
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.pathname.endsWith('/rpc/read_published_schedule')) return Response.json({
      schools:[{slug:'marlboro',name:'Marlboro',is_conference_member:true,schedule_published:true}],
      games:[{...payload,revision:2,updated_at:'2031-08-01T12:00:00Z'}],
    });
    if (Number(url.searchParams.get('offset'))) return Response.json([]);
    const table = url.pathname.split('/').at(-1);
    return Response.json({
      schools: [{ slug: 'marlboro', name: 'Marlboro', is_conference_member: true, schedule_published: false }],
      team_publications: [{ id: 'pub-1', school_id: 'marlboro', team_id: 'team-1', season_year: 2031 }],
      published_games: [{ id: 'game-1', school_id: 'marlboro', team_id: 'team-1', season_year: 2031,
        payload, revision: 2, updated_at: '2031-08-01T12:00:00Z' }],
      games: [{ ...payload, start_time: '18:00:00', revision: 3 }],
    }[table]);
  });
  const options = { scope: 'school', school: 'marlboro' };
  const data = await databaseLoader('https://example.org', 'server-only')(options);
  const calendar = publicSchedule(data.schools, data.games, options);
  assert.equal(calendar.published, true);
  assert.equal(calendar.events.length, 1);
  assert.equal(calendar.events[0].start, '2031-09-01T15:00:00');
  assert.equal(calendar.events[0].revision, 2);
});

test('a school that does not use the calendar also reads the games posted against it, and nobody else pays for that read', async t => {
  const schools = active => [{ slug: 'marlboro', name: 'Marlboro', is_conference_member: true, schedule_published: true, on_platform: true },
    { slug: 'colts-neck', name: 'Colts Neck', is_conference_member: true, schedule_published: false, on_platform: active }];
  const game = (id, opponent) => ({ id, school_id: 'marlboro', opponent_school_id: opponent, home_away: 'Home', game_date: '2026-11-09',
    status: 'Scheduled', teams: { sport: 'Soccer' } });
  const load = async (active, following = []) => {
    const asked = [];
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      if (url.pathname.endsWith('/schools')) return Response.json(following);
      if (!String(url).endsWith('/read_published_schedule')) return Response.json([]);
      const school = JSON.parse(init.body).p_school;
      asked.push(school);
      return Response.json(school ? { schools: schools(active), games: [], moves: [], updates: ['own'] }
        : { schools: schools(active), games: [game('one', 'colts-neck'), game('two', 'holmdel')], updates: [],
          moves: [{ game_id: 'one', from_date: '2026-11-01' }, { game_id: 'two', from_date: '2026-11-01' }] });
    });
    return { data: await databaseLoader('https://example.org', 'server-only')({ scope: 'school', school: 'colts-neck' }), asked };
  };
  const off = await load(false);
  assert.deepEqual(off.asked, ['colts-neck', null]);
  assert.deepEqual([off.data.games, off.data.moves].map(rows => rows.map(row => row.id ?? row.game_id)), [['one', 'two'], ['one', 'two']]);
  const shown = data => publicSchedule(data.schools, data.games, { scope: 'school', school: 'colts-neck' }, [], data.moves).events.map(event => event.id);
  assert.deepEqual(shown(off.data), ['one-colts-neck-moved', 'one-colts-neck']);
  assert.deepEqual(off.data.updates, ['own']);
  const on = await load(true);
  assert.deepEqual(on.asked, ['colts-neck']);
  assert.deepEqual(on.data.games, []);
  // A school that uses the calendar but follows other schools' schedules reads them too.
  const follows = await load(true, [{ slug: 'colts-neck' }]);
  assert.deepEqual(follows.asked, ['colts-neck', null]);
  assert.deepEqual(shown(follows.data), ['one-colts-neck-moved', 'one-colts-neck']);
});
