// School settings → Schedule: the "Follow other schools' schedules" box.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function setup(school, reply = {}) {
  const calls = [], save = {}, status = { textContent: '' }, tab = { hidden: true };
  const form = { elements: { follows_schedules: { checked: false } }, querySelector: () => save };
  const parts = { 'follow-form': form, 'follow-status': status, 'settings-tab-schedule': tab };
  const context = vm.createContext({ document: { getElementById: id => parts[id] } });
  vm.runInContext(readFileSync(new URL('../js/staff-follow-schedules.js', import.meta.url), 'utf8') + ';this.start = startStaffFollowSchedules;', context);
  const controller = context.start({ rpc: async (name, args) => { calls.push([name, { ...args }]); return reply; } }, { currentSchool: () => school });
  controller.load();
  return { box: form.elements.follows_schedules, submit: () => form.onsubmit({ preventDefault() {} }), calls, status, tab };
}

test('the box shows and saves the school\'s setting', async () => {
  const school = { slug: 'colts-neck', name: 'Colts Neck', platform_access: true, follows_schedules: false };
  const page = setup(school);
  assert.deepEqual([page.tab.hidden, page.box.checked], [false, false]);
  page.box.checked = true;
  await page.submit();
  assert.deepEqual(page.calls, [['set_follows_schedules', { p_school: 'colts-neck', p_on: true }]]);
  assert.equal(school.follows_schedules, true);
  assert.match(page.status.textContent, /now follows other schools' schedules/);
});

test('a failed save says so and changes nothing', async () => {
  const school = { slug: 'colts-neck', name: 'Colts Neck', platform_access: true, follows_schedules: false };
  const page = setup(school, { error: { message: 'no' } });
  page.box.checked = true;
  await page.submit();
  assert.equal(school.follows_schedules, false);
  assert.match(page.status.textContent, /could not be saved/);
});

test('the tab stays hidden before the database update, and for a school without its own tools', () => {
  assert.equal(setup({ slug: 'a', name: 'A', platform_access: true }).tab.hidden, true);
  assert.equal(setup({ slug: 'a', name: 'A', platform_access: false, follows_schedules: false }).tab.hidden, true);
});
