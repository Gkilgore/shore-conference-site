// Reviews invited staff access changes through the database's permission and revision checks.

// The message the office sends a person it just added: the site itself emails nobody about new access.
function staffWelcomeMessage({ name, email, role, school, address }) {
  return ['Hi ' + name + ',', '',
    'You now have ' + (role === 'ad' ? 'athletic director access for ' + school : 'conference admin access') + ' on the Shore Conference website.', '',
    'To sign in:', '1. Go to ' + address,
    '2. Choose Continue with Google, or type your email and choose Email me a sign-in link.',
    '3. Use this address: ' + email + '. Another address won’t work.', '',
    'If you use the email link, open it in the same browser you asked for it in.'].join('\n');
}

function startStaffAccess(client, invite, schoolsFn, directoryFn = () => []) {
  const get = name => document.getElementById('staff-access-' + name);
  const panel = get('panel'), form = get('form'), list = get('list'), status = get('status');
  const email = get('email'), name = get('name'), role = get('role'), school = get('school');
  const schoolField = get('school-field'), submit = get('submit'), cancelEdit = get('cancel-edit');
  const dialog = get('review'), confirm = get('review-confirm'), cancelReview = get('review-cancel');
  const search = get('search'), count = get('count');
  const columns = ['name', 'email', 'school', 'role'];
  let sortKey = 'name', descending = false;
  let accounts = [], actorRole = null, editing = null, pending = null;
  let requestNumber = 0, busy = false, saving = false, active = true;
  // Using the platform: each school's On/Off switch, above the people list (js/staff-platform-access.js).
  const schedulerAccess = typeof startSchedulerAccess === 'function' ? startSchedulerAccess(client) : null;
  const platform = typeof startPlatformAccess === 'function' ? startPlatformAccess(client, get('platform')) : { load() {}, reset() {} };
  const allowed = value => value === 'site_admin' || value === 'conference_office';
  const normalized = value => String(value || '').trim().toLowerCase();
  // One email can hold several access rows (say, conference admin and a school's AD). Each row is edited on its own.
  // A conference admin manages School AD rows only, and only for people whose every access is School AD.
  const sameEmail = account => accounts.filter(item => normalized(item.email) === normalized(account.email));
  const canManage = account => account.role !== 'site_admin' && normalized(account.email) !== normalized(invite.email) &&
    (actorRole === 'site_admin' || (actorRole === 'conference_office' && account.role === 'ad' &&
      sameEmail(account).every(item => item.role === 'ad')));
  const labelRole = value => value === 'ad' ? 'School AD' : value === 'conference_office' ? 'Conference admin' : 'Site admin';
  const schoolName = id => schoolsFn().find(item => item.slug === id)?.name ||
    directoryFn().find(item => item.slug === id)?.name || id || '';
  const availableSchools = () => {
    const active = schoolsFn().filter(item =>
      actorRole !== 'conference_office' || item.is_conference_member !== false);
    if (actorRole !== 'site_admin') return active;
    const bySlug = new Map(active.map(item => [item.slug, item]));
    for (const item of directoryFn()) if (!bySlug.has(item.slug)) bySlug.set(item.slug, item);
    return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  const assignment = account => labelRole(account.role) + (account.school_id ? ' — ' + schoolName(account.school_id) : '');

  function closeReview() {
    pending = null;
    confirm.disabled = true;
    if (dialog.open) dialog.close();
  }

  function syncFields() {
    const ad = role.value === 'ad';
    schoolField.hidden = !ad;
    school.required = ad;
    school.disabled = busy || !actorRole || !ad;
    email.disabled = busy || !actorRole || Boolean(editing);
    name.disabled = role.disabled = submit.disabled = busy || !actorRole;
    cancelEdit.disabled = busy;
    cancelEdit.hidden = !editing;
    submit.textContent = editing ? 'Save changes' : 'Add';
    list.querySelectorAll('button').forEach(button => button.disabled = busy);
  }

  function clearDraft() {
    editing = null;
    email.value = name.value = '';
    role.value = 'ad';
    school.value = '';
    closeReview();
    syncFields();
  }

  // What's left to do for someone just added: turn their school on, and tell them.
  function showNext(person) {
    const next = get('next');
    const words = (tag, text, className) => {
      const item = document.createElement(tag);
      item.textContent = text;
      if (className) item.className = className;
      return item;
    };
    const button = (text, action, className = 'button secondary') => {
      const item = words('button', text, className);
      item.type = 'button'; item.onclick = action;
      return item;
    };
    const parts = [words('h5', 'Next, for ' + person.name)];
    if (person.role === 'ad' && platform.isOff?.(person.school_id)) {
      const line = document.createElement('div');
      line.className = 'access-next-line';
      const text = words('p', schoolName(person.school_id) + ' is off, so its AD sees only divisional schedules.');
      const turnOn = button('Turn on full access', async () => {
        turnOn.disabled = true;
        const on = await platform.turnOn(person.school_id);
        if (!active) return;
        turnOn.disabled = false; turnOn.hidden = on;
        text.textContent = on ? schoolName(person.school_id) + ' has full access.' : 'Full access could not be turned on. Try again.';
      }, 'button primary');
      line.append(text, turnOn);
      parts.push(line);
    }
    const message = document.createElement('textarea');
    message.rows = 11;
    message.value = staffWelcomeMessage({ ...person, school: schoolName(person.school_id),
      address: typeof location === 'undefined' ? 'admin.html' : new URL('admin.html', location.href).href });
    const label = words('label', 'Message to send them');
    label.append(message);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const copied = words('p', '', 'staff-hint');
    copied.setAttribute('role', 'status');
    const mail = words('a', 'Open in your email', 'button secondary');
    const link = () => { mail.href = 'mailto:' + encodeURIComponent(person.email) + '?subject=' + encodeURIComponent('Your Shore Conference website access') +
      '&body=' + encodeURIComponent(message.value.replace(/\n/g, '\r\n')); };
    message.oninput = link;
    link();
    actions.append(button('Copy message', async () => {
      try { await navigator.clipboard.writeText(message.value); copied.textContent = 'Copied.'; }
      catch { message.focus(); message.select(); copied.textContent = 'Press Ctrl+C, or Command+C on a Mac, to copy it.'; }
    }), mail, button('Done', hideNext));
    parts.push(label, actions, copied);
    next.replaceChildren(...parts);
    next.hidden = false;
  }
  function hideNext() {
    const next = get('next');
    next.hidden = true;
    next.replaceChildren();
  }

  function reset() {
    hideNext();
    requestNumber++;
    schedulerAccess?.reset();
    platform.reset();
    accounts = [];
    actorRole = null;
    busy = saving = false;
    cancelReview.disabled = false;
    list.replaceChildren();
    role.replaceChildren();
    school.replaceChildren();
    panel.hidden = true;
    status.textContent = '';
    search.value = ''; sortKey = 'name'; descending = false; count.textContent = '';
    syncSort();
    clearDraft();
  }

  function option(value, text) {
    const item = document.createElement('option');
    item.value = value; item.textContent = text;
    return item;
  }

  function render() {
    role.replaceChildren(option('ad', 'School AD'),
      ...(actorRole === 'site_admin' ? [option('conference_office', 'Conference admin')] : []));
    school.replaceChildren(option('', 'Choose a school'),
      ...availableSchools().map(item => option(item.slug, item.name)));
    renderList();
    clearDraft();
  }

  function syncSort() {
    for (const key of columns) {
      const selected = key === sortKey;
      get('heading-' + key).setAttribute('aria-sort', selected ? (descending ? 'descending' : 'ascending') : 'none');
      get('arrow-' + key).textContent = selected && !descending ? '\u2191' : '\u2193';
      get('sort-' + key).setAttribute('aria-label', 'Sort by ' + key + (selected && !descending ? ', Z to A' : ', A to Z'));
    }
  }

  function renderList() {
    const query = normalized(search.value);
    const visible = accounts.filter(account => !query || normalized([
      account.name, account.email, schoolName(account.school_id) || 'No school assigned', labelRole(account.role),
    ].join(' ')).includes(query));
    const value = account => sortKey === 'school' ? schoolName(account.school_id) || 'No school assigned'
      : sortKey === 'role' ? labelRole(account.role) : sortKey === 'email' ? account.email : account.name || account.email;
    visible.sort((a, b) => (descending ? -1 : 1) *
      (value(a).localeCompare(value(b), undefined, {sensitivity: 'base'}) || a.email.localeCompare(b.email)));
    syncSort();
    count.textContent = visible.length + ' of ' + accounts.length + ' people';
    list.replaceChildren(...visible.map(account => {
      const row = document.createElement('tr');
      const heading = document.createElement('td');
      heading.textContent = account.name || account.email;
      const mail = document.createElement('td');
      mail.setAttribute('data-label', 'Email');
      mail.textContent = account.email;
      const assignedSchool = document.createElement('td');
      assignedSchool.setAttribute('data-label', 'School');
      assignedSchool.textContent = schoolName(account.school_id) || 'No school assigned';
      const accessRole = document.createElement('td');
      accessRole.setAttribute('data-label', 'Role');
      accessRole.textContent = labelRole(account.role);
      const actionCell = document.createElement('td');
      row.append(heading, mail, assignedSchool, accessRole, actionCell);
      if (canManage(account)) {
        const actions = document.createElement('div');
        actions.className = 'staff-actions';
        const edit = document.createElement('button');
        edit.type = 'button'; edit.className = 'button secondary'; edit.textContent = 'Edit';
        edit.setAttribute('aria-label', 'Edit ' + assignment(account) + ' access for ' + account.email);
        edit.onclick = () => {
          if (busy || !active || !canManage(account)) return;
          closeReview();
          editing = { ...account };
          email.value = account.email; name.value = account.name || '';
          role.value = account.role; school.value = account.school_id || '';
          status.textContent = 'Editing ' + account.email + '. Review the change before saving.';
          syncFields(); name.focus();
        };
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'button secondary'; remove.textContent = 'Remove';
        remove.setAttribute('aria-label', 'Remove ' + assignment(account) + ' access for ' + account.email);
        remove.onclick = () => {
          if (busy || !active || !canManage(account)) return;
          showReview({ ...account }, { ...account }, true);
        };
        edit.disabled = remove.disabled = busy;
        actions.append(edit, remove); actionCell.append(actions);
      }
      return row;
    }));
    if (!visible.length) {
      const row = document.createElement('tr'), cell = document.createElement('td');
      cell.colSpan = 5;
      cell.textContent = 'No people match your search.';
      row.append(cell); list.append(row);
    }
  }

  async function rpc(method, args) {
    try { return await client.rpc(method, args); }
    catch (_) { return {error: {code: 'network'}}; }
  }

  async function load() {
    if (!active || saving) return false;
    if (!allowed(invite.role)) { reset(); return false; }
    const request = ++requestNumber;
    actorRole = null;
    clearDraft();
    accounts = []; list.replaceChildren(); panel.hidden = true;
    busy = true; syncFields();
    status.textContent = 'Loading staff access…';
    const {data, error} = await rpc('list_staff_access');
    if (!active || request !== requestNumber) return false;
    busy = false;
    if (error || !allowed(data?.actor_role) || !Array.isArray(data?.accounts)) {
      reset();
      status.textContent = error?.code === '42501'
        ? 'Your account cannot manage staff access. Sign in again to refresh your access.'
        : 'Staff access could not load. Reopen Staff access to try again.';
      return false;
    }
    actorRole = data.actor_role;
    if (actorRole === 'site_admin') schedulerAccess?.load();
    accounts = data.accounts;
    render();
    panel.hidden = false;
    status.textContent = '';
    // Adding or removing an AD changes which schools can be switched on, so the switches load with the list.
    try { await platform.load(); } catch { /* The switches stay hidden; the people list still works. */ }
    return active && request === requestNumber;
  }

  function validate() {
    const draft = {email: normalized(email.value), name: name.value.trim(), role: role.value,
      school_id: role.value === 'ad' ? school.value : null};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email) || draft.email.length > 254) return 'Enter a valid email address.';
    if (!draft.name || draft.name.length > 100) return 'Enter a name of up to 100 characters.';
    if (draft.role !== 'ad' && !(actorRole === 'site_admin' && draft.role === 'conference_office')) {
      return actorRole === 'conference_office' ? 'Conference admins can manage School AD access only.' : 'Choose School AD or Conference admin access.';
    }
    if (draft.role === 'ad' && !availableSchools().some(item => item.slug === draft.school_id)) return 'Choose a school from the list.';
    if (editing && (draft.email !== normalized(editing.email) || !canManage(editing))) return 'Choose this person from the current access list again.';
    const held = accounts.find(account => normalized(account.email) === draft.email && account.role === draft.role &&
      account.access_revision !== editing?.access_revision);
    if (held) return 'This email already has ' + labelRole(draft.role) + ' access. Use Edit on that row.';
    return draft;
  }

  function showReview(draft, previous, remove) {
    pending = {draft, previous, remove};
    // The person's other access, which this change leaves as it is.
    const others = accounts.filter(account => normalized(account.email) === normalized(draft.email) &&
      account.access_revision !== previous?.access_revision).map(assignment);
    const keeps = others.length ? '\nTheir other access stays: ' + others.join(', ') + '.' : '';
    get('review-title').textContent = remove ? 'Review access removal' : previous ? 'Review access change' : 'Review access';
    get('review-summary').textContent = remove
      ? 'Remove ' + assignment(previous) + ' access for ' + draft.email + '?' + (others.length ? keeps
        : ' They will lose staff access when this change is saved.')
      : (previous ? 'Current access: ' + previous.email + ' — ' + assignment(previous) + '.\n' : '') +
        (!previous && others.length ? 'Added access: ' : 'Requested access: ') +
        draft.email + ' — ' + draft.name + ' — ' + assignment(draft) + '.' + keeps + '\n' +
        (others.length ? 'After signing in they switch between their access with Working as. ' : 'They sign in with this email. ') +
        'No email is sent.';
    confirm.textContent = remove ? 'Remove access' : previous ? 'Save change' : 'Add access';
    confirm.disabled = false;
    dialog.showModal();
  }

  form.onsubmit = event => {
    event.preventDefault();
    if (!active || busy || !actorRole) return;
    const draft = validate();
    if (typeof draft === 'string') { status.textContent = draft; return; }
    showReview(draft, editing ? {...editing} : null, false);
  };
  role.onchange = syncFields;
  search.oninput = renderList;
  for (const key of columns) get('sort-' + key).onclick = () => {
    descending = sortKey === key ? !descending : false;
    sortKey = key;
    renderList();
  };
  cancelEdit.onclick = () => { if (!busy) { clearDraft(); status.textContent = 'Access edit canceled.'; } };
  cancelReview.onclick = () => { if (!saving) closeReview(); };
  dialog.oncancel = event => { if (saving) event.preventDefault(); else closeReview(); };
  dialog.onclose = () => { pending = null; confirm.disabled = true; };
  confirm.onclick = async () => {
    if (!pending || busy || !active || !actorRole) return;
    hideNext();
    const action = pending, request = ++requestNumber;
    // Consume the review once; failures require a new review instead of resending old revisions.
    pending = null;
    busy = saving = true; syncFields(); confirm.disabled = true; cancelReview.disabled = true;
    const enrolling = !action.remove && action.draft.role === 'ad' &&
      !schoolsFn().some(item => item.slug === action.draft.school_id);
    const {error} = await rpc('manage_staff_access', {
      p_email: action.draft.email, p_name: action.draft.name, p_role: action.draft.role,
      p_school: action.draft.school_id, p_expected_revision: action.previous?.access_revision ?? null,
      p_remove: action.remove,
    });
    if (!active || request !== requestNumber) return;
    busy = saving = false; cancelReview.disabled = false; closeReview();
    // Refresh after every result, including denied writes, to discover revoked or changed access.
    if (!await load()) return;
    status.textContent = error?.code === '40001'
      ? 'Staff access changed while you were reviewing. Choose the person and review again.'
      : error?.code === '23505'
        ? 'This person already has that access. Use Edit on that row.'
      : error?.code === '42501'
        ? 'You can’t make this change. Choose a different one and review again.'
        : error ? 'The change may not have saved. Check the list before trying again.'
          : action.remove ? 'Access removed.' : enrolling
            ? 'School added to the platform and AD access added. Refresh the dashboard to open its schedule.'
            : action.previous ? 'Access updated.' : 'Access added. They sign in with that email.';
    if (!error && !action.remove && !action.previous) showNext(action.draft);
  };

  reset();
  return {load, reset, stop() {
    reset(); active = false;
    form.onsubmit = role.onchange = cancelEdit.onclick = cancelReview.onclick = confirm.onclick = null;
    dialog.oncancel = dialog.onclose = null;
    search.oninput = null;
    for (const key of columns) get('sort-' + key).onclick = null;
  }};
}
