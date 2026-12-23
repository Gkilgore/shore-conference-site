// Pages that read from Supabase on load open that connection early, to the same address the scripts use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('the early connection goes to the Supabase address in js/supabase-config.js', () => {
  const address = read('js/supabase-config.js').match(/url: '([^']+)'/)[1];
  for (const page of ['index', 'calendar', 'school', 'sport', 'tournaments', 'divisions', 'resources', 'subscribe', 'tournament']) {
    const links = [...read(page + '.html').matchAll(/<link rel="preconnect" href="([^"]+)" crossorigin>/g)].map(match => match[1]);
    assert.deepEqual(links, [address], page + '.html');
  }
});
