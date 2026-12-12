// Verifies shared saved schools: saving from the editor, and the site admins' master list (edit, merge, remove).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function element() {
  return {
    value: '', children: [], hidden: false, disabled: false,
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    setAttribute() {}, focus() {}, reset() { this.resetCount = (this.resetCount ?? 0) + 1; },
    showModal() { this.open = true; }, close() { this.open = false; },
  };
}

function setup() {
  const ids = ['opponents-status', 'opponent-list', 'delete-opponent-dialog', 'delete-opponent-summary',
    'delete-opponent-confirm', 'own-opponent-list', 'own-opponents-status'];
  const nodes = new Map(ids.map(id => [id, element()]));
  let school = { slug: 'marlboro', name: 'Marlboro' };
  let rows = [{ slug: 'colts-neck', name: 'Colts Neck', source: 'conference' },
    { slug: 'marlboro', name: 'Marlboro', source: 'conference' },
    { slug: 'westview', name: 'Westview School', source: 'custom', added_by_school: 'colts-neck' }];
  const calls = [];
  const client = {
    from(table) {
      assert.equal(table, 'opponent_directory');
      return { select: () => ({ order: async () => ({
        data: rows.map(row => ({ ...row })), error: null,
      }) }) };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === 'save_custom_opponent') {
        const existing = rows.find(row => row.name.toLowerCase() === args.p_name.toLowerCase());
        const item = existing ?? { slug: args.p_school + '-saved', name: args.p_name,
          address: args.p_address, source: 'custom', added_by_school: args.p_school };
        if (!existing) rows.push(item);
        return { data: { ...item, added: !existing }, error: null };
      }
      if (name === 'rename_custom_opponent') {
        const item = rows.find(row => row.slug === args.p_slug);
        item.name = args.p_name;
        item.address = args.p_address;
        return { data: item, error: null };
      }
      if (name === 'delete_custom_opponent' || name === 'merge_custom_opponent') {
        rows.find(row => row.slug === args.p_slug).hidden_at = '2026-12-11';
        return { data: null, error: null };
      }
      throw Error('Unexpected RPC ' + name);
    },
  };
  const context = vm.createContext({ document: {
    getElementById: id => nodes.get(id),
    createElement: element,
  } });
  vm.runInContext(readFileSync(new URL('../js/staff-opponents.js', import.meta.url), 'utf8'), context);
  const controller = context.startStaffOpponents(client, { currentSchool: () => school });
  return { nodes, controller, calls, setSchool: value => { school = value; } };
}

test('the master list shows every AD’s saved schools; site admins edit, merge and remove them', async () => {
  const { nodes, controller, calls } = setup();
  await controller.load();
  let row = nodes.get('opponent-list').children[0];
  assert.equal(row.children[0].children[0].textContent, 'Westview School');
  assert.match(row.children[0].children[1].textContent, /Added by Colts Neck/);
  // An AD saving a new school from the game editor adds it to the shared list.
  await controller.saveSchool('  Eastview School  ', '1 Main Street');
  assert.deepEqual({ ...calls[0].args }, { p_school: 'marlboro', p_name: 'Eastview School', p_address: '1 Main Street' });
  assert.deepEqual(controller.entries().map(item => item.name), ['Eastview School', 'Westview School']);
  // Saving a name already on the list reuses it.
  await controller.saveSchool('eastview school', '');
  assert.equal(controller.entries().length, 2);
  row = nodes.get('opponent-list').children[0];
  row.children[1].onclick();
  const editForm = row.children[0];
  editForm.children[0].value = 'Eastview Academy';
  await editForm.onsubmit({ preventDefault() {} });
  assert.equal(calls.at(-1).name, 'rename_custom_opponent');
  // Merge Westview into Colts Neck: picked by name, then hidden from the list.
  row = nodes.get('opponent-list').children[1];
  row.children[2].onclick();
  const mergeForm = row.children[0];
  mergeForm.children[0].value = 'Colts Neck';
  await mergeForm.onsubmit({ preventDefault() {} });
  assert.deepEqual({ ...calls.at(-1) .args }, { p_slug: 'westview', p_into: 'colts-neck' });
  assert.deepEqual(controller.entries().map(item => item.name), ['Eastview Academy']);
  row = nodes.get('opponent-list').children[0];
  row.children[3].onclick();
  assert.match(nodes.get('delete-opponent-summary').textContent, /Games already saved keep/);
  await nodes.get('delete-opponent-confirm').onclick();
  assert.equal(calls.at(-1).name, 'delete_custom_opponent');
  assert.match(nodes.get('opponent-list').children[0].textContent, /Schools ADs save/);
  controller.stop();
});

test('an AD sees and removes only the schools their school added, in School settings', async () => {
  const { nodes, controller, calls } = setup();
  await controller.saveSchool('Eastview School', '');
  await controller.loadOwn();
  const own = nodes.get('own-opponent-list').children;
  // Marlboro added Eastview; Westview was added by Colts Neck and is not listed here.
  assert.deepEqual(own.map(row => row.children[0].children[0].textContent), ['Eastview School']);
  own[0].children[1].onclick();
  assert.match(nodes.get('delete-opponent-summary').textContent, /leaves every AD’s search/);
  await nodes.get('delete-opponent-confirm').onclick();
  assert.equal(calls.at(-1).name, 'delete_custom_opponent');
  assert.match(nodes.get('own-opponents-status').textContent, /was removed/);
  assert.match(nodes.get('own-opponent-list').children[0].textContent, /Schools you save/);
  assert.deepEqual(controller.entries().map(item => item.name), ['Westview School']);
  controller.stop();
});
