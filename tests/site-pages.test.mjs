// Covers the Information page blocks that conference admins edit from Website Updates.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// A small stand-in for the page: enough elements to build and read back the About section.
class Node {
  constructor(tag) { this.tag = tag; this.children = []; this.className = ''; this.attributes = {}; }
  append(...items) { this.children.push(...items.map(item => typeof item === 'string' ? { text: item } : item)); }
  prepend(...items) { this.children.unshift(...items); }
  replaceChildren(...items) { this.children = []; this.append(...items); }
  set textContent(value) { this.children = [{ text: String(value) }]; }
  get textContent() { return this.children.map(child => child.text ?? child.textContent).join(''); }
}
const context = vm.createContext({ document: { createElement: tag => new Node(tag) } });
vm.runInContext(readFileSync(new URL('../js/site-pages.js', import.meta.url), 'utf8') +
  ';this.api = { aboutDefaultBlocks, renderSitePage, safeSiteHref, paragraphParts, sitePageBlockTypes };', context);
const { aboutDefaultBlocks, renderSitePage, safeSiteHref, paragraphParts, sitePageBlockTypes } = context.api;
const all = node => [node, ...(node.children ?? []).flatMap(child => child instanceof Node ? all(child) : [])];
const text = node => node.textContent.replace(/\s+/g, ' ').trim();

test('the starting About blocks carry every sentence of the built-in page', () => {
  const html = readFileSync(new URL('../resources.html', import.meta.url), 'utf8');
  const about = html.slice(html.indexOf('id="about"'), html.indexOf('id="history"'));
  const sentences = [...about.matchAll(/>([^<>]+)</g)].map(match => match[1].trim())
    .filter(sentence => sentence && sentence !== 'About the conference');
  const saved = JSON.stringify(aboutDefaultBlocks);
  for (const sentence of sentences) assert.ok(saved.includes(sentence), 'missing: ' + sentence);
});

test('the renderer draws About with the built-in page markup', () => {
  const page = new Node('div');
  renderSitePage(page, aboutDefaultBlocks);
  const classes = page.children.map(child => child.className);
  assert.deepEqual(classes, ['about-story', 'about-facts', 'about-section', 'about-section', 'about-section',
    'about-section', 'about-section', 'about-next']);
  const nodes = all(page);
  assert.ok(nodes.some(node => node.tag === 'img' && node.className === 'about-logo'));
  assert.ok(nodes.some(node => node.tag === 'p' && node.className === 'standfirst'));
  const directory = nodes.find(node => node.tag === 'a' && node.textContent === 'school directory');
  assert.equal(directory.href, 'schools.html');
  const membership = nodes.find(node => node.tag === 'p' && text(node).startsWith('The constitution'));
  assert.match(text(membership), /requirements\. The school directory is a scheduling guide, not a formal membership roll\.$/);
});

test('a heading starts a section that holds the blocks after it', () => {
  const page = new Node('div');
  renderSitePage(page, [{ type: 'heading', text: 'One' }, { type: 'paragraph', parts: [{ text: 'A' }] },
    { type: 'link', text: 'Doc', href: 'a.pdf', note: 'New' }, { type: 'facts', items: [{ title: 'F' }] },
    { type: 'paragraph', text: 'Loose' }]);
  assert.deepEqual(page.children.map(child => child.tag + '.' + child.className), ['section.about-section', 'ul.about-facts', 'p.']);
  assert.equal(page.children[0].children.length, 3);
  assert.equal(text(page.children[2]), 'Loose');
});

test('only web, email and on-site addresses become links', () => {
  for (const good of ['https://njsiaa.org', 'mailto:office@example.org', 'schools.html', '#documents', 'assets/documents/a.pdf'])
    assert.equal(safeSiteHref(good), good);
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', '//evil.example', 'vbscript:x', '', ' '])
    assert.equal(safeSiteHref(bad), null);
  const page = new Node('div');
  renderSitePage(page, [{ type: 'link', text: 'Click', href: 'javascript:alert(1)' }]);
  assert.equal(all(page).some(node => node.tag === 'a'), false);
  assert.equal(text(page), 'Click');
});

test('staff previews open links in a new tab and point page anchors at the public page', () => {
  const page = new Node('div');
  renderSitePage(page, [{ type: 'link', text: 'Docs', href: '#documents' }], { staffLinks: true });
  const link = all(page).find(node => node.tag === 'a');
  assert.equal(link.href, 'resources.html#documents');
  assert.equal(link.target, '_blank');
});

test('a paragraph puts spaces between pieces but not before punctuation', () => {
  const page = new Node('div');
  renderSitePage(page, [{ type: 'paragraph', parts: [{ text: 'See the' }, { text: 'calendar', href: 'calendar.html' },
    { text: '.' }, { text: '  ' }] }]);
  assert.equal(text(page), 'See the calendar.');
  assert.equal(paragraphParts({ text: 'Older paragraph' })[0].text, 'Older paragraph');
});

test('every block type the editor offers draws without errors', () => {
  for (const [type, info] of Object.entries(sitePageBlockTypes)) {
    const page = new Node('div');
    renderSitePage(page, [info.blank()]);
    assert.ok(page.children.length > 0, type);
  }
});
