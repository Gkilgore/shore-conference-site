// Tests the list of pages for search engines: it matches the school and sport data and the site's one address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkAddress, siteAddress, sitemapPages, sitemapText, withAddress } from '../tools/update-sitemap.mjs';

test('sitemap.xml matches the schools and sports; if this fails, run: node tools/update-sitemap.mjs', () => {
  const saved = readFileSync(new URL('../sitemap.xml', import.meta.url), 'utf8');
  assert.equal(saved.replaceAll('\r\n', '\n'), sitemapText(siteAddress(), sitemapPages()));
});

test('the sitemap lists each school and tournament once, and no duplicate views', () => {
  const pages = sitemapPages();
  assert.equal(new Set(pages).size, pages.length);
  for (const page of ['', 'school.html?school=marlboro', 'sport.html?sport=boys-soccer', 'sport.html?sport=boys-soccer&tournament=coaches-cup',
    'sport.html?sport=bowling']) assert.ok(pages.includes(page), page);
  assert.ok(!pages.some(page => /tournament=sct|year=|event=|admin|committee|404/.test(page)));
});

test('a new site address must be a full https address ending in a slash', () => {
  assert.equal(checkAddress('https://example.com/'), 'https://example.com/');
  for (const wrong of ['http://example.com/', 'https://example.com', 'https://example.com/index.html', 'https://example.com/?a=1', 'example.com']) {
    assert.throws(() => checkAddress(wrong), wrong);
  }
});

test('changing the address also moves the error page’s links, there and back', () => {
  const page = readFileSync(new URL('../404.html', import.meta.url), 'utf8');
  const paths = text => [...text.matchAll(/\b(?:href|src)="(\/[^"]*)"/g)].map(match => match[1]);
  const folder = new URL(siteAddress()).pathname;
  assert.ok(paths(page).length > 5 && paths(page).every(path => path.startsWith(folder)));
  const moved = withAddress(page, siteAddress(), 'https://example.com/conference/', '404.html');
  assert.ok(paths(moved).every(path => path.startsWith('/conference/')));
  assert.equal(withAddress(moved, 'https://example.com/conference/', siteAddress(), '404.html'), page);
});
