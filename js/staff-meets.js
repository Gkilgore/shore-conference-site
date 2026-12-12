// Conference meets: the office posts championships and other multi-school meets straight to the calendars.
function startStaffMeets(client, { schools }) {
  const byId = id => document.getElementById(id);
  const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  let ready = false, meets = [], editing = null, busy = false, stopped = false, request = 0;
  let list, status, form, formStatus, dayList, schoolList;

  const newDayId = () => 'd' + Math.random().toString(36).slice(2, 10);
  const field = (label, input) => { const wrap = document.createElement('label'); wrap.append(label, input); return wrap; };
  function control(tag, attributes = {}) {
    const element = document.createElement(tag);
    Object.assign(element, attributes);
    return element;
  }
  function button(text, onclick, className = 'button secondary') {
    const element = control('button', { type: 'button', className, textContent: text });
    element.addEventListener('click', onclick);
    return element;
  }

  // One row per day. Its identity stays with it when the date moves, so calendars update the same entry.
  function dayRow(day = {}) {
    const row = control('li', { className: 'meet-day filters' });
    row.dataset.id = day.id || newDayId();
    const statusSelect = control('select', { name: 'status' });
    statusSelect.append(...['Scheduled', 'Postponed', 'Canceled'].map(value => new Option(value, value)));
    statusSelect.value = day.status || 'Scheduled';
    row.append(
      field('Date', control('input', { type: 'date', name: 'date', required: true, value: day.date || '' })),
      field('Time', control('input', { type: 'time', name: 'start_time', value: day.start_time || '' })),
      field('Location', control('input', { name: 'location', maxLength: 120, value: day.location || '' })),
      field('Status', statusSelect),
      field('Notes', control('input', { name: 'notes', maxLength: 500, value: day.notes || '' })),
      button('Remove day', () => { if (dayList.children.length > 1) { row.remove(); dayList.lastElementChild?.querySelector('input')?.focus(); } }));
    return row;
  }

  function schoolBoxes(chosen = []) {
    schoolList.replaceChildren(...schools().filter(school => school.is_conference_member).map(school => {
      const box = control('input', { type: 'checkbox', value: school.slug, checked: chosen.includes(school.slug) });
      const label = control('label'); label.append(box, school.name);
      return label;
    }));
  }

  function open(meet = null) {
    editing = meet;
    const doc = meet?.document ?? { gender: 'Boys and Girls', level: 'Varsity', season: 'Spring', schools: [], days: [{}] };
    for (const name of ['title', 'sport', 'gender', 'level', 'season', 'notes']) form.elements[name].value = doc[name] ?? '';
    schoolBoxes(doc.schools);
    dayList.replaceChildren(...(doc.days?.length ? doc.days : [{}]).map(dayRow));
    byId('meet-form-title').textContent = meet ? 'Edit meet' : 'New meet';
    byId('meet-delete').hidden = !meet;
    formStatus.textContent = '';
    form.hidden = false;
    form.elements.title.focus();
  }
  function close() { editing = null; form.hidden = true; formStatus.textContent = ''; }

  function readForm() {
    const value = name => form.elements[name].value.trim();
    return { title: value('title'), sport: value('sport'), gender: value('gender'), level: value('level'), season: value('season'),
      notes: value('notes'), schools: [...schoolList.querySelectorAll('input:checked')].map(box => box.value),
      days: [...dayList.children].map(row => {
        const read = name => row.querySelector(`[name="${name}"]`).value.trim();
        return { id: row.dataset.id, date: read('date'), start_time: read('start_time') || null, location: read('location'),
          status: read('status'), notes: read('notes') };
      }) };
  }

  const problem = error => error?.code === '40001' ? 'Someone changed this meet. Close it and open it again.'
    : error?.code === '22023' ? error.message : 'The meet was not saved. Try again.';
  function setBusy(value) {
    busy = value;
    form.querySelectorAll('input, select, textarea, button').forEach(element => { element.disabled = value; });
    byId('meets-new').disabled = value;
  }

  async function save(event) {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    const doc = readForm();
    if (!doc.schools.length) { formStatus.textContent = 'Choose at least one school.'; return; }
    setBusy(true); formStatus.textContent = 'Saving…';
    const { error } = await client.rpc('save_conference_meet', { p_id: editing?.id ?? null, p_revision: editing?.revision ?? null, p_document: doc });
    if (stopped) return;
    setBusy(false);
    if (error) { formStatus.textContent = problem(error); return; }
    close();
    status.textContent = 'Saved. "' + doc.title + '" is on the calendars now.';
    await load();
  }

  async function remove(meet) {
    if (busy || !confirm('Remove "' + meet.document.title + '" from every calendar?')) return;
    setBusy(true); status.textContent = 'Removing…';
    const { error } = await client.rpc('delete_conference_meet', { p_id: meet.id, p_revision: meet.revision });
    if (stopped) return;
    setBusy(false);
    status.textContent = error ? problem(error).replace('saved', 'removed') : 'Removed from the calendars.';
    if (!error && editing?.id === meet.id) close();
    await load();
  }

  function dates(days = []) {
    const sorted = days.map(day => day.date).filter(Boolean).sort();
    if (!sorted.length) return '';
    const [first, last] = [sorted[0], sorted.at(-1)].map(date => dayFormat.format(new Date(date)));
    return first === last ? first : first + ' to ' + last;
  }

  function render() {
    list.replaceChildren(...meets.map(meet => {
      const doc = meet.document, item = control('li'), text = control('div');
      text.append(control('strong', { textContent: doc.title }),
        control('div', { className: 'committee-game-meta', textContent: [doc.gender, doc.level, doc.sport].join(' ') + ' · ' +
          dates(doc.days) + ' · ' + doc.days.length + (doc.days.length === 1 ? ' day' : ' days') + ' · ' +
          doc.schools.length + (doc.schools.length === 1 ? ' school' : ' schools') }));
      const actions = control('div', { className: 'actions' });
      actions.append(button('Edit', () => open(meet)), button('Remove', () => remove(meet)));
      item.append(text, actions);
      return item;
    }));
    list.hidden = !meets.length;
    if (!meets.length && !status.textContent) status.textContent = 'No meets yet. Use New meet to add one.';
  }

  async function load() {
    if (stopped) return;
    if (!ready) {
      ready = true;
      list = byId('meets-list'); status = byId('meets-status'); form = byId('meet-form');
      formStatus = byId('meet-form-status'); dayList = byId('meet-days'); schoolList = byId('meet-schools');
      fillTeamSports(form.elements.sport);
      byId('meets-new').addEventListener('click', () => open());
      byId('meet-add-day').addEventListener('click', () => {
        const row = dayRow(); dayList.append(row); row.querySelector('input').focus();
      });
      byId('meet-schools-all').addEventListener('click', () => schoolList.querySelectorAll('input').forEach(box => { box.checked = true; }));
      byId('meet-schools-clear').addEventListener('click', () => schoolList.querySelectorAll('input').forEach(box => { box.checked = false; }));
      byId('meet-cancel').addEventListener('click', close);
      byId('meet-delete').addEventListener('click', () => editing && remove(editing));
      form.addEventListener('submit', save);
    }
    const current = ++request;
    const { data, error } = await client.from('conference_meets').select('id,revision,document,updated_at').order('updated_at', { ascending: false });
    if (stopped || current !== request) return;
    if (error) { status.textContent = 'Meets are not available yet.'; return; }
    meets = data;
    render();
  }

  return { load, stop() { stopped = true; request++; } };
}
