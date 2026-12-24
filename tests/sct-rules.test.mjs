// AD Resources → SCT Rules and Regulations: staff only, between the Quick Chart and Gold Pass, laid out like Divisions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('the tab sits between the Quick Chart and Gold Pass in AD Resources', () => {
  const admin = read('admin.html');
  const tabs = [...admin.matchAll(/id="ad-resources-tab-([\w-]+)"/g)].map(match => match[1]);
  assert.deepEqual(tabs, ['quick-chart', 'sct-rules', 'gold-pass']);
  assert.match(admin, />SCT Rules and Regulations</);
  assert.match(admin, /<section id="sct-rules"[^>]*role="tabpanel"[^>]*hidden>/);
  assert.match(read('js/staff-schedule.js'), /adResourcesSections = \['quick-chart', 'sct-rules', 'gold-pass'\]/);
});

test('it is not on the public site: only the staff dashboard loads it', () => {
  const pages = readdirSync(new URL('..', import.meta.url)).filter(name => name.endsWith('.html'));
  for (const page of pages) {
    const html = read(page);
    assert.equal(html.includes('staff-sct-rules.js'), page === 'admin.html', page);
  }
});

test('it draws the Divisions page’s season groups and opens a pop-up per sport', () => {
  const script = read('js/staff-sct-rules.js');
  assert.match(script, /liveDivisionGroups\(shoreConferenceResources\.divisionLists\)/);
  assert.match(script, /'division-teams'/);
  assert.match(script, /aria-haspopup', 'dialog'/);
  assert.match(script, /Coming soon/);
});

// The upload checks and grouping have no page access, so they run here.
const sandbox = vm.createContext({});
vm.runInContext(read('js/staff-sct-rules.js'), sandbox);
const helpers = code => vm.runInContext(code, sandbox);

test('the conference office uploads a PDF per sport, up to 10 MB; a new upload replaces the old one on the tile', () => {
  assert.equal(helpers("sctRulesSport('Boys Soccer')"), 'boys-soccer');
  assert.equal(helpers("sctRulesSport('Girls Wrestling')"), 'girls-wrestling');
  const problems = file => JSON.parse(helpers(`JSON.stringify(sctRulesUploadProblems(${file}))`));
  assert.deepEqual(problems('null'), ['Choose a PDF file.']);
  assert.deepEqual(problems("{ name: 'rules.pdf', type: 'application/pdf', size: 2048 }"), []);
  assert.deepEqual(problems("{ name: 'rules.docx', type: 'application/msword', size: 2048 }"), ['The file must be a PDF.']);
  assert.deepEqual(problems("{ name: 'rules.pdf', type: 'application/pdf', size: 11 * 1024 * 1024 }"), ['The file is larger than 10 MB.']);
  assert.deepEqual(problems("{ name: 'rules.pdf', type: 'application/pdf', size: 0 }"), ['The file is empty.']);
  const grouped = JSON.parse(helpers(`JSON.stringify(sctRulesBySport([
    { id: 'a', sport: 'baseball', added: '2026-03-01T10:00:00Z' },
    { id: 'b', sport: 'baseball', added: '2026-12-21T10:00:00Z' },
    { id: 'c', sport: 'softball', added: '2026-05-01T10:00:00Z' }]))`));
  assert.deepEqual(grouped.baseball.map(row => row.id), ['b', 'a'], 'newest first: the tile shows b and keeps a');
  assert.deepEqual(grouped.softball.map(row => row.id), ['c']);
});

test('only the conference office view uploads; a posted PDF opens straight into a new tab through a signed link', () => {
  assert.match(read('js/staff-schedule.js'), /startSctRules\(document\.getElementById\('sct-rules'\), \{ client, canEdit: \(\) => conferenceView\(\) \}\)/);
  const script = read('js/staff-sct-rules.js');
  assert.match(script, /if \(canEdit\(\) && client\)/);
  assert.match(script, /createSignedUrls\(paths, 3600\)/, 'one batch of hour-long links');
  assert.match(script, /if \(latest && !canEdit\(\)\) return fileLink\(/, 'an AD opens a posted PDF from the tile in one click');
  assert.match(script, /link\.target = '_blank'/);
  assert.doesNotMatch(script, /document\.html/, 'not through the public document viewer (Alexa, December 22)');
  assert.doesNotMatch(read('js/document.js'), /sct/i);
  const migration = read('supabase/migrations/20261221120000_sct_rule_documents.sql');
  assert.match(migration, /values \('sct-rules', 'sct-rules', false, 10485760, array\['application\/pdf'\]\)/, 'a private bucket');
  assert.doesNotMatch(migration, /to anon/, 'the public reads nothing');
  assert.doesNotMatch(migration, /for (update|delete) to authenticated using \(shore_private\.can_manage_documents\(\)\);/, 'listings are never edited or removed');
});

test('no public upload takes tournament rules: they go in AD Resources only', () => {
  assert.match(read('js/staff-documents.js'), /Object\.keys\(documentTypeTabs\)\.filter\(type => type !== 'Tournament regulations'\)/);
  const editor = read('js/staff-tournament-editor.js');
  assert.doesNotMatch(editor, /'Tournament regulations'/);
  assert.doesNotMatch(editor, /uploadControl\([^)]*regulations/);
  assert.match(editor, /Upload them in AD Resources/);
});
