// Verifies that the independent division workspace publishes only after confirmation and notifies shared displays.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
class Element {
  constructor() { this.children = []; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  setAttribute() {}
  addEventListener() {}
  focus() {}
  get firstChild() { return this.children[0]; }
}
function mount({ failPublish = false } = {}) {
  const ids = ['divisions-editor','divisions-picker','divisions-list','divisions-status','divisions-confirm',
    'divisions-publish','divisions-undo','divisions-discard','divisions-versions','divisions-version-list'];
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
    return {data:{draft:{lists:[]},versions:[]}};
  } };
  const controller = context.startStaffDivisions(client,{onPublished:async()=>{refreshes++;}});
  return {controller,calls,elements,refreshes:()=>refreshes};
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
