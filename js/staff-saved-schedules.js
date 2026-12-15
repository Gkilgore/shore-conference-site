// Manages unfinished builder saves by creator, with checked deletion and read-only delivery history.
function startStaffSavedSchedules(store, { owner, canManageAll, canBuild, openBuild, onDeleted = () => {} }) {
  const get = id => document.getElementById('saved-schedules-' + id);
  const list = get('list'), status = get('status'), scope = get('scope');
  const state = get('state'), search = get('search'), refresh = get('refresh');
  let records = [], generation = 0, stopped = false;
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
  const title = row => {
    const setup = row.document?.setup ?? {};
    return [setup.year, setup.gender, setup.level, setup.sport, setup.division || 'Unnamed division'].filter(Boolean).join(' · ');
  };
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
      } else summary.append(node('p', 'Sent. The delivery record supports school assignments and calendar listings.', 'staff-hint'));
      item.append(summary, actions); return item;
    }));
    if (!shown.length) list.append(node('li', query ? 'No saved schedules match this search.' : state.value === 'draft' ? 'No unfinished schedule saves.' : 'No sent schedules.', 'staff-empty'));
  }
  async function load() {
    const request = ++generation; status.textContent = 'Loading saved schedules…'; refresh.disabled = true;
    try {
      const data = await store.list(); if (stopped || request !== generation) return;
      records = data; status.textContent = store.removalAvailable === false ? 'Shared-save deletion needs the saved-schedule database update. Browser drafts can still be deleted here.' : '';
    } catch (error) {
      if (stopped || request !== generation) return;
      records = []; status.textContent = error.message || 'Saved schedules could not load. Refresh to try again.';
    }
    if (stopped || request !== generation) return;
    refresh.disabled = false; render();
  }
  function view(row) {
    const entries = node('ul', undefined, 'game-list');
    const schoolName = slug => typeof shoreSchools !== 'undefined' ? shoreSchools[slug]?.name ?? slug : slug;
    for (const game of row.document?.games ?? []) entries.append(node('li', [game.date, schoolName(game.home), 'vs.', schoolName(game.away)].filter(Boolean).join(' · ')));
    if (!entries.children.length) entries.append(node('li', 'No matchups saved yet.'));
    dialog.replaceChildren(node('h2', title(row)), entries, button('Close', () => dialog.close())); dialog.showModal();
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
    reset() { generation++; records = []; dialog.close(); list.replaceChildren(); status.textContent = ''; refresh.disabled = false; },
    stop() { stopped = true; generation++; dialog.remove(); state.onchange = search.oninput = refresh.onclick = null; },
  };
}
