// Checks creator-scoped browsing, confirmation, stale deletion, completed work and isolated browser saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../js/'+file,import.meta.url),'utf8');
class Element {
  constructor(tag='div'){this.tag=tag;this.children=[];this.value='';}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  setAttribute(){} addEventListener(){} focus(){} remove(){}
  showModal(){this.open=true;} close(){this.open=false;}
}
const all=element=>element.children.flatMap(child=>child instanceof Element?[child,...all(child)]:[]);
const buttons=element=>all(element).filter(item=>item.tag==='button');
const documentFor=(sport='Tennis')=>({setup:{year:2027,sport,gender:'Girls',level:'Varsity',division:'A North'},games:[]});
const own={id:'own',revision:3,state:'draft',created_by_email:'ad@example.test',document:documentFor()};
function mount({records=[own],admin=false,fail=false,local=null}={}){
  const elements=new Map(),storage=new Map(),removed=[],opened=[],invalidated=[];
  const document={body:new Element(),getElementById(id){if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},createElement:tag=>new Element(tag)};
  document.getElementById('saved-schedules-state').value='draft';
  const context=vm.createContext({document,localStorage:{getItem:key=>storage.get(key),removeItem:key=>storage.delete(key)}});
  vm.runInContext(read('builder-storage.js')+'\n'+read('schedule-progress.js')+'\n'+read('staff-saved-schedules.js'),context);
  if(local)storage.set(context.builderStorageKey('ad@example.test'),JSON.stringify(local));
  const store={list:async()=>records,remove:async record=>{removed.push(record);if(fail)throw new Error('This schedule changed. Refresh.');records=records.filter(item=>item.id!==record.id);}};
  const controller=context.startStaffSavedSchedules(store,{owner:()=> 'ad@example.test',canManageAll:()=>admin,canBuild:()=>admin,
    openBuild:id=>opened.push(id),onDeleted:id=>invalidated.push(id)});
  return {controller,store,removed,opened,invalidated,storage,get:id=>document.getElementById('saved-schedules-'+id),dialog:document.body.children[0],context};
}
test('ADs see only their own saves; admins see all creators and legacy saves',async()=>{
  const records=[own,{...own,id:'other',created_by_email:'other@example.test'},{...own,id:'legacy',created_by_email:null}];
  const ad=mount({records});await ad.controller.load();assert.equal(ad.get('list').children.length,1);
  assert.ok(!buttons(ad.get('list')).some(item=>item.textContent==='Continue'));
  const admin=mount({records,admin:true});await admin.controller.load();assert.equal(admin.get('list').children.length,3);
});
test('delete waits for confirmation and sends the reviewed record before removing the row',async()=>{
  const f=mount();await f.controller.load();
  buttons(f.get('list')).find(item=>item.textContent==='Delete').onclick();assert.equal(f.removed.length,0);
  await buttons(f.dialog).find(item=>item.textContent==='Delete saved schedule').onclick();
  assert.equal(f.removed[0].id,'own');assert.equal(f.removed[0].revision,3);
  assert.deepEqual(f.invalidated,['own']);assert.match(f.get('status').textContent,/deleted/);
});
test('stale deletion preserves the save and reports the failure',async()=>{
  const f=mount({fail:true});await f.controller.load();buttons(f.get('list')).find(item=>item.textContent==='Delete').onclick();
  await buttons(f.dialog).find(item=>item.textContent==='Delete saved schedule').onclick();
  assert.equal(f.invalidated.length,0);assert.match(f.get('status').textContent,/changed/);assert.equal(f.get('list').children[0].children.length,2);
});
test('sent schedules leave unfinished work and have no destructive action in delivery history',async()=>{
  const f=mount({records:[{...own,state:'sent'}],admin:true});await f.controller.load();
  assert.match(f.get('list').children[0].textContent,/No unfinished/);
  f.get('state').value='sent';f.get('state').onchange();
  assert.deepEqual(buttons(f.get('list')).map(item=>item.textContent),['View']);
});
test('browser drafts are account-scoped and can be deleted without a database call',async()=>{
  const f=mount({records:[],local:documentFor()});await f.controller.load();
  assert.ok(f.context.readBuilderBrowserSave('ad@example.test'));
  assert.equal(f.context.readBuilderBrowserSave('other@example.test'),null);
  buttons(f.get('list')).find(item=>item.textContent==='Delete').onclick();
  await buttons(f.dialog).find(item=>item.textContent==='Delete saved schedule').onclick();
  assert.equal(f.removed.length,0);assert.equal(f.context.readBuilderBrowserSave('ad@example.test'),null);
});

test('a browser draft changed in another tab is not deleted using an earlier preview',async()=>{
  const f=mount({records:[],local:documentFor()});await f.controller.load();
  buttons(f.get('list')).find(item=>item.textContent==='Delete').onclick();
  f.storage.set(f.context.builderStorageKey('ad@example.test'),JSON.stringify(documentFor('Soccer')));
  await buttons(f.dialog).find(item=>item.textContent==='Delete saved schedule').onclick();
  assert.equal(f.context.readBuilderBrowserSave('ad@example.test').setup.sport,'Soccer');
  assert.match(f.get('status').textContent,/changed/);
});

test('the store sends checked deletion arguments and preserves existing delivery operations',async()=>{
  const calls=[];
  const start=vm.runInNewContext(read('schedule-builder-store.js')+'\nstartScheduleBuilderStore');
  const store=start({rpc:async(name,args)=>{calls.push({name,args});return {data:args.p_id};}});
  await store.remove(own);
  assert.equal(calls[0].name,'delete_schedule_build');assert.equal(calls[0].args.p_id,'own');assert.equal(calls[0].args.p_revision,3);
});

test('an uninstalled ownership column leaves the earlier builder usable and marks shared deletion unavailable',async()=>{
  const start=vm.runInNewContext(read('schedule-builder-store.js')+'\nstartScheduleBuilderStore');
  const fields=[];
  const store=start({from:()=>{const query={select:value=>{fields.push(value);return query;},order:async()=>
    fields.at(-1).includes('created_by_email')?{error:{message:'column created_by_email does not exist'}}:{data:[own]}};return query;}});
  assert.equal((await store.list()).length,1);assert.equal(store.removalAvailable,false);assert.equal(fields.length,2);
});

test('a sent schedule shows how many schools have posted, and only the office can email the ADs still to email',async()=>{
  const records=[{...own,id:'sent',state:'sent'}];
  const rows=[{build_id:'sent',school_name:'Marlboro',games:2,posted:2,waits:true,has_ad:true,to_email:0,emailed_at:'2027-01-05T15:00:00Z'},
    {build_id:'sent',school_name:'Howell',games:2,posted:0,waits:true,has_ad:true,to_email:1,emailed_at:null}];
  const emailed=[];
  for(const admin of [true,false]){
    const f=mount({records,admin});
    f.store.progress=async()=>rows;f.store.email=async id=>{emailed.push(id);return {ok:true,text:'1 AD was emailed.'};};
    await f.controller.showSent();
    const text=all(f.get('list')).map(item=>item.textContent).join('|');
    assert.match(text,/1 of 2 schools have posted every game\./);
    const email=buttons(f.get('list')).find(item=>item.textContent==='Email 1 AD');
    assert.equal(Boolean(email),admin);
    if(email){await email.onclick();assert.equal(f.get('status').textContent,'1 AD was emailed.');}
    await f.controller.showSent('sent');
    const words=all(f.dialog).map(item=>item.textContent).join('|');
    assert.match(words,/Marlboro\|Posted all 2\|AD emailed Jan 5\|/);assert.match(words,/Howell\|Not started\|AD not emailed/);
  }
  assert.deepEqual(emailed,['sent']);
});
