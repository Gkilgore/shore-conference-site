// Verifies that the independent division workspace publishes only after confirmation and notifies shared displays.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
class Element {
  constructor() { this.children = []; this.dataset = {}; this.classes = new Set();
    this.classList = { toggle: (name, on) => { if (on) this.classes.add(name); else this.classes.delete(name); } }; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  setAttribute() {}
  addEventListener() {}
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  querySelector() { return null; }
  get firstChild() { return this.children[0]; }
}
const texts = element => typeof element === 'object' && element ? [element.textContent ?? '', ...element.children.flatMap(texts)] : [];
const findButton = (element, text) => {
  if (!element || typeof element !== 'object') return null;
  if (element.onclick && element.textContent === text) return element;
  for (const child of element.children) { const found = findButton(child, text); if (found) return found; }
  return null;
};
function mount({ failPublish = false, draft = { lists: [] }, published = null } = {}) {
  const ids = ['divisions-editor','divisions-picker','divisions-list','divisions-status','divisions-confirm',
    'divisions-banner','divisions-publish','divisions-undo','divisions-discard','divisions-versions','divisions-version-list','division-editor-title'];
  const elements = new Map(ids.map(id => [id,new Element()]));
  const document = { getElementById: id => { assert.ok(elements.has(id),'Independent editor requested unexpected element: '+id); return elements.get(id); },
    createElement: () => new Element() };
  const context = vm.createContext({ document,setTimeout,clearTimeout });
  for (const file of ['data/conference-resources.js','js/resource-lists.js','js/division-edits.js','js/staff-divisions.js']) vm.runInContext(read(file),context);
  let refreshes = 0;
  const calls = [];
  const client = { rpc:async(name,args) => {
    calls.push({name,args});
    if(name==='publish_site_page') return failPublish ? {error:{message:'Connection lost'}} : {};
    if(name==='save_site_page_draft') return {data:new Date().toISOString()};
    return {data:{draft,published,versions:[]}};
  } };
  const controller = context.startStaffDivisions(client,{onPublished:async()=>{refreshes++;}});
  return {controller,calls,elements,context,refreshes:()=>refreshes,dialog:()=>elements.get('divisions-editor').children.at(-1)};
}

test('the standalone division editor loads once and publishes its shared list only after confirmation', async () => {
  const f = mount();
  await f.controller.open();
  await f.controller.open();
  assert.equal(f.calls.length,1,'returning to the tab preserves unsaved local editing state');
  assert.equal(f.calls[0].args.p_slug,'divisions');
  f.elements.get('divisions-publish').onclick();
  assert.equal(f.calls.length,1,'opening the confirmation does not publish');
  await f.elements.get('divisions-confirm').children[1].children[0].onclick();
  assert.equal(f.calls[1].name,'publish_site_page');
  assert.equal(f.calls[1].args.p_slug,'divisions');
  assert.equal(f.refreshes(),1);
  f.controller.stop();
});

test('a failed publish does not refresh shared displays or report success', async () => {
  const f=mount({failPublish:true});
  await f.controller.open();
  f.elements.get('divisions-publish').onclick();
  await f.elements.get('divisions-confirm').children[1].children[0].onclick();
  assert.equal(f.refreshes(),0);
  assert.match(f.elements.get('divisions-status').textContent,/could not be published/);
  f.controller.stop();
});

// Next school year's divisions start as a copy of this year's, saved as a draft, and are changed like any list.
const thisSchoolYear = (() => { const today = new Date(); return today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1; })();
const yearLabel = year => year + '–' + String(year + 1).slice(-2);

test('Start next year copies every list into the next school year as a draft', async () => {
  const f = mount();
  await f.controller.open();
  const lists = vm.runInContext('shoreConferenceResources.divisionLists', f.context);
  const newest = Math.max(...lists.map(list => list.season === 'Spring' ? list.year - 1 : list.year));
  assert.ok(newest <= thisSchoolYear, 'the saved lists are this year or older');
  const start = findButton(f.elements.get('divisions-picker'), 'Start ' + yearLabel(newest + 1) + ' divisions');
  assert.ok(start, 'the picker offers next year');
  start.onclick();
  assert.equal(f.calls.length, 1, 'asking first saves nothing');
  findButton(f.dialog(), 'Yes, start ' + yearLabel(newest + 1)).onclick();
  await new Promise(resolve => setTimeout(resolve, 650));
  const save = f.calls.find(call => call.name === 'save_site_page_draft');
  const added = save.args.p_content.lists;
  const sources = lists.filter(list => (list.season === 'Spring' ? list.year - 1 : list.year) === newest);
  assert.equal(added.length, sources.length);
  const boys = added.find(edit => edit.key === 'boys-soccer-fall-' + (newest + 1));
  const source = sources.find(list => f.context.divisionListKey(list) === 'boys-soccer-fall-' + newest);
  assert.deepEqual(boys.added.from, 'boys-soccer-fall-' + newest);
  const plain = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(boys.divisions.map(division => division.name)), plain(Object.keys(source.divisions)));
  assert.deepEqual(plain(boys.divisions[0].entries), plain(source.divisions[Object.keys(source.divisions)[0]]));
  const picker = texts(f.elements.get('divisions-picker'));
  assert.ok(picker.includes('Fall ' + (newest + 1)), 'next year shows in the picker');
  assert.equal(findButton(f.elements.get('divisions-picker'), 'Start ' + yearLabel(newest + 2) + ' divisions'), null, 'one year ahead at a time');
  assert.ok(findButton(f.elements.get('divisions-picker'), 'Remove ' + yearLabel(newest + 1) + ' divisions'));
  f.controller.stop();
});

test('a copied list is edited and restarted like any list, and keeps what it was copied from', async () => {
  const key = 'boys-soccer-fall-' + (thisSchoolYear + 1);
  const draft = { lists: [{ key, edited_at: '2026-12-14T12:00:00Z', notes: [],
    divisions: [{ name: 'North', entries: ['marlboro'] }],
    added: { sports: ['Soccer'], genders: ['Boys'], season: 'Fall', year: thisSchoolYear + 1, level: 'Varsity', from: 'boys-soccer-fall-' + thisSchoolYear } }] };
  const f = mount({ draft });
  await f.controller.open();
  const picker = f.elements.get('divisions-picker');
  // Only boys soccer is copied here, so next year's button reads plain "Soccer".
  const boysButtons = [];
  (function walk(element) { if (!element || typeof element !== 'object') return;
    if (element.onclick && /^(Boys )?Soccer$/.test(element.textContent ?? '')) boysButtons.push(element);
    element.children.forEach(walk); })(picker);
  assert.equal(boysButtons.length, 2, 'this year and next year');
  boysButtons[1].onclick();
  const list = f.elements.get('divisions-list');
  assert.ok(texts(list).some(text => /^New for Fall/.test(text)));
  findButton(list, 'Start over from Fall ' + thisSchoolYear).onclick();
  findButton(f.dialog(), 'Yes, start over').onclick();
  await new Promise(resolve => setTimeout(resolve, 650));
  const saved = f.calls.filter(call => call.name === 'save_site_page_draft').at(-1).args.p_content.lists;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].added.from, 'boys-soccer-fall-' + thisSchoolYear, 'the copy still knows its source');
  assert.ok(saved[0].divisions.length > 2, 'the divisions came back from this year');
  f.controller.stop();
});

// Each season publishes on its own: Fall 2027 can go live while Winter and Spring stay on last year (Alexa, December 14).
test('publishing only some seasons keeps the others as the private draft', async () => {
  const next = thisSchoolYear + 1;
  const copied = (sport, genders, season, year) => ({ key: [...genders, sport, season, year].join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    edited_at: '2026-12-14T12:00:00Z', notes: [], divisions: [{ name: 'North', entries: ['marlboro'] }],
    added: { sports: [sport], genders, season, year, level: 'Varsity', from: '' } });
  const fall = copied('Soccer', ['Boys'], 'Fall', next), winter = copied('Basketball', ['Boys'], 'Winter', next);
  const f = mount({ draft: { lists: [fall, winter] } });
  await f.controller.open();
  f.elements.get('divisions-publish').onclick();
  const box = f.elements.get('divisions-confirm');
  const [, seasons, row] = box.children;
  const labels = seasons.children.slice(1);
  assert.deepEqual(labels.map(label => label.children[1].trim()), ['Fall ' + next, 'Winter ' + next + '–' + String(next + 1).slice(-2)]);
  labels[1].children[0].checked = false;
  await row.children[0].onclick();
  const writes = f.calls.slice(1).map(call => [call.name, call.args.p_content?.lists.map(edit => edit.key)]);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [
    ['save_site_page_draft', [fall.key]],
    ['publish_site_page', null],
    ['save_site_page_draft', [fall.key, winter.key]],
    ['read_site_page_draft', null],
  ]);
  assert.equal(f.refreshes(), 1);
  assert.match(f.elements.get('divisions-status').textContent, new RegExp('Published Fall ' + next + '\\. Your other changes'));
  f.controller.stop();
});

// Autosave keeps working; Save changes is the clear finish, and the bar says when it last saved (Alexa, December 14).
test('Save changes saves right away and says the changes are saved', async () => {
  const key = 'boys-soccer-fall-' + (thisSchoolYear + 1);
  const draft = { lists: [{ key, edited_at: '2026-12-14T12:00:00Z', notes: [], divisions: [{ name: 'North', entries: ['marlboro'] }],
    added: { sports: ['Soccer'], genders: ['Boys'], season: 'Fall', year: thisSchoolYear + 1, level: 'Varsity', from: 'boys-soccer-fall-' + thisSchoolYear } }] };
  const f = mount({ draft });
  await f.controller.open();
  const open = [];
  (function walk(element) { if (!element || typeof element !== 'object') return;
    if (element.onclick && /^(Boys )?Soccer$/.test(element.textContent ?? '')) open.push(element);
    element.children.forEach(walk); })(f.elements.get('divisions-picker'));
  open[1].onclick();
  const list = () => f.elements.get('divisions-list');
  const bar = () => { let found; (function walk(element) { if (!element || typeof element !== 'object') return;
    if (element.className === 'divisions-save') found = element; element.children.forEach(walk); })(list()); return found; };
  assert.equal(bar().children[0].textContent, 'No changes yet.');
  assert.equal(bar().children[1].disabled, true);
  findButton(list(), 'Start over from Fall ' + thisSchoolYear).onclick();
  findButton(f.dialog(), 'Yes, start over').onclick();
  assert.equal(bar().children[0].textContent, 'Saving…');
  assert.equal(bar().children[1].disabled, false);
  const before = f.calls.length;
  await bar().children[1].onclick();
  assert.equal(f.calls.length, before + 1, 'saved at once, without waiting for autosave');
  assert.equal(f.calls.at(-1).name, 'save_site_page_draft');
  assert.match(bar().children[0].textContent, /^✓ All changes saved at .+\. Private until you publish\.$/);
  assert.equal(bar().children[1].disabled, true);
  await new Promise(resolve => setTimeout(resolve, 650));
  assert.equal(f.calls.length, before + 1, 'the autosave timer was replaced, not doubled');
  f.controller.stop();
});

test('a season replaced on the site by its newer year says so in the editor', async () => {
  const next = thisSchoolYear + 1;
  const fall = { key: 'boys-soccer-fall-' + next, edited_at: '2026-12-14T12:00:00Z', notes: [], divisions: [{ name: 'North', entries: ['marlboro'] }],
    added: { sports: ['Soccer'], genders: ['Boys'], season: 'Fall', year: next, level: 'Varsity', from: 'boys-soccer-fall-' + thisSchoolYear } };
  const f = mount({ draft: null, published: { lists: [fall] } });
  await f.controller.open();
  const picker = texts(f.elements.get('divisions-picker'));
  assert.ok(picker.includes('Replaced on the site by Fall ' + next));
  assert.ok(!picker.some(text => /Replaced on the site by Winter/.test(text)), 'winter is still live');
  f.controller.stop();
});

test('the banner is yellow only while there are unpublished changes', async () => {
  for (const [draft, yellow] of [[null, false], [{ lists: [] }, true]]) {
    const f = mount({ draft });
    await f.controller.open();
    assert.equal(f.elements.get('divisions-banner').classes.has('has-changes'), yellow);
  }
});
