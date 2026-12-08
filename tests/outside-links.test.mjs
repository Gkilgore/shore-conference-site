// Tests that links leaving the site never take over its window: pages that allow it open in a viewer inside the
// site, other websites in a new tab, and saved PDFs in the site's own document viewer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const pages = readdirSync(new URL('..', import.meta.url)).filter(name => name.endsWith('.html'))
  .filter(name => !/http-equiv="refresh"/.test(read(name)) && name !== 'inside.html');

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

test('NJ.com high school sports, YouTube videos and Google Forms open inside the site; other sites get a new tab', () => {
  const box = vm.createContext({ URL, document: { addEventListener() {}, body: {} }, MutationObserver: class { observe() {} } });
  vm.runInContext(read('js/outside-links.js'), box);
  const embed = href => vm.runInContext(`embeddedAddress(${JSON.stringify(href)})`, box);
  const bracket = 'https://highschoolsports.nj.com/boyssoccer/brackets/season/2026-2027/13081';
  assert.equal(embed(bracket), bracket);
  assert.equal(embed('http://highschoolsports.nj.com/x?y=1#z'), 'https://highschoolsports.nj.com/x?y=1#z', 'always over https');
  assert.equal(embed('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    'YouTube’s own watch page refuses frames, so a video uses its embed player');
  assert.equal(embed('https://youtu.be/dQw4w9WgXcQ?t=30'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(embed('https://www.youtube.com/live/abcDEF12345'), 'https://www.youtube-nocookie.com/embed/abcDEF12345');
  assert.equal(embed('https://www.youtube.com/@ShoreConference'), '', 'a channel page opens in a new tab');
  assert.equal(embed('https://docs.google.com/forms/d/e/1FAIpQLSf123/viewform'),
    'https://docs.google.com/forms/d/e/1FAIpQLSf123/viewform?embedded=true');
  assert.equal(embed('https://docs.google.com/document/d/abc/edit'), '');
  assert.equal(embed('https://www.nj.com/highschoolsports/'), '', 'only the high school sports site was checked');
  assert.equal(embed('https://www.trackwrestling.com/x'), '');
  assert.equal(embed('https://highschoolsports.nj.com.example.org/x'), '', 'a look-alike host is not NJ.com');
  assert.equal(embed('https://example.org/highschoolsports.nj.com'), '');
  assert.equal(embed('mailto:office@example.org'), '');
  assert.equal(embed('not a link'), '');
});

test('the viewer can never take over the site window, and a modified click still opens a new tab', () => {
  const source = read('js/outside-links.js');
  const tokens = source.match(/setAttribute\('sandbox', '([^']+)'\)/)[1].split(' ');
  assert.ok(!tokens.some(token => token.startsWith('allow-top-navigation')), 'a framed page cannot navigate the site’s window');
  assert.ok(tokens.includes('allow-scripts') && tokens.includes('allow-popups'));
  assert.match(source, /event\.preventDefault\(\);\s*show\(link, address\);/);
  assert.match(source, /event\.button !== 0 \|\| event\.metaKey \|\| event\.ctrlKey \|\| event\.shiftKey \|\| event\.altKey/);
  assert.match(source, /typeof HTMLDialogElement !== 'function'/, 'a browser without dialogs falls back to the new tab');
  assert.match(source, /dialog\.addEventListener\('close', \(\) => frame\.removeAttribute\('src'\)\)/, 'closing stops a video');
  assert.match(read('css/site.css'), /\.embed-viewer \{/);
});

test('the viewer bar is one line with symbol buttons, and a click outside the viewer closes it like Close', () => {
  const source = read('js/outside-links.js');
  // Symbols on screen, names for screen readers and a tooltip.
  assert.match(source, /symbolButton\(document\.createElement\('a'\), 'Open in a new tab',/);
  assert.match(source, /symbolButton\(document\.createElement\('button'\), 'Close',/);
  assert.match(source, /element\.setAttribute\('aria-label', label\);\s*element\.title = label;/);
  assert.doesNotMatch(source, /innerHTML/);
  // A page that redrew its button while the viewer was open still gets the keyboard back on the new one.
  assert.match(source, /if \(opener && !opener\.isConnected && opener\.id\) document\.getElementById\(opener\.id\)\?\.focus\(\);/);
  assert.match(source, /viewer\.opener = link;/);
  // Only a press that starts and ends on the dimmed page closes it.
  assert.match(source, /addEventListener\('pointerdown', event => \{ pressedOutside = event\.target === dialog; \}\)/);
  assert.match(source, /if \(event\.target === dialog && pressedOutside\) dialog\.close\(\);/);
  const css = read('css/site.css');
  assert.match(css, /\.embed-viewer-name \{ display: flex;[^}]*white-space: nowrap; \}/, 'the name and website share one line');
  assert.doesNotMatch(css.slice(css.indexOf('.embed-viewer {'), css.indexOf('/* Game pop-up')), /border-(bottom|top|left|right):/,
    'no partial borders: the bar and page are joined by a 1px steel gap');
});

test('sport pages send their saved PDFs through the site viewer', () => {
  const sport = read('sport.html');
  assert.ok(sport.indexOf('js/document-links.js') > sport.indexOf('js/sport-page.js'));
});
