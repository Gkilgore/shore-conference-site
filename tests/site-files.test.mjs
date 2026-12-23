// Every file a page, script or stylesheet names is in the repository, so nothing on the site leads to a missing file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { siteAddress } from '../tools/update-sitemap.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const list = (folder, ending) => readdirSync(new URL(folder, root)).filter(name => name.endsWith(ending)).map(name => folder + name);
const exists = path => existsSync(new URL(path, root));

test('files and pages named in the HTML exist', () => {
  let checked = 0;
  // 404.html names files from the top of the site's address.
  const folder = new URL(siteAddress()).pathname;
  for (const page of list('./', '.html')) {
    // Comments may show example addresses.
    for (const [, address] of read(page).replace(/<!--[\s\S]*?-->/g, '').matchAll(/\s(?:src|href|data-logo-wall)="([^"]+)"/g)) {
      if (/^(?:[a-z]+:|#|\/\/)/i.test(address)) continue;
      const path = (address.startsWith(folder) ? address.slice(folder.length) : address).replace(/[?#].*$/, '');
      checked++;
      assert.ok(exists(decodeURIComponent(path)), page + ' names a missing file: ' + address);
    }
  }
  assert.ok(checked > 300, 'the check still finds the links');
});

test('documents, pictures and fonts named in the scripts, data and styles exist', () => {
  let checked = 0;
  for (const file of [...list('data/', '.js'), ...list('js/', '.js')]) {
    for (const [, path] of read(file).matchAll(/['"`](assets\/[^'"`$?#]+\.\w+)['"`?#]/g)) {
      checked++;
      assert.ok(exists(decodeURIComponent(path)), file + ' names a missing file: ' + path);
    }
  }
  for (const file of list('css/', '.css')) {
    for (const [, path] of read(file).matchAll(/url\(['"]?(?!data:|#)([^'")]+)/g)) {
      checked++;
      assert.ok(exists('css/' + path), file + ' names a missing file: ' + path);
    }
  }
  assert.ok(checked > 60, 'the check still finds the files');
});
