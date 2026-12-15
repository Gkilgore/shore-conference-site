// AD Resources → Gold Pass: the conference's Gold Pass application, online. Any school's AD (on the platform or not)
// applies for their school and follows each application's decision; the conference office records the Executive
// Committee's decision. The database checks every step (supabase/migrations/20261215120000_gold_pass.sql).
const goldPassCriteria = [
  ['Executive Committee service', 'All Principals, Superintendents and Athletic Directors who have served actively on the Executive Committee for at least one year.'],
  ['Conference president', 'President of the Shore Conference upon the completion of one year.'],
  ['Athletic director, 10 years', 'All Athletic Directors who have served in this capacity for ten (10) years at a Conference school or schools.'],
  ['Head coach, 15 years', 'All head coaches for fifteen (15) years at a Conference school or schools.'],
  ['Athletic director and head coach, 15 years', 'All Athletic Directors who served in a combination of #3 and #4 for a period of fifteen (15) years.'],
  ['Assistant coach, 20 years', 'All assistant coaches who have coached for twenty (20) or more years at a Conference school or schools.'],
  ['Certified athletic trainer, 15 years', 'All certified athletic trainers who have served for fifteen (15) years or more at a Conference school or schools.'],
  ['Other', 'Others as approved by the Executive Committee.'],
];

// officeView: the dashboard is in the conference office's view (not a school's). The database also answers "manager" for
// anyone who may record decisions, which includes a site admin or office member who is also a school's AD; in a school's
// view they still get that school's form, so the view decides which screen shows, not the account.
function startGoldPass(client, section, { currentSchool = () => null, adName = () => '', officeView = () => !currentSchool(), previewing = () => false } = {}) {
  if (!section) return { load() {}, reset() {} };
  const day = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  let applications = [], manager = false, requestNumber = 0, busy = false, message = '', show = 'waiting', editing = null;
  // What the AD has typed, kept while the section redraws (a message, an error) and cleared once submitted.
  let draft = {};

  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const button = (text, onClick, className = 'button secondary') => {
    const element = node('button', text, className);
    element.type = 'button';
    element.onclick = onClick;
    element.disabled = busy;
    return element;
  };
  const field = (label, control, hint) => {
    const wrap = node('label', '', 'gold-field');
    wrap.append(node('span', label, 'gold-label'), control);
    if (hint) wrap.append(node('small', hint, 'gold-hint'));
    return wrap;
  };
  const input = (name, value = '', extra = {}) => {
    const element = document.createElement(extra.tag ?? 'input');
    element.name = name;
    if (!extra.tag) element.type = extra.type ?? 'text';
    element.value = value;
    element.required = extra.required ?? true;
    if (extra.maxLength) element.maxLength = extra.maxLength;
    if (extra.placeholder) element.placeholder = extra.placeholder;
    if (extra.rows) element.rows = extra.rows;
    return element;
  };
  const statusText = application => application.status === 'approved' ? 'Approved ' + day.format(new Date(application.decision_date + 'T12:00:00Z'))
    : application.status === 'denied' ? 'Denied ' + day.format(new Date(application.decision_date + 'T12:00:00Z'))
    : application.status === 'withdrawn' ? 'Withdrawn' : 'Waiting for the Executive Committee';
  const say = text => { message = text; render(); };

  async function load() {
    const request = ++requestNumber;
    const school = currentSchool();
    const { data, error } = await client.rpc('read_gold_pass_applications', { p_school: school?.slug ?? null });
    if (request !== requestNumber) return;
    if (error) {
      applications = [];
      manager = false;
      message = error.code === 'PGRST202' || /function/i.test(error.message ?? '')
        ? 'Gold Pass applications open once the database update is applied.'
        : 'Gold Pass applications could not load. Refresh to try again.';
    } else {
      manager = Boolean(data.manager) && officeView();
      // A school's view lists only that school's applications, even for an account that can see every school's.
      applications = (data.applications ?? []).filter(application => manager || !school || application.school_id === school.slug);
    }
    render();
  }

  // ----- An AD's application form and their school's applications -----
  function applyForm() {
    const school = currentSchool();
    const form = node('form', '', 'gold-form');
    form.noValidate = false;
    const name = input('applicant_name', draft.applicant_name ?? '', { maxLength: 120 });
    const position = input('applicant_position', draft.applicant_position ?? '', { maxLength: 120, placeholder: 'Head football coach' });
    const district = input('school_district', draft.school_district ?? school?.name ?? '', { maxLength: 160 });
    const criterion = document.createElement('select');
    criterion.name = 'criterion';
    criterion.required = true;
    criterion.append(new Option('Choose a criterion', ''), ...goldPassCriteria.map(([label], index) => new Option((index + 1) + '. ' + label, String(index + 1))));
    criterion.value = draft.criterion ?? '';
    const criterionText = node('small', goldPassCriteria[Number(criterion.value) - 1]?.[1] ?? '', 'gold-hint');
    criterion.onchange = () => { criterionText.textContent = goldPassCriteria[Number(criterion.value) - 1]?.[1] ?? ''; };
    const details = input('service_details', draft.service_details ?? '', { tag: 'textarea', rows: 4, maxLength: 2000,
      placeholder: 'Positions, schools and years. For example: head football coach, Colts Neck, 2008 to 2026.' });
    const ad = input('ad_name', draft.ad_name ?? adName(), { maxLength: 120 });
    const principal = input('principal_name', draft.principal_name ?? '', { maxLength: 120 });
    const approved = input('principal_approved', '', { type: 'checkbox' });
    approved.value = 'yes';
    approved.checked = Boolean(draft.principal_approved);
    const keep = () => {
      draft = { applicant_name: name.value, applicant_position: position.value, school_district: district.value, criterion: criterion.value,
        service_details: details.value, ad_name: ad.value, principal_name: principal.value, principal_approved: approved.checked };
    };
    const applicant = node('fieldset', '', 'gold-fieldset');
    applicant.append(node('legend', 'Applicant'), field('Name', name), field('Position', position),
      field('School district', district), field('Criterion', criterion), criterionText,
      field('Service', details, 'What makes the applicant eligible under that criterion.'));
    const authorization = node('fieldset', '', 'gold-fieldset');
    const check = node('label', '', 'gold-check');
    check.append(approved, node('span', 'The principal has approved this application.'));
    authorization.append(node('legend', 'Authorization'), field('Athletic director', ad), field('Principal', principal), check);
    const submit = node('button', busy ? 'Submitting…' : 'Submit application', 'button primary');
    submit.type = 'submit';
    submit.disabled = busy;
    form.append(applicant, authorization, submit);
    form.oninput = form.onchange = keep;
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy || !school) return;
      if (form.reportValidity && !form.reportValidity()) return;
      keep();
      busy = true;
      say('');
      const { error } = await client.rpc('submit_gold_pass_application', { p_school: school.slug, p_application: { ...draft } });
      busy = false;
      if (error) return say(error.message && error.code === '22023' ? error.message : 'The application could not be submitted. Check your connection and try again.');
      message = 'Application submitted for ' + draft.applicant_name.trim() + '. The conference secretary will bring it to the Executive Committee.';
      draft = {};
      await load();
    };
    return form;
  }

  function schoolList() {
    const list = node('ul', '', 'gold-list');
    for (const application of applications) {
      const item = node('li', '', 'gold-item is-' + application.status);
      const head = node('div', '', 'gold-item-head');
      head.append(node('strong', application.applicant_name), node('span', statusText(application), 'gold-status is-' + application.status));
      item.append(head, node('p', application.applicant_position + ' · Criterion ' + application.criterion + ': ' +
        goldPassCriteria[application.criterion - 1][0] + ' · Submitted ' + stamp.format(new Date(application.submitted_at)), 'gold-meta'));
      if (application.decision_comments) item.append(node('p', application.decision_comments, 'gold-comments'));
      if (application.status === 'submitted') {
        item.append(button('Withdraw', async () => {
          busy = true;
          render();
          const { error } = await client.rpc('withdraw_gold_pass_application', { p_id: application.id });
          busy = false;
          message = error ? 'The application could not be withdrawn. Refresh and try again.' : application.applicant_name + '’s application was withdrawn.';
          await load();
        }));
      }
      list.append(item);
    }
    return list;
  }

  // ----- The office's review: every school's applications, and the Executive Committee decision -----
  function decisionForm(application) {
    const form = node('form', '', 'gold-decision');
    const choice = node('div', '', 'gold-choice');
    choice.setAttribute('role', 'radiogroup');
    choice.setAttribute('aria-label', 'Executive Committee decision');
    const radios = ['approved', 'denied'].map(value => {
      const label = node('label', '', 'gold-check');
      const radio = input('decision-' + application.id, value, { type: 'radio' });
      radio.checked = application.status === value;
      label.append(radio, node('span', value === 'approved' ? 'Approved' : 'Denied'));
      choice.append(label);
      return radio;
    });
    const date = input('decision_date', application.decision_date ?? new Date().toLocaleDateString('en-CA'), { type: 'date' });
    const comments = input('decision_comments', application.decision_comments ?? '', { tag: 'textarea', rows: 2, maxLength: 2000, required: false });
    const save = node('button', 'Record decision', 'button primary');
    save.type = 'submit';
    save.disabled = busy;
    const actions = node('div', '', 'actions');
    actions.append(save);
    if (application.status !== 'submitted') actions.append(button('Mark as waiting', () => decide(application, 'submitted', null, '')));
    if (editing === application.id) actions.append(button('Cancel', () => { editing = null; render(); }));
    form.append(choice, field('Date of Executive Committee action', date), field('Comments', comments), actions);
    form.onsubmit = event => {
      event.preventDefault();
      const status = radios.find(radio => radio.checked)?.value;
      if (!status) return say('Choose Approved or Denied.');
      return decide(application, status, date.value, comments.value);
    };
    return form;
  }

  async function decide(application, status, date, comments) {
    if (busy) return;
    busy = true;
    say('');
    const { error } = await client.rpc('decide_gold_pass_application', { p_id: application.id, p_status: status,
      p_decision_date: date || null, p_comments: comments, p_expected_revision: application.revision });
    busy = false;
    editing = null;
    message = error ? (error.code === '40001' || error.code === '22023' ? error.message : 'The decision could not be saved. Try again.')
      : status === 'submitted' ? application.applicant_name + '’s application is waiting again.'
      : 'Decision recorded for ' + application.applicant_name + '. ' + application.school_name + '’s AD sees it now.';
    await load();
  }

  function reviewList() {
    const waiting = applications.filter(application => application.status === 'submitted');
    const shown = show === 'waiting' ? waiting : applications;
    const tools = node('div', '', 'gold-filter');
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', 'Show');
    for (const [value, label] of [['waiting', 'Waiting (' + waiting.length + ')'], ['all', 'All (' + applications.length + ')']]) {
      const choice = button(label, () => { show = value; render(); });
      choice.disabled = false;
      choice.setAttribute('aria-pressed', String(show === value));
      tools.append(choice);
    }
    const list = node('ul', '', 'gold-list');
    for (const application of shown) {
      const item = node('li', '', 'gold-item is-' + application.status);
      const head = node('div', '', 'gold-item-head');
      head.append(node('strong', application.applicant_name + ' · ' + application.school_name), node('span', statusText(application), 'gold-status is-' + application.status));
      const facts = node('dl', '', 'gold-facts');
      for (const [term, value] of [['Position', application.applicant_position], ['School district', application.school_district],
        ['Criterion', application.criterion + '. ' + goldPassCriteria[application.criterion - 1][1]], ['Service', application.service_details],
        ['Athletic director', application.ad_name], ['Principal', application.principal_name + ' (approved)'],
        ['Submitted', stamp.format(new Date(application.submitted_at)) + ' by ' + application.submitted_by]]) {
        const row = node('div');
        row.append(node('dt', term), node('dd', value));
        facts.append(row);
      }
      item.append(head, facts);
      if (application.decision_comments && editing !== application.id) item.append(node('p', application.decision_comments, 'gold-comments'));
      if (application.status === 'submitted' || editing === application.id) item.append(decisionForm(application));
      else if (application.status !== 'withdrawn') item.append(button('Change decision', () => { editing = application.id; render(); }));
      list.append(item);
    }
    if (!shown.length) list.append(node('li', show === 'waiting' ? 'No applications are waiting for a decision.' : 'No applications yet.', 'staff-empty'));
    return [tools, list];
  }

  function render() {
    const parts = [node('h4', 'Gold Pass Application', 'visually-hidden'),
      node('p', manager ? 'Applications from every school. Record the Executive Committee’s decision on each; the school’s AD sees it right away.'
        : 'Apply for a Shore Conference Gold Pass for someone at your school. The conference secretary brings each application to the Executive Committee, and its decision shows here.', 'staff-hint')];
    const criteria = node('details', '', 'gold-criteria');
    criteria.open = !manager && !applications.length;
    const list = node('ol');
    for (const [, text] of goldPassCriteria) list.append(node('li', text));
    criteria.append(node('summary', 'Eligibility criteria'), list);
    parts.push(criteria);
    if (message) {
      const status = node('p', message, 'gold-message');
      status.setAttribute('role', 'status');
      parts.push(status);
    }
    if (manager) parts.push(...reviewList());
    else if (currentSchool()) {
      if (previewing()) parts.push(node('p', 'You’re previewing ' + currentSchool().name + '’s view. Only the school’s athletic director can submit an application.', 'gold-message'));
      parts.push(node('h5', 'New application', 'gold-subhead'), applyForm());
      const returnTo = node('p', 'Goes to Joshua Aronowitz, CAA, Shore Conference Secretary.', 'gold-return');
      parts.push(returnTo);
      if (applications.length) parts.push(node('h5', 'Your school’s applications', 'gold-subhead'), schoolList());
    }
    section.replaceChildren(...parts);
  }

  return { load, reset() { requestNumber++; applications = []; message = ''; editing = null; draft = {}; section.replaceChildren(); } };
}
