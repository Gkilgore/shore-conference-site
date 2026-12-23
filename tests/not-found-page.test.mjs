// The "Page not found" page can appear at any depth, so a relative link on it would break.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../404.html', import.meta.url), 'utf8');

test('the not-found page uses full paths, loads no scripts and stays out of search', () => {
  const links = [...html.matchAll(/\b(?:href|src)="([^"]+)"/g)].map(match => match[1]).filter(link => link !== '#main');
  const base = links.find(link => link.endsWith('css/site.css')).slice(0, -'css/site.css'.length);
  assert.match(base, /^\/(?:[\w-]+\/)?$/);
  assert.ok(links.length > 10);
  for (const link of links) assert.ok(link.startsWith(base), link);
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /<meta name="robots" content="noindex">/);
});
