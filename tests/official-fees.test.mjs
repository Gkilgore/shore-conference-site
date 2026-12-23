// AD Resources → Official Fees: the Officials Committee fee recommendations PDF, staff only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('Official Fees is the last AD Resources tab, with its own panel', () => {
  const admin = read('admin.html');
  assert.match(admin, /<button id="ad-resources-tab-official-fees"[^>]*aria-controls="official-fees"[^>]*>Official Fees<\/button>/);
  assert.match(admin, /<section id="official-fees"[^>]*role="tabpanel"[^>]*aria-labelledby="ad-resources-tab-official-fees" hidden>/);
});

test('only the staff dashboard loads it, and the saved PDF is there', () => {
  for (const page of readdirSync(new URL('..', import.meta.url)).filter(name => name.endsWith('.html'))) {
    assert.equal(read(page).includes('staff-official-fees.js'), page === 'admin.html', page);
  }
  const sandbox = vm.createContext({});
  vm.runInContext(read('js/staff-official-fees.js') + ';globalThis.file = officialFeesFile;', sandbox);
  assert.equal(sandbox.file.url, 'assets/documents/Officials_Committee_Fee_Recommendations_2025-2027.pdf');
  assert.ok(existsSync(new URL('../' + sandbox.file.url, import.meta.url)));
  assert.equal(readFileSync(new URL('../' + sandbox.file.url, import.meta.url)).subarray(0, 5).toString(), '%PDF-');
});

test('it shows the PDF with Open (new tab) and Download, and buttons alone on phones', () => {
  const script = read('js/staff-official-fees.js');
  assert.match(script, /open\.target = '_blank'/);
  assert.match(script, /download\.download = /);
  assert.match(script, /matchMedia\('\(min-width: 700px\) and \(pointer: fine\)'\)/);
  assert.match(script, /'iframe', '', 'doc-frame'/);
});
