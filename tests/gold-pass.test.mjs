// AD Resources → Gold Pass: an AD applies and follows decisions; the conference office records them.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.attributes = {}; this.textContent = ''; this.value = ''; this.checked = false; }
  append(...items) { this.children.push(...items.map(item => typeof item === 'string' ? Object.assign(new Element('#text'), { textContent: item }) : item)); }
  replaceChildren(...items) { this.children = []; this.append(...items); }
  setAttribute(name, value) { this.attributes[name] = value; }
}
const all = element => element && typeof element === 'object' ? [element, ...element.children.flatMap(all)] : [];
const texts = element => all(element).map(item => item.textContent).filter(Boolean);
const byName = (root, name) => all(root).find(item => item.name === name);
const findButton = (root, text) => all(root).find(item => item.tag === 'button' && item.textContent === text);

const application = (extra = {}) => ({ id: 'a1', school_id: 'colts-neck', school_name: 'Colts Neck', status: 'submitted', revision: 1,
  applicant_name: 'Pat Coach', applicant_position: 'Head football coach', school_district: 'Freehold Regional', criterion: 4,
  service_details: 'Head football coach at Colts Neck, 2008 to 2026.', ad_name: 'Colts AD', principal_name: 'Dr. Lee',
  submitted_by: 'ad@colts.test', submitted_at: '2026-12-15T15:00:00Z', decision_date: null, decision_comments: null, ...extra });

function mount({ manager = false, rows = [], fail = null, office = manager, previewing = false } = {}) {
  const calls = [];
  let data = rows;
  const client = { rpc: async (name, args) => {
    calls.push({ name, args: JSON.parse(JSON.stringify(args)) });
    if (name === 'read_gold_pass_applications') return { data: { manager, applications: data } };
    if (fail?.[name]) return { error: fail[name] };
    if (name === 'submit_gold_pass_application') { data = [application({ applicant_name: args.p_application.applicant_name })]; return { data: data[0] }; }
    if (name === 'decide_gold_pass_application') { data = data.map(row => ({ ...row, status: args.p_status, decision_date: args.p_decision_date, revision: row.revision + 1 })); return { data: data[0] }; }
    if (name === 'withdraw_gold_pass_application') { data = data.map(row => ({ ...row, status: 'withdrawn' })); return { data: data[0] }; }
    return {};
  } };
  const document = { createElement: tag => new Element(tag) };
  const context = vm.createContext({ document, Intl, Date, Option: class { constructor(text, value) { this.textContent = text; this.value = value; this.children = []; } } });
  vm.runInContext(readFileSync(new URL('../js/staff-gold-pass.js', import.meta.url), 'utf8') + '\nthis.start = startGoldPass;', context);
  const section = new Element('section');
  // The dashboard passes no school in the conference office's view.
  const gold = context.start(client, section, { currentSchool: () => office ? null : { slug: 'colts-neck', name: 'Colts Neck' },
    adName: () => 'Colts AD', officeView: () => office, previewing: () => previewing });
  return { gold, section, calls };
}
const fill = section => {
  byName(section, 'applicant_name').value = 'Pat Coach';
  byName(section, 'applicant_position').value = 'Head football coach';
  byName(section, 'criterion').value = '4';
  byName(section, 'service_details').value = 'Head football coach at Colts Neck, 2008 to 2026.';
  byName(section, 'principal_name').value = 'Dr. Lee';
  byName(section, 'principal_approved').checked = true;
};
const form = section => all(section).find(item => item.tag === 'form');

test('an AD sees the eight criteria and a form filled with their school and name', async () => {
  const f = mount();
  await f.gold.load();
  assert.deepEqual(f.calls[0], { name: 'read_gold_pass_applications', args: { p_school: 'colts-neck' } });
  const criteria = all(f.section).find(item => item.tag === 'ol');
  assert.equal(criteria.children.length, 8);
  assert.equal(byName(f.section, 'school_district').value, 'Colts Neck');
  assert.equal(byName(f.section, 'ad_name').value, 'Colts AD');
  assert.ok(texts(f.section).includes('Goes to Joshua Aronowitz, CAA, Shore Conference Secretary.'));
});

test('submitting sends the application, then shows it waiting', async () => {
  const f = mount();
  await f.gold.load();
  fill(f.section);
  await form(f.section).onsubmit({ preventDefault() {} });
  const sent = f.calls.find(call => call.name === 'submit_gold_pass_application');
  assert.deepEqual(sent.args, { p_school: 'colts-neck', p_application: { applicant_name: 'Pat Coach', applicant_position: 'Head football coach',
    school_district: 'Colts Neck', criterion: '4', service_details: 'Head football coach at Colts Neck, 2008 to 2026.', ad_name: 'Colts AD',
    principal_name: 'Dr. Lee', principal_approved: true } });
  assert.ok(texts(f.section).some(text => /^Application submitted for Pat Coach/.test(text)));
  assert.ok(texts(f.section).includes('Waiting for the Executive Committee'));
  assert.equal(byName(f.section, 'applicant_name').value, '', 'a fresh form after sending');
});

test('a refused application keeps what the AD typed and says why', async () => {
  const f = mount({ fail: { submit_gold_pass_application: { code: '22023', message: 'Confirm that the principal has approved this application.' } } });
  await f.gold.load();
  fill(f.section);
  await form(f.section).onsubmit({ preventDefault() {} });
  assert.ok(texts(f.section).includes('Confirm that the principal has approved this application.'));
  assert.equal(byName(f.section, 'applicant_name').value, 'Pat Coach');
  assert.equal(byName(f.section, 'principal_name').value, 'Dr. Lee');
});

test('a waiting application can be withdrawn; a decided one shows its decision', async () => {
  const f = mount({ rows: [application()] });
  await f.gold.load();
  await findButton(f.section, 'Withdraw').onclick();
  assert.deepEqual(f.calls.find(call => call.name === 'withdraw_gold_pass_application').args, { p_id: 'a1' });
  assert.ok(texts(f.section).includes('Withdrawn'));
  const decided = mount({ rows: [application({ status: 'approved', decision_date: '2026-12-10', decision_comments: 'Congratulations.' })] });
  await decided.gold.load();
  assert.ok(texts(decided.section).includes('Approved December 10, 2026'));
  assert.ok(texts(decided.section).includes('Congratulations.'));
  assert.equal(findButton(decided.section, 'Withdraw'), undefined);
});

test('the office sees waiting applications and records the Executive Committee decision', async () => {
  const f = mount({ manager: true, rows: [application()] });
  await f.gold.load();
  assert.ok(texts(f.section).includes('Pat Coach · Colts Neck'));
  assert.equal(byName(f.section, 'applicant_name'), undefined, 'no application form for the office');
  const decision = all(f.section).find(item => item.tag === 'form');
  await decision.onsubmit({ preventDefault() {} });
  assert.equal(f.calls.some(call => call.name === 'decide_gold_pass_application'), false, 'a decision must be chosen');
  assert.ok(texts(f.section).includes('Choose Approved or Denied.'));
  const radios = all(f.section).filter(item => item.type === 'radio');
  radios.find(radio => radio.value === 'approved').checked = true;
  byName(f.section, 'decision_date').value = '2026-12-10';
  await all(f.section).find(item => item.tag === 'form').onsubmit({ preventDefault() {} });
  assert.deepEqual(f.calls.find(call => call.name === 'decide_gold_pass_application').args,
    { p_id: 'a1', p_status: 'approved', p_decision_date: '2026-12-10', p_comments: '', p_expected_revision: 1 });
  assert.ok(texts(f.section).some(text => /^Decision recorded for Pat Coach/.test(text)));
});

test('someone who is both office staff and a school’s AD gets the AD form in the school’s view, with only that school’s applications', async () => {
  const other = application({ id: 'a2', school_id: 'marlboro', school_name: 'Marlboro', applicant_name: 'Sam Trainer' });
  const f = mount({ manager: true, office: false, rows: [application(), other] });
  await f.gold.load();
  assert.deepEqual(f.calls[0], { name: 'read_gold_pass_applications', args: { p_school: 'colts-neck' } });
  assert.ok(form(f.section), 'the application form shows');
  assert.equal(byName(f.section, 'school_district').value, 'Colts Neck');
  assert.ok(texts(f.section).includes('Pat Coach'), 'their school’s application is listed');
  assert.equal(texts(f.section).includes('Sam Trainer'), false, 'other schools’ applications stay in the office view');
  assert.equal(all(f.section).some(item => item.textContent === 'Record decision'), false, 'no office decision form');
  assert.equal(texts(f.section).some(text => /previewing/.test(text)), false);
});

test('a site admin previewing a school sees the AD form with a note that only the school’s AD can submit', async () => {
  const f = mount({ manager: true, office: false, previewing: true });
  await f.gold.load();
  assert.ok(form(f.section));
  assert.ok(texts(f.section).includes('You’re previewing Colts Neck’s view. Only the school’s athletic director can submit an application.'));
});
