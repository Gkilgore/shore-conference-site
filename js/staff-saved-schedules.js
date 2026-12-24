// Manages unfinished builder saves by creator, with checked deletion and read-only delivery history.
function startStaffSavedSchedules(store, { owner, canManageAll, canBuild, openBuild, onDeleted = () => {} }) {
  const get = id => document.getElementById('saved-schedules-' + id);
  const list = get('list'), status = get('status'), scope = get('scope');
  const state = get('state'), search = get('search'), refresh = get('refresh');
  let records = [], progress = null, generation = 0, stopped = false;
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const button = (text, action, style = 'secondary') => {
    const element = node('button', text, 'button ' + style); element.type = 'button'; element.onclick = action; return element;
  };
  const dialog = node('dialog', undefined, 'game-details');
  dialog.setAttribute('aria-label', 'Saved schedule'); document.body.append(dialog);
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  const title = row => scheduleTitle(row.document);
  // Each school's posting of a sent schedule. Null until the database has the update, and then nothing is said about it.
  const schoolsOf = row => progress?.filter(item => item.build_id === row.id) ?? [];
  function browserRow() {
    if (!owner()) return null;
    const saved = readBuilderBrowserSave(owner());
    if (!hasBuilderBrowserWork(saved) || records.some(row => row.id === saved.shared?.id)) return null;
    return { local:true, localId:saved.shared?.id ?? null, state:'draft', document:saved, created_by_email:owner() };
  }
  function render() {
    scope.textContent = canManageAll() ? 'All shared schedule saves. Browser drafts are for this account on this device.' : canBuild() ? 'Your schedule saves.' : 'Only schedule saves you created. School schedule building is coming later.';
    const local = browserRow(), query = search.value.trim().toLowerCase();
    const shown = [...(local ? [local] : []), ...records].filter(row =>
      (canManageAll() || row.created_by_email === owner()) && row.state === state.value &&
      (title(row) + ' ' + (row.created_by_email ?? '')).toLowerCase().includes(query));
    list.replaceChildren(...shown.map(row => {
      const item = node('li'), summary = node('div'), count = row.document?.games?.length ?? 0;
      summary.append(node('strong', title(row)), node('p', (row.local ? 'Browser draft · ' : '') + count +
        (count === 1 ? ' matchup' : ' matchups') + ' · ' + (row.created_by_email || 'Earlier save — creator not recorded') +
        (row.updated_at ? ' · Saved ' + new Date(row.updated_at).toLocaleString() : ''), 'staff-hint'));
      const actions = node('div', undefined, 'actions'); actions.append(button('View', () => view(row)));
      if (row.state === 'draft') {
        if (canBuild() && (!row.local || !row.localId)) actions.append(button('Continue', () => openBuild(row.local ? null : row.id)));
        const remove = button('Delete', () => confirmDelete(row)); remove.disabled = !row.local && store.removalAvailable === false; actions.append(remove);
      } else {
        const { text, toEmail } = scheduleProgress(schoolsOf(row));
        summary.append(node('p', text || 'Sent. The delivery record supports school assignments and calendar listings.', text ? undefined : 'staff-hint'));
        if (toEmail && canManageAll()) {
          const email = button('Email ' + toEmail + (toEmail === 1 ? ' AD' : ' ADs'), async () => {
            email.disabled = true; status.textContent = 'Emailing…';
            const result = await store.email(row.id);
            if (stopped) return;
            await load();
            status.textContent = result.text;
          });
          actions.append(email);
        }
      }
      item.append(summary, actions); return item;
    }));
    if (!shown.length) list.append(node('li', query ? 'No saved schedules match this search.' : state.value === 'draft' ? 'No unfinished schedule saves.' : 'No sent schedules.', 'staff-empty'));
  }
  async function load() {
    const request = ++generation; status.textContent = 'Loading saved schedules…'; refresh.disabled = true;
    try {
      const [data, posting] = await Promise.all([store.list(), store.progress?.() ?? null]);
      if (stopped || request !== generation) return;
      records = data; progress = posting; status.textContent = store.removalAvailable === false ? 'Shared-save deletion needs the saved-schedule database update. Browser drafts can still be deleted here.' : '';
    } catch (error) {
      if (stopped || request !== generation) return;
      records = []; status.textContent = error.message || 'Saved schedules could not load. Refresh to try again.';
    }
    if (stopped || request !== generation) return;
    refresh.disabled = false; render();
  }
  function view(row) {
    const entries = node('ul', undefined, 'schedule-progress');
    const schoolName = slug => typeof shoreSchools !== 'undefined' ? shoreSchools[slug]?.name ?? slug : slug;
    for (const game of row.document?.games ?? []) {
      const line = node('li');
      line.append(node('strong', game.date ? new Date(game.date + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : 'No date'),
        node('span', schoolName(game.away) + ' @ ' + schoolName(game.home)));
      entries.append(line);
    }
    if (!entries.children.length) entries.append(node('li', 'No matchups saved yet.'));
    const schools = schoolsOf(row), posting = [];
    if (schools.length) {
      const list = node('ul', undefined, 'schedule-progress');
      for (const school of schools) {
        const line = node('li');
        const day = school.emailed_at && new Date(school.emailed_at).toLocaleDateString([], { month: 'short', day: 'numeric' });
        line.append(node('strong', school.school_name), node('span', schoolProgress(school)),
          node('span', !school.has_ad ? 'No AD account' : day ? 'AD emailed ' + day : 'AD not emailed', 'staff-hint'));
        list.append(line);
      }
      posting.push(node('h3', 'Schools'), node('p', scheduleProgress(schools).text), list, node('h3', 'Matchups'));
    }
    dialog.replaceChildren(node('h2', title(row)), ...posting, entries, button('Close', () => dialog.close())); dialog.showModal();
  }
  function confirmDelete(row) {
    const actions = node('div', undefined, 'actions'), cancel = button('Keep save', () => dialog.close());
    const confirm = button('Delete saved schedule', async () => {
      confirm.disabled = cancel.disabled = true;
      try {
        if (row.local) {
          if (!removeBuilderBrowserSave(owner(), row.localId, row.document)) throw new Error('This browser save changed or could not be removed. Refresh before deleting.');
        } else { await store.remove(row); removeBuilderBrowserSave(owner(), row.id); }
        onDeleted(row.local ? row.localId : row.id); dialog.close(); await load();
        if (!stopped) status.textContent = 'Saved schedule deleted.';
      } catch (error) {
        dialog.close(); await load(); if (!stopped) status.textContent = error.message || 'The save could not be deleted.';
      }
    }, 'primary');
    actions.append(confirm, cancel);
    dialog.replaceChildren(node('h2', 'Delete this unfinished save?'), node('p', title(row)),
      node('p', 'This removes the saved work and cannot be undone. Posted games and sent school assignments are kept.'), actions);
    dialog.showModal(); cancel.focus();
  }
  state.onchange = search.oninput = render; refresh.onclick = load;
  return { load,
    // Opens on the sent schedules, or on one of them, from the office's Overview.
    async showSent(id) {
      state.value = 'sent'; search.value = '';
      await load();
      const row = id && records.find(item => item.id === id);
      if (row && !stopped) view(row);
    },
    reset() { generation++; records = []; progress = null; dialog.close(); list.replaceChildren(); status.textContent = ''; refresh.disabled = false; },
    stop() { stopped = true; generation++; dialog.remove(); state.onchange = search.oninput = refresh.onclick = null; },
  };
}
