// Checks who the schedule email goes to, that nobody is emailed twice, and what the office is told when it fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHandler } from '../supabase/functions/schedule-email/handler.mjs';

const build = '497f6eca-6276-4993-bfeb-53cbbbba6f08';
const config = { supabaseUrl: 'https://example.supabase.co', publishableKey: 'sb_publishable_test',
  resendApiKey: 're_test', fromAddress: 'schedules@example.org' };
const schedule = { sport: 'Girls Soccer', gender: 'Girls', level: 'Varsity', division: 'B North' };
const people = [
  { email: 'ad@marlboro.example.org', school_id: 'marlboro', school_name: 'Marlboro', games: 12, on_platform: true },
  { email: 'ad@howell.example.org', school_id: 'howell', school_name: 'Howell', games: 1, on_platform: false },
];
const request = (body = { build_id: build }, token = 'staff-token') => new Request('https://example.org/functions/v1/schedule-email', {
  method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {}, body: JSON.stringify(body) });

function backend({ recipients = people, user = 'office@example.org', lookup, provider, record, ...options } = {}) {
  const batches = [], recorded = [], tokens = new Set();
  const fetcher = async (input, init = {}) => {
    const url = new URL(input);
    if (url.hostname === 'api.resend.com') {
      assert.equal(url.pathname, '/emails/batch');
      batches.push({ key: init.headers['Idempotency-Key'], messages: JSON.parse(init.body) });
      return provider ?? Response.json({ data: [] });
    }
    tokens.add(init.headers.Authorization);
    if (url.pathname === '/auth/v1/user') return Response.json({ email: user, email_confirmed_at: '2031-01-01' });
    if (url.pathname.endsWith('/schedule_email_recipients')) return lookup ?? Response.json({ schedule, recipients });
    if (url.pathname.endsWith('/record_schedule_emails')) { recorded.push(JSON.parse(init.body)); return record ?? Response.json(1); }
    throw new Error('Unexpected request to ' + url.href);
  };
  return { handler: createHandler({ ...config, ...options, fetcher }), batches, recorded, tokens };
}

test('each AD gets one email naming their school and what to do, and it is recorded', async () => {
  const { handler, batches, recorded, tokens } = backend();
  const response = await handler(request());
  assert.deepEqual([response.status, await response.json()], [200, { sent: 2 }]);
  const [marlboro, howell] = batches[0].messages;
  assert.deepEqual([marlboro.to, marlboro.reply_to, marlboro.from], [['ad@marlboro.example.org'], 'office@example.org', 'schedules@example.org']);
  assert.equal(marlboro.subject, 'Conference schedule: Girls Varsity Soccer · B North · Marlboro');
  assert.match(marlboro.text, /12 games\.[\s\S]*post the games to your school calendar[\s\S]*admin\.html/);
  assert.match(howell.text, /: 1 game\.[\s\S]*see, print or download/);
  assert.doesNotMatch(howell.text, /post the games/);
  assert.deepEqual(recorded, [{ p_build: build, p_sent: people.map(({ school_id, email }) => ({ school_id, email })) }]);
  // Everything is read and recorded with the caller's own sign-in.
  assert.deepEqual([...tokens], ['Bearer staff-token']);
});

test('nobody left to email sends nothing, and a repeat uses the same delivery key', async () => {
  const none = backend({ recipients: [] });
  assert.deepEqual(await (await none.handler(request())).json(), { sent: 0 });
  assert.equal(none.batches.length + none.recorded.length, 0);
  const one = backend(), two = backend();
  await one.handler(request()); await two.handler(request());
  assert.equal(one.batches[0].key, two.batches[0].key);
});

test('another office account trying again never emails the ADs twice, and fills in the missing record', async () => {
  const first = backend({ record: Response.json({}, { status: 500 }) });
  assert.equal((await first.handler(request())).status, 502);
  const again = backend({ user: 'other@example.org', provider: Response.json({ name: 'invalid_idempotent_request' }, { status: 409 }) });
  assert.equal((await again.handler(request())).status, 200);
  assert.equal(again.batches[0].key, first.batches[0].key);
  assert.equal(again.recorded.length, 1);
  const busy = backend({ provider: Response.json({ name: 'concurrent_idempotent_requests' }, { status: 409 }) });
  assert.equal((await busy.handler(request())).status, 502);
  assert.equal(busy.recorded.length, 0);
});

test('a refused, unsigned, unconfigured or failed request never records an email', async () => {
  const cases = [[backend(), request({ build_id: build, email: 'x@example.org' }), 400], [backend(), request({ build_id: '1' }), 400],
    [backend(), request(undefined, null), 401], [backend({ resendApiKey: undefined }), request(), 503],
    [backend({ lookup: Response.json({}, { status: 403 }) }), request(), 403],
    [backend({ provider: Response.json({}, { status: 500 }) }), request(), 502]];
  for (const [f, sent, status] of cases) {
    assert.equal((await f.handler(sent)).status, status);
    assert.equal(f.recorded.length, 0);
  }
  assert.equal(cases[4][0].batches.length, 0);
});

test('the office is told plainly what happened, and a failure never undoes the send', async () => {
  const source = readFileSync(new URL('../js/schedule-builder-store.js', import.meta.url), 'utf8');
  const store = invoke => vm.runInNewContext(source + '\nstartScheduleBuilderStore')({ functions: { invoke } });
  const failed = body => ({ error: { context: { json: async () => body } } });
  assert.equal((await store(async () => ({ data: { sent: 6 } })).email(build)).text, '6 ADs were emailed.');
  assert.equal((await store(async () => ({ data: { sent: 1 } })).email(build)).text, '1 AD was emailed.');
  const setup = await store(async () => failed({ error: 'Email isn’t set up yet.' })).email(build);
  assert.equal(setup.text, 'The ADs weren’t all emailed because email isn’t set up yet. They still see the schedule when they sign in.');
  for (const invoke of [async () => { throw new Error('offline'); }, async () => ({ error: {} }), async () => failed({})]) {
    const result = await store(invoke).email(build);
    assert.deepEqual([result.ok, result.text], [false, 'The ADs weren’t all emailed. They still see the schedule when they sign in.']);
  }
});
