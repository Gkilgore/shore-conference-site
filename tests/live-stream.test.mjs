// Tests school live stream links: the link checker, the database rules, and where the button and staff tab sit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({ URL });
vm.runInContext(read('js/live-stream-links.js'), sandbox);
const check = value => JSON.parse(vm.runInContext(`JSON.stringify(liveStreamLink(${JSON.stringify(value)}))`, sandbox));

test('a live stream link is saved as a full https address', () => {
  assert.equal(check('https://www.nfhsnetwork.com/schools/marlboro').url, 'https://www.nfhsnetwork.com/schools/marlboro');
  assert.equal(check('  www.youtube.com/@marlboro/live ').url, 'https://www.youtube.com/@marlboro/live');
  assert.equal(check('http://example.org/stream?team=1').url, 'https://example.org/stream?team=1');
  assert.equal(check('HTTPS://WWW.Example.org').url, 'https://www.example.org/');
});

test('anything that is not a web page link is refused with a sentence to fix it', () => {
  for (const bad of ['', 'not a link', 'javascript:alert(1)', 'ftp://example.org/x', 'https://user:pass@example.org/',
    'https://localhost/x', 'https://10.0.0.1/x', 'mailto:ad@example.org', 'https://exa mple.org']) {
    assert.match(check(bad).problem ?? '', /Paste the full web address/, bad);
  }
  assert.match(check('https://example.org/' + 'a'.repeat(300)).problem, /too long/);
});

test('the database keeps one public link per school, edited by the same staff as social media', () => {
  const sql = read('supabase/migrations/20261205162601_school_live_streams.sql');
  assert.match(sql, /school_id text primary key references public\.schools\(slug\)/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /grant select \(school_id, url\) on public\.school_live_streams to anon, authenticated/);
  for (const action of ['insert', 'update', 'delete']) {
    assert.match(sql, new RegExp('for ' + action + ' to authenticated[\\s\\S]*?can_manage_social\\(school_id\\)'), action);
  }
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*\banon\b/);
  // The database check accepts what the link checker writes.
  const pattern = new RegExp(sql.match(/url ~ '([^']+)'/)[1].replace('[^[:space:]]', '[^\\s]'));
  for (const good of ['https://www.nfhsnetwork.com/schools/marlboro', 'www.youtube.com/@marlboro/live', 'example.org']) {
    assert.match(check(good).url, pattern, good);
  }
});

test('the Live stream link sits under Subscribe and School’s Athletic Site in the side column; the staff tab sits in School settings', () => {
  const school = read('school.html');
  const actions = school.match(/<nav class="school-links"[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.ok(actions.indexOf('subscribe-calendar') < actions.indexOf('school-site-link'));
  assert.ok(actions.indexOf('school-site-link') < actions.indexOf('id="school-stream-link"'));
  assert.match(actions, /id="school-stream-link"[^>]*target="_blank" rel="noopener" hidden>Live stream</);
  assert.ok(school.indexOf('js/live-stream-links.js') < school.indexOf('js/school.js'));
  const admin = read('admin.html');
  assert.match(admin, /id="settings-tab-stream"[^>]*>Live Stream Link</);
  assert.match(admin, /id="settings-stream"[^>]*role="tabpanel"/);
  assert.match(read('js/staff-schedule.js'), /settingsSections = \['branding', 'venues', 'opponents', 'social', 'stream', 'schedule'\]/);
});
