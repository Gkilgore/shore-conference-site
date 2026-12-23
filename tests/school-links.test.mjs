// Every school link written into a page must name a school in the directory, or it opens "School not found".
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const context = vm.createContext({});
vm.runInContext(read('data/school-directory.js'), context);
const schools = vm.runInContext('shoreSchools', context);

test('school links in the pages name real schools', () => {
  let found = 0;
  for (const page of readdirSync(root).filter(name => name.endsWith('.html'))) {
    for (const [, slug] of read(page).matchAll(/school\.html\?school=([\w-]+)/g)) {
      found += 1;
      assert.ok(Object.hasOwn(schools, slug), page + ' links to an unknown school: ' + slug);
    }
  }
  assert.ok(found > 10, 'the check still finds the links');
});
