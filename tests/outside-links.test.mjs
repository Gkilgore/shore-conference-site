// Tests that links leaving the site open in a new tab, and that saved PDFs open in the site's own viewer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const pages = readdirSync(new URL('..', import.meta.url)).filter(name => name.endsWith('.html'))
  .filter(name => !/http-equiv="refresh"/.test(read(name)) && !['inside.html', 'team-prep-mockup.html'].includes(name));

test('every page loads the outside-links helper', () => {
  for (const page of pages) assert.match(read(page), /<script defer src="js\/outside-links\.js"><\/script>/, page);
});

test('the helper opens other websites in a new tab and leaves on-site, mailto and chosen-target links alone', () => {
  const source = read('js/outside-links.js');
  assert.match(source, /link\.hasAttribute\('target'\)/);
  assert.match(source, /\^https\?:/);
  assert.match(source, /new URL\(link\.href\)\.host !== location\.host/);
  assert.match(source, /link\.target = '_blank'/);
  assert.match(source, /'noopener'/);
  assert.match(source, /opens in a new tab/);
  assert.match(source, /MutationObserver/);
});

test('sport pages send their saved PDFs through the site viewer', () => {
  const sport = read('sport.html');
  assert.ok(sport.indexOf('js/document-links.js') > sport.indexOf('js/sport-page.js'));
});
