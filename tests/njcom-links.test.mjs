// Checks the NJ.com destinations, calendar-year boundary and public mapping lookup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const scripts = await Promise.all(['team-info', 'njcom-links'].map(name =>
  readFile(new URL('../js/' + name + '.js', import.meta.url), 'utf8')));
const home = 'https://highschoolsports.nj.com/school/marlboro-marlboro';
const school = { school_id: 'marlboro', njcom_slug: 'marlboro-marlboro', enabled: true, verification_status: 'verified' };
const sport = { sport_key: 'baseball', njcom_slug: 'baseball', enabled: true, verification_status: 'verified' };
const offering = { school_id: 'marlboro', sport_key: 'baseball', academic_year_start: 2025,
  offered: true, enabled: true, verification_status: 'verified' };
function setup(extra = {}) {
  const context = vm.createContext({ URL, AbortSignal, Date, ...extra });
  for (const script of scripts) vm.runInContext(script, context);
  return context;
}

test('school and verified season URLs use the selected academic year', () => {
  const api = setup();
  assert.equal(api.njcomSchoolUrl(school), home);
  assert.equal(api.njcomSportUrl(school, sport, offering, 2025), home + '/baseball/season/2025-2026');
  const wrestling = { ...sport, sport_key: 'boys-wrestling', njcom_slug: 'wrestling' };
  const winter = { ...offering, sport_key: wrestling.sport_key, academic_year_start: 2026 };
  assert.equal(api.njcomSportUrl(school, wrestling, winter, 2026), home + '/wrestling/season/2026-2027');
  for (const [date, expected] of [['2026-06-30', 2025], ['2026-07-01', 2026], ['2027-01-07', 2026],
    ['2027-04-16', 2026], [new Date(2026, 6, 1), 2026]]) {
    assert.equal(api.njcomAcademicYear(date), expected);
  }
});

test('a school fallback never presents a guessed season or overrides a disabled link', () => {
  const { njcomCoverageLink: link } = setup();
  for (const offer of [{ ...offering, academic_year_start: null }, { ...offering, verification_status: 'candidate' }]) {
    assert.equal(link(school, sport, offer, 2025)?.label, 'NJ.com school coverage');
  }
  assert.equal(link(school, sport, offering, 2026)?.url, home);
  for (const offer of [null, { ...offering, offered: false }, { ...offering, enabled: false },
    { ...offering, school_id: 'colts-neck' }, { ...offering, sport_key: 'softball' }]) {
    assert.equal(link(school, sport, offer, 2025), null);
  }
  assert.equal(link(school, { ...sport, enabled: false }, offering, 2025), null);
  assert.equal(link({ ...school, verification_status: 'candidate' }, sport, offering, 2025), null);
});

test('approved overrides allow a co-op destination and require its exact season', () => {
  const api = setup();
  const hostSchool = 'https://highschoolsports.nj.com/school/co-op-host';
  assert.equal(api.njcomSchoolUrl({ ...school, homepage_override: hostSchool }), hostSchool);
  const url = hostSchool + '/baseball/season/2025-2026';
  assert.equal(api.njcomSportUrl(school, sport, { ...offering, url_override: url }, 2025), url);
  assert.equal(api.njcomSportUrl(school, sport, { ...offering, url_override: url.replace('2025-2026','2024-2025') }, 2025), null);
});

test('only exact HTTPS school and consecutive season paths can be saved or shown', () => {
  const api = setup();
  for (const bad of [home.replace('https:', 'http:'), home.replace('//','//user@'), home.replace('.com/', '.com:443/'),
    home.replace('.com/', '.com.example/'), home + '/%2F', home + '?next=x', home + '#news',
    home + '/a/..', home + '\\extra', home + '/baseball/season/2025-2027', home + '\n']) {
    assert.equal(api.njcomSafeUrl(bad, 'school'), null, bad);
    assert.equal(api.njcomSafeUrl(bad, 'sport'), null, bad);
  }
});

test('database responses take precedence over the built-in pilot, including empty or disabled records', async () => {
  let requests = 0;
  let response = Response.json([]);
  const api = setup({ njcomPilotMappings: { schools: [school], sports: [sport], offerings: [offering] },
    shoreSupabase: { url: 'https://example.invalid', publishableKey: 'public' }, fetch: async url => {
      assert.equal(new URL(url).hostname, 'example.invalid');
      requests++;
      return response;
    } });
  assert.equal((await api.loadNjcomMappings('marlboro', { sample: true })).school.school_id, 'marlboro');
  assert.equal(requests, 0);
  assert.equal((await api.loadNjcomMappings('marlboro')).school, null);
  response = Response.json([{ ...school, enabled: false, offerings: [] }]);
  assert.equal((await api.loadNjcomMappings('marlboro')).school.enabled, false);
  response = Response.json({ code: 'PGRST205' }, { status: 404 });
  assert.equal((await api.loadNjcomMappings('marlboro')).school.school_id, 'marlboro');
  response = new Response(null, { status: 503 });
  assert.equal((await api.loadNjcomMappings('marlboro')).school, null);
});
