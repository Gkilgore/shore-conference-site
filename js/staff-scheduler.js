// A person with more than one kind of staff access (for example a school's AD who is also a conference admin) gets a
// Working as drop-down at the top of the sidebar, one option per access. The sidebar shows only the active access's
// tabs; choosing another opens that workspace. Someone with one access sees no drop-down.
function drawStaffNavigation(rows, active, leave) {
  const switcher = document.getElementById('staff-other-schools');
  const officeNav = document.getElementById('staff-other-office');
  const heading = document.getElementById('staff-group-title');
  switcher.replaceChildren(); officeNav.replaceChildren();
  officeNav.hidden = heading.hidden = true;
  switcher.hidden = rows.length < 2;
  if (switcher.hidden) return;
  switcher.setAttribute('aria-label', 'Working as');
  const picker = document.createElement('div');
  picker.className = 'staff-role-picker';
  const label = document.createElement('label');
  label.htmlFor = 'staff-role-select';
  label.textContent = 'Working as';
  const select = document.createElement('select');
  select.id = 'staff-role-select';
  for (const row of rows) {
    const option = document.createElement('option');
    option.value = staffAccessKey(row);
    option.textContent = staffAccessLabel(row);
    option.selected = row === active;
    select.append(option);
  }
  select.onchange = () => {
    const chosen = select.value;
    // Unsaved work can stop the move; the drop-down then shows the current workspace again.
    select.value = staffAccessKey(active);
    leave(() => location.assign('admin.html?workspace=' + encodeURIComponent(chosen)));
  };
  picker.append(label, select);
  switcher.append(picker);
}

// A scheduler works only with the builder and the signed-in person's own saves.
function startSchedulerWorkspace(client, invite) {
  const get = id => document.getElementById(id);
  const layout = document.querySelector('.staff-layout');
  const builder = get('staff-committee-tab'), drafts = get('staff-saved-schedules-tab');
  const frame = get('staff-committee-frame');
  get('workspace-title').textContent = 'Conference scheduling';
  get('workspace-role').textContent = 'Shore Conference';
  get('workspace-logo').hidden = get('public-page-link').hidden = true;
  layout.classList.add('is-scheduler');
  let pending, stopped = false;
  const store = startScheduleBuilderStore(client, { owner: invite.email, onManage: () => drafts.click() });
  function openPending() {
    if (pending === undefined || !frame.contentWindow?.openScheduleBuilderSave) return;
    const id = pending; pending = undefined; frame.contentWindow.openScheduleBuilderSave(id);
  }
  const saves = startStaffSavedSchedules(store, { owner: () => invite.email, canBuild: () => true, canManageAll: () => false,
    openBuild(id) { pending = id; builder.click(); openPending(); },
    onDeleted: id => frame.contentWindow?.discardScheduleBuilderSave?.(id) });
  frame.onload = async () => { await frame.contentWindow?.connectScheduleBuilder?.(store); if (!stopped) openPending(); };
  function show() {
    const saved = location.hash === '#saved-schedules';
    get('staff-committee-panel').hidden = saved; get('staff-saved-schedules-panel').hidden = !saved;
    (saved ? builder : drafts).removeAttribute('aria-current');
    (saved ? drafts : builder).setAttribute('aria-current','true');
    if (saved) saves.load();
    else if (!frame.getAttribute('src')) frame.src = 'committee-builder.html';
  }
  builder.hidden = drafts.hidden = false;
  builder.onclick = () => { location.hash = 'committee'; };
  drafts.onclick = () => { location.hash = 'saved-schedules'; };
  window.addEventListener('hashchange', show); show();
  return () => {
    stopped = true; saves.stop(); frame.onload = null; frame.removeAttribute('src');
    window.removeEventListener('hashchange', show); builder.onclick = drafts.onclick = null;
    builder.hidden = drafts.hidden = get('staff-committee-panel').hidden = get('staff-saved-schedules-panel').hidden = true;
    layout.classList.remove('is-scheduler');
  };
}

// Site admins grant or revoke the separate scheduling assignment for one verified email at a time.
function startSchedulerAccess(client) {
  const panel = document.getElementById('scheduler-access'), form = panel.querySelector('form');
  const list = panel.querySelector('ul'), status = panel.querySelector('[role=status]');
  let generation = 0;
  function reset() { generation++; panel.hidden = true; list.replaceChildren(); form.reset(); status.textContent = ''; }
  async function load() {
    const check = ++generation;
    const {data,error} = await client.from('conference_schedulers').select('email,id').order('email');
    if (check !== generation) return;
    panel.hidden = false;
    if (error) { status.textContent = 'Conference scheduling access could not load.'; return; }
    list.replaceChildren(...data.map(row => {
      const li = document.createElement('li'), button = document.createElement('button');
      button.className = 'button secondary'; button.textContent = 'Remove'; button.type = 'button';
      button.onclick = async () => {
        if (!confirm('Remove conference scheduling access for ' + row.email + '?')) return;
        const result = await client.from('conference_schedulers').delete().eq('id',row.id).select('id').single();
        if (check !== generation) return;
        status.textContent = result.error ? 'Could not remove access. Refresh and try again.' : 'Scheduling access removed.';
        await load();
      };
      li.append(row.email + ' ',button); return li;
    }));
  }
  form.onsubmit = async event => {
    event.preventDefault(); const check = generation;
    const email = form.querySelector('input').value.trim().toLowerCase();
    const {error} = await client.from('conference_schedulers').insert({email});
    if (check !== generation) return;
    status.textContent = error ? 'Could not add this email. Check the current list.' : 'Scheduling access granted.';
    if (!error) form.reset(); await load();
  };
  return {load,reset};
}
