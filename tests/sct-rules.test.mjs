// AD Resources → SCT Rules and Regulations: staff only, between the Quick Chart and Gold Pass, laid out like Divisions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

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
