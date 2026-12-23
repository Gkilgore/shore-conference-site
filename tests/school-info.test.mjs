// The school photo banner on the School info tab: shown only once a photo loads, with the AD's caption centered beneath.
// The header already shows the logo, so there is no logo banner and the Teams tab has none at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.hidden = false; this.textContent = ''; this.className = ''; this.style = { setProperty() {} }; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
}

function page() {
  const places = { 'school-info-hero': new Element('section') };
  places['school-info-hero'].hidden = true;
  const context = vm.createContext({ document: { createElement: tag => new Element(tag), getElementById: id => places[id] ?? null,
    querySelector: () => null } });
  vm.runInContext(read('js/school-info.js'), context);
  return { context, place: places['school-info-hero'] };
}
const figure = place => place.children[0];
const image = place => figure(place).children[0].children[0];
const caption = place => figure(place).children.find(child => child.tag === 'figcaption');

test('the school photo shows once it loads, with the AD’s caption beneath', () => {
  const { context, place } = page();
  context.showSchoolHero({ caption: '  Home of the Blue Devils  ', photo_path: 'shore.jpg' }, 'https://example.test/shore.jpg');
  assert.equal(place.hidden, true, 'nothing shows before the photo arrives');
  image(place).onload();
  assert.equal(place.hidden, false);
  assert.equal(image(place).src, 'https://example.test/shore.jpg');
  assert.equal(caption(place).textContent, 'Home of the Blue Devils');
  assert.equal(caption(place).hidden, false);
  context.showSchoolHero({ caption: '   ' }, 'https://example.test/shore.jpg');
  assert.equal(caption(place).hidden, true, 'no caption, no empty bar');
});

test('with no photo, or one that fails to load, there is no banner', () => {
  const { context, place } = page();
  context.showSchoolHero({ caption: 'Home of the Blue Devils' }, '');
  assert.equal(place.hidden, true);
  assert.equal(place.children.length, 0);
  context.showSchoolHero({ caption: 'Home of the Blue Devils' }, 'assets/school-photos/shore-regional.jpg');
  image(place).onerror();
  assert.equal(place.hidden, true);
  assert.equal(place.children.length, 0);
});

test('the Teams tab has no banner and the header centers the logo above the name', () => {
  const school = read('school.html');
  assert.doesNotMatch(school, /id="school-hero"/);
  assert.match(school, /class="hero school-hero school-masthead"/);
  assert.match(read('css/site.css'), /\.school-masthead \.hero-inner \{[^}]*flex-direction: column;/);
});

test('the caption is centered under the banner', () => {
  assert.match(read('css/site.css'), /\.info-hero figcaption \{[^}]*text-align: center;/);
});

test('the photo waits for the School info tab, and a bundled photo is listed only when its file exists', () => {
  const { context, place } = page();
  const panel = { hidden: true };
  let changed;
  context.MutationObserver = class { constructor(run) { changed = run; } observe() {} disconnect() { changed = null; } };
  const find = context.document.getElementById;
  context.document.getElementById = id => id === 'info' ? panel : find(id);
  context.renderSchoolInfo(new Element('section'), { caption: 'Home' }, 'https://example.test/shore.jpg');
  assert.equal(place.children.length, 0, 'no photo request while the tab is closed');
  panel.hidden = false;
  changed();
  assert.equal(image(place).src, 'https://example.test/shore.jpg');
  assert.equal(changed, null, 'it stops watching');
  for (const slug of vm.runInContext('bundledSchoolPhotos', context)) {
    assert.ok(existsSync(new URL('../assets/school-photos/' + slug + '.webp', import.meta.url)), slug);
  }
});
