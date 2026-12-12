// The school banner on the Teams and School info tabs: photo or big logo, with the AD's caption centered beneath.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.hidden = false; this.textContent = ''; this.className = ''; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
}

function page() {
  const places = { 'school-hero': new Element('section'), 'school-info-hero': new Element('section'),
    'school-logo': Object.assign(new Element('img'), { src: 'assets/logos/shore-regional.png' }) };
  places['school-hero'].hidden = places['school-info-hero'].hidden = true;
  const context = vm.createContext({ document: { createElement: tag => new Element(tag), getElementById: id => places[id] ?? null,
    querySelector: () => null } });
  vm.runInContext(read('js/school-info.js'), context);
  return { context, places };
}
const caption = hero => hero.children[0].children.find(child => child.tag === 'figcaption');

test('an AD’s caption shows under the school photo, and under the big logo when there is no photo', () => {
  const { context, places } = page();
  context.showSchoolHero({ caption: '  Home of the Blue Devils  ', photo_path: 'shore.jpg' }, 'https://example.test/shore.jpg');
  for (const id of ['school-hero', 'school-info-hero']) {
    assert.equal(places[id].hidden, false, id + ' shows the banner');
    assert.equal(caption(places[id]).textContent, 'Home of the Blue Devils');
    assert.equal(caption(places[id]).hidden, false);
  }
  context.showSchoolHero({ caption: 'Home of the Blue Devils' }, '');
  assert.equal(places['school-info-hero'].children[0].children[0].className, 'info-hero-stage is-logo');
  assert.equal(caption(places['school-info-hero']).hidden, false, 'the caption also shows under the logo');
  context.showSchoolHero({ caption: '   ' }, '');
  assert.equal(caption(places['school-hero']).hidden, true, 'no caption, no empty bar');
});

test('the caption is centered under the banner', () => {
  assert.match(read('css/site.css'), /\.info-hero figcaption \{[^}]*text-align: center;/);
});
