// Verifies which of a person's staff access opens, and how each is named in Working as.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../js/staff-roles.js', import.meta.url), 'utf8') +
  ';globalThis.api = {orderStaffAccess, chooseStaffAccess, staffAccessKey, staffAccessLabel};', context);
const { orderStaffAccess, chooseStaffAccess, staffAccessKey, staffAccessLabel } = context.api;

const office = { email: 'pres@conference.org', role: 'conference_office', school_id: null };
const shore = { email: 'pres@conference.org', role: 'ad', school_id: 'shore-regional', schools: { name: 'Shore Regional' } };

test('a person with one access opens it, as before', () => {
  const rows = orderStaffAccess([shore]);
  assert.equal(rows.length, 1);
  assert.equal(chooseStaffAccess(rows, null), rows[0]);
  // A single object (the old one-row reply) still works.
  assert.equal(orderStaffAccess(office)[0].role, 'conference_office');
});

test('the highest access opens first, unless this device last chose another the person still has', () => {
  const rows = orderStaffAccess([shore, office]);
  assert.deepEqual(rows.map(row => row.role), ['conference_office', 'ad']);
  assert.equal(chooseStaffAccess(rows, null).role, 'conference_office');
  assert.equal(chooseStaffAccess(rows, 'ad:shore-regional').role, 'ad');
  // A saved choice they no longer hold falls back to the highest.
  assert.equal(chooseStaffAccess(rows, 'ad:marlboro').role, 'conference_office');
});

test('unknown roles are ignored, and no access means none to open', () => {
  assert.deepEqual(orderStaffAccess([{ role: 'coach' }]), []);
  assert.equal(chooseStaffAccess(orderStaffAccess(null), null), null);
});

test('Working as names each access plainly', () => {
  assert.equal(staffAccessLabel(office), 'Conference admin');
  assert.equal(staffAccessLabel({ role: 'site_admin' }), 'Site admin');
  assert.equal(staffAccessLabel(shore), 'Shore Regional AD');
  assert.equal(staffAccessKey(shore), 'ad:shore-regional');
  assert.equal(staffAccessKey(office), 'conference_office:');
});
