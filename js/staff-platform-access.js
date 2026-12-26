// Staff access → Using the platform: one On/Off switch per school, for the conference office and site admins.
// On: the school's AD has every feature. Off: the AD still signs in to get the school's divisional schedules, and can
// send a "Turn on full access" request, which shows here at the top. Turning a school on answers its request.
// The database enforces the switch (supabase/migrations/20261214180000_platform_access.sql); this only shows it.
function startPlatformAccess(client, section, { onChange = () => {} } = {}) {
  if (!section) return { load() {}, reset() {} };
  const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  let schools = [], query = '', show = 'all', confirming = null, busy = false, requestNumber = 0, message = '';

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

  async function load() {
    const request = ++requestNumber;
    const { data, error } = await client.rpc('read_platform_access');
    if (request !== requestNumber) return;
    if (error || !data?.manager || !Array.isArray(data.schools)) {
      // Before the database update, or for an account that can't manage it: the section stays out of the way.
      section.hidden = true;
      return;
    }
    schools = data.schools;
    section.hidden = false;
    render();
  }

  async function set(school, on) {
    if (busy) return;
    busy = true;
    confirming = null;
    message = (on ? 'Turning on full access for ' : 'Turning off full access for ') + school.name + '…';
    render();
    const { data, error } = await client.rpc('set_platform_access', { p_school: school.slug, p_on: on });
    busy = false;
    if (error) {
      message = error.message?.includes('Add this school') ? error.message
        : 'The change could not be saved. Check your connection and try again.';
      render();
      return;
    }
    schools = data.schools;
    message = on ? school.name + ' has full access. Its AD sees every feature the next time a page loads.'
      : school.name + ' is off. Its AD still signs in to get divisional schedules.';
    render();
    onChange();
  }

  function render() {
    const on = schools.filter(school => school.platform_access && school.has_ad).length;
    const requests = schools.filter(school => school.request);
    const parts = [node('h4', 'Using the platform'),
      node('p', 'Every AD signs in to get their divisional schedules. Schools that are on also keep their own calendar, ' +
        'finish conference games, transportation and reports here. Off schools see their divisional schedules only.', 'staff-hint')];

    if (requests.length) {
      const box = node('div', '', 'platform-requests');
      box.append(node('p', requests.length === 1 ? '1 school asked for full access' : requests.length + ' schools asked for full access',
        'platform-requests-title'));
      const list = node('ul');
      for (const school of requests) {
        const item = node('li');
        item.append(node('span', school.name + ' · ' + school.request.requested_by + ' · ' + stamp.format(new Date(school.request.requested_at))),
          button('Turn on', () => set(school, true), 'button primary'), button('Decline', () => set(school, false)));
        list.append(item);
      }
      box.append(list);
      parts.push(box);
    }

    const tools = node('div', '', 'platform-tools');
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'School';
    search.value = query;
    search.setAttribute('aria-label', 'Find a school');
    search.oninput = () => {
      query = search.value.trim().toLowerCase();
      render();
      // The list is drawn again; keep typing in the new box.
      const next = section.querySelector?.('.platform-tools input');
      if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
    };
    const filter = node('div', '', 'platform-filter');
    filter.setAttribute('role', 'group');
    filter.setAttribute('aria-label', 'Show');
    for (const [value, label] of [['all', 'All'], ['on', 'On'], ['off', 'Off']]) {
      const choice = button(label, () => { show = value; render(); }, 'button secondary');
      choice.disabled = false;
      choice.setAttribute('aria-pressed', String(show === value));
      filter.append(choice);
    }
    tools.append(search, filter, node('span', on + ' of ' + schools.length + ' schools on', 'staff-hint'));
    parts.push(tools);

    const visible = schools.filter(school => (!query || school.name.toLowerCase().includes(query)) &&
      (show === 'all' || (show === 'on') === Boolean(school.platform_access && school.has_ad)));
    const table = node('table', '', 'platform-table');
    const head = node('thead');
    const headRow = node('tr');
    for (const label of ['School', 'AD account', 'Using the platform']) {
      const cell = node('th', label);
      cell.scope = 'col';
      headRow.append(cell);
    }
    head.append(headRow);
    const body = node('tbody');
    for (const school of visible) {
      const row = node('tr');
      const live = Boolean(school.platform_access && school.has_ad);
      const switchCell = node('td');
      if (confirming === school.slug) {
        // Turning a school off takes features away, so it asks once, right in the row.
        const ask = node('div', '', 'platform-confirm');
        ask.append(node('span', 'Turn off full access?'), button('Turn off', () => set(school, false), 'button primary is-danger'),
          button('Keep on', () => { confirming = null; render(); }));
        switchCell.append(ask);
      } else {
        const toggle = button('', () => {
          if (live) { confirming = school.slug; render(); } else set(school, true);
        }, 'platform-switch' + (live ? ' is-on' : ''));
        toggle.setAttribute('role', 'switch');
        toggle.setAttribute('aria-checked', String(live));
        toggle.setAttribute('aria-label', 'Using the platform: ' + school.name);
        toggle.append(node('span', '', 'platform-switch-track'), node('span', live ? 'On' : 'Off', 'platform-switch-label'));
        toggle.disabled = busy || (!school.has_ad && !live);
        switchCell.append(toggle);
        if (!school.has_ad) switchCell.append(node('small', 'Add the AD above first', 'platform-note'));
      }
      row.append(node('th', school.name), node('td', school.has_ad ? 'Yes' : 'None yet'), switchCell);
      row.firstChild.scope = 'row';
      body.append(row);
    }
    if (!visible.length) {
      const row = node('tr'), cell = node('td', 'No schools match.');
      cell.colSpan = 3;
      row.append(cell);
      body.append(row);
    }
    table.append(head, body);
    const wrap = node('div', '', 'staff-table-wrap');
    wrap.append(table);
    parts.push(wrap);
    const status = node('p', message, 'platform-status');
    status.setAttribute('role', 'status');
    parts.push(status);
    section.replaceChildren(...parts);
  }

  return {
    load,
    // After an AD is added: whether their school still has divisional schedules only, and the switch itself.
    isOff: slug => schools.some(school => school.slug === slug && !school.platform_access),
    turnOn: async slug => {
      const school = schools.find(item => item.slug === slug);
      if (school) await set(school, true);
      return Boolean(schools.find(item => item.slug === slug)?.platform_access);
    },
    reset() { requestNumber++; schools = []; confirming = null; message = ''; section.hidden = true; section.replaceChildren(); },
  };
}
