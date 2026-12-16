// Website updates → Shore Conference Athletic Hall of Fame: edited like About, shown on the public Information page.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(read('js/site-pages.js') + ';this.api = { hallOfFameDefaultBlocks, sitePageBlockTypes };', context);
const { hallOfFameDefaultBlocks, sitePageBlockTypes } = context.api;

test('the editor starts from the built-in page: Coming soon! as Big text', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(hallOfFameDefaultBlocks)), [{ type: 'callout', text: 'Coming soon!' }]);
  assert.equal(sitePageBlockTypes.callout.label, 'Big text');
  const page = read('resources.html');
  const section = page.slice(page.indexOf('id="hall-of-fame"'), page.indexOf('</section>', page.indexOf('id="hall-of-fame"')));
  assert.match(section, /<p class="coming-soon">Coming soon!<\/p>/);
});

test('the database allows the hall-of-fame page; the public page shows a published one', () => {
  const migration = read('supabase/migrations/20261217120000_hall_of_fame_page.sql');
  assert.match(migration, /'quick-chart', 'hall-of-fame'\)/);
  assert.match(read('js/resources.js'), /loadPublishedSitePage\('hall-of-fame'\)/);
});

test('Website updates has every element the Hall of Fame editor needs, and the sections match the public tabs', () => {
  const admin = read('admin.html');
  for (const name of ['blocks', 'status', 'banner', 'toolbar', 'confirm', 'edit', 'publish', 'publish-view', 'undo', 'discard', 'done', 'versions', 'version-list']) {
    assert.match(admin, new RegExp('id="hof-' + name + '"'), name);
  }
  const tabs = [...admin.matchAll(/id="website-tab-([\w-]+)"/g)].map(match => match[1]);
  assert.deepEqual(tabs, ['about', 'history', 'hall-of-fame', 'documents', 'njcom']);
  for (const name of ['about', 'history', 'hall-of-fame', 'documents']) assert.match(admin, new RegExp('id="website-' + name + '-editor"'), name);
  assert.match(read('js/staff-schedule.js'), /startStaffWebsite\(client, \{ slug: 'hall-of-fame', prefix: 'hof'/);
});
