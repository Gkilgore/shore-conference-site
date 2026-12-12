// Runs the Schedule Builder, retaining local work and using authenticated shared storage when connected.
(() => {
  const model = committeeBuilder;
  const byId = id => document.getElementById(id);
  const form = byId('committee-game-form');
  const committeeGames = byId('committee-games');
  const addButton = byId('committee-add');
  const cancelEdit = byId('committee-cancel-edit');
  const releaseButton = byId('committee-release');
  const status = byId('committee-status');
  let storageKey = builderStorageKey();
  let store, remote = null, busy = false;
  let browserSnapshot = null;
  const sent = () => remote?.state === 'sent';
  const setupForm = byId('committee-setup-form');
  fillTeamSports(setupForm.elements.sport);
  const confirmation = byId('committee-confirm');
  let pendingChange;
  let setupDirty = false;
  const dates = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  let editId;
  let guideStep = 'setup';
  let reviewCount = 0;

  function loadSchedule() {
    // A staff frame waits for its signed-in account before reading any browser draft.
    if (window.frameElement?.id === 'staff-committee-frame') return model.create();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (saved) {
        const schedule = model.restore(saved);
        byId('committee-storage').textContent = 'Saved work reopened from this browser. Save a backup file to continue on another computer.';
        return schedule;
      }
    } catch {
      byId('committee-storage').textContent = 'Saved work could not be opened. Start a new schedule or open a backup; the saved file has not been changed.';
    }
    // Older browser previews remain in their original storage key; never treat them as sent work.
    const legacy = localStorage.getItem('shore-schedule-building-v2');
    if (legacy) {
      try {
        const previous = JSON.parse(legacy);
        if (previous.setup?.division !== 'Fictional test division') {
          byId('committee-storage').textContent = 'Earlier browser work reopened as an unsent draft. The original saved copy is preserved.';
          return model.restore(previous);
        }
      } catch { /* Leave the original copy untouched for recovery. */ }
    }
    return model.create();
  }

  let schedule = loadSchedule();
  const datePicker = playingDates.mount(byId('playing-date-picker'), setupForm.elements.dates);
  function refreshDates() {
    datePicker.refresh(setupForm.elements.season.value, Number(setupForm.elements.year.value),
      sent());
  }
  setupForm.elements.season.addEventListener('change', refreshDates);
  setupForm.elements.year.addEventListener('input', refreshDates);
  const schoolOptions = Object.entries(model.schools);
  const roster = byId('committee-roster');
  for (const [id, name] of schoolOptions) {
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox'; check.name = 'roster'; check.value = id;
    label.append(check, name);
    roster.append(label);
  }

  function fillSetup() {
    for (const key of ['sport', 'gender', 'level', 'season', 'year', 'division', 'meetings']) setupForm.elements[key].value = schedule.setup[key];
    setupForm.elements.sport.value = teamSportName(schedule.setup.sport, schedule.setup.gender);
    refreshDivisions(schedule.setup.division, true);
    setupForm.elements.dates.value = schedule.setup.dates.join('\n');
    for (const check of roster.querySelectorAll('input')) check.checked = schedule.setup.roster.includes(check.value);
    setupForm.querySelectorAll('input, select, textarea, button').forEach(control => { control.disabled = sent(); });
    refreshDates();
    for (const select of [form.elements.home, form.elements.away]) {
      const previous = select.value;
      select.replaceChildren(...schedule.setup.roster.map(id => new Option(model.schools[id], id)));
      if (schedule.setup.roster.includes(previous)) select.value = previous;
    }
    if (form.elements.away.options[1]) form.elements.away.options[1].defaultSelected = true;
    setupDirty = false;
  }

  function refreshDivisions(selected = setupForm.elements.division.value, keepSaved = false) {
    const fields = setupForm.elements;
    const choices = builderDivisionChoices(shoreConferenceResources.divisionLists, {
      sport: fields.sport.value, gender: fields.gender.value, season: fields.season.value,
      year: fields.year.value, level: fields.level.value,
    });
    const options = [new Option('Choose a division', ''), ...choices.names.map(name => new Option(name, name))];
    if (keepSaved && selected && !choices.names.includes(selected)) options.push(new Option(selected + ' (saved schedule)', selected));
    fields.division.replaceChildren(...options);
    fields.division.value = choices.names.includes(selected) || keepSaved ? selected : '';
    byId('builder-division-hint').textContent = choices.note;
  }

  function readSetup() {
    const values = Object.fromEntries(new FormData(setupForm));
    values.roster = [...roster.querySelectorAll('input:checked')].map(input => input.value);
    values.dates = values.dates.split(/\r?\n/).map(date => date.trim()).filter(Boolean);
    return values;
  }

  function updateGuide() {
    const selected = [...roster.querySelectorAll('input:checked')].map(input => model.schools[input.value]);
    const dateSelection = playingDates.read(setupForm.elements.dates.value);
    const dateCount = dateSelection.dates.length;
    const meetings = Number(setupForm.elements.meetings.value);
    const rounds = selected.length > 1 ? (selected.length % 2 ? selected.length : selected.length - 1) * meetings : 0;
    const plannedGames = selected.length * (selected.length - 1) / 2 * meetings;
    byId('builder-planned-games').textContent = selected.length > 1 ? `${plannedGames} matchups · ${rounds} rounds` : 'Choose at least two schools';
    byId('builder-planned-dates').textContent = dateSelection.error ? 'Check the playing date list.' : dateCount < rounds
      ? `${dateCount} dates selected · add ${rounds - dateCount} more`
      : `${dateCount} dates selected${rounds && dateCount > rounds ? ` · ${dateCount - rounds} left open` : ''}`;
    byId('builder-planned-games').parentElement.classList.toggle('needs-attention', Boolean(dateSelection.error) || dateCount < rounds);
    const drafts = schedule.games.length;
    const released = sent();
    byId('builder-schools-all').disabled = Boolean(released) || selected.length === schoolOptions.length;
    byId('builder-schools-clear').disabled = Boolean(released) || !selected.length;
    byId('builder-school-count').textContent = `${selected.length} schools selected`;
    byId('builder-selected-schools').textContent = selected.length ? selected.slice(0, 6).join(' · ') +
      (selected.length > 6 ? ` · +${selected.length - 6} more selected` : '') : 'Choose at least two schools below.';
    byId('builder-date-count').textContent = `${dateCount} playing ${dateCount === 1 ? 'date' : 'dates'}`;
    byId('builder-game-count').textContent = `${schedule.games.length} ${schedule.games.length === 1 ? 'matchup' : 'matchups'}`;
    byId('builder-review-count').textContent = released ? 'Sent to ADs' : drafts ? `${drafts} matchups to check` : 'Review before sending';
    let step = 'build', label = 'Ready to build';
    let next = 'Next: generate the matchups from your schools and dates, then review the division grid.';
    if (setupDirty) {
      step = guideStep; label = 'Unsaved setup changes';
      next = 'Your selections have changed. Save setup to keep them, or Generate matchups to build from the new choices.';
    } else if (editId !== undefined) {
      step = 'review'; label = 'Editing a matchup';
      next = 'Save or cancel the individual matchup edit before sending assignments.';
    } else if (released) {
      step = 'review'; label = 'Sent to ADs';
      next = 'Assignments are with the schools. ADs finish and approve their own games before posting.';
    } else if (drafts) {
      step = 'review'; label = reviewCount ? `${reviewCount} ${reviewCount === 1 ? 'item' : 'items'} to check` : 'Ready for handoff';
      next = reviewCount ? 'Next: check the highlighted schedule review, then confirm the grid and home/away totals before sending.'
        : 'Next: confirm the division grid and home/away totals, then send private assignments to the ADs.';
    }
    byId('builder-state').textContent = label;
    byId('builder-state').classList.toggle('needs-attention', setupDirty || editId !== undefined || Boolean(drafts && reviewCount));
    byId('builder-next').textContent = next;
    byId('builder-start-another').hidden = !released;
    for (const link of document.querySelectorAll('[data-builder-link]')) {
      if (link.dataset.builderLink === step) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    }
  }

  function confirmChange(title, message, label, action) {
    pendingChange = action;
    byId('committee-confirm-title').textContent = title;
    byId('committee-confirm-message').textContent = message;
    byId('committee-confirm-apply').textContent = label;
    confirmation.showModal();
    // The staff iframe can be taller than the browser. Center the prompt within its visible portion.
    const host = window.frameElement;
    if (host?.id === 'staff-committee-frame') {
      const bounds = host.getBoundingClientRect();
      const visibleTop = Math.max(0, -bounds.top);
      const visibleBottom = Math.min(innerHeight, window.parent.innerHeight - bounds.top);
      const top = visibleTop + Math.max(16, (visibleBottom - visibleTop - confirmation.getBoundingClientRect().height) / 2);
      confirmation.style.top = top + 'px'; confirmation.style.bottom = 'auto'; confirmation.style.margin = '0 auto';
    }
    byId('committee-confirm-cancel').focus();
  }

  byId('committee-confirm-cancel').onclick = () => confirmation.close();
  byId('committee-confirm-apply').onclick = () => {
    const action = pendingChange;
    confirmation.close();
    action?.();
  };
  confirmation.addEventListener('close', () => { pendingChange = undefined; });

  function persistBrowserSave() {
    try {
      if (sent()) {
        removeBuilderBrowserSave(store?.identity, remote.id, browserSnapshot);
        byId('committee-storage').textContent = 'Finished work removed from unfinished saves. The sent delivery record is retained.';
      } else {
        browserSnapshot = JSON.parse(JSON.stringify({ ...schedule, shared: remote ? { id:remote.id, revision:remote.revision } : null }));
        localStorage.setItem(storageKey, JSON.stringify(browserSnapshot));
        byId('committee-storage').textContent = 'Saved on this browser' + (store?.identity ? ' for your account' : '') + '. Save a backup to continue on another computer.';
      }
    } catch {
      byId('committee-storage').textContent = 'Browser storage is unavailable. Save a backup file before leaving.';
    }
  }
  function save(message) {
    persistBrowserSave(); render();
    status.textContent = message;
  }

  function setupChanged(event) {
    if (['sport', 'gender'].includes(event.target.name)) {
      const fields = setupForm.elements;
      const next = builderTeamDefaults(shoreConferenceResources.divisionLists,
        { sport: fields.sport.value, gender: fields.gender.value, season: fields.season.value });
      if (event.target.name === 'sport') fields.gender.value = next.gender;
      if (fields.gender.value === next.gender && fields.season.value !== next.season) { fields.season.value = next.season; refreshDates(); }
    }
    if (['sport', 'gender', 'level', 'season', 'year'].includes(event.target.name)) refreshDivisions();
    setupDirty = true;
    guideStep = event.target.closest('[data-builder-step]')?.dataset.builderStep || 'setup';
    updateGuide();
  }
  setupForm.addEventListener('input', setupChanged);
  setupForm.addEventListener('change', setupChanged);
  for (const [id, checked] of [['builder-schools-all', true], ['builder-schools-clear', false]]) {
    byId(id).onclick = event => {
      if (sent()) return;
      for (const check of roster.querySelectorAll('input')) check.checked = checked;
      setupChanged(event);
    };
  }
  setupForm.addEventListener('submit', event => {
    event.preventDefault();
    try {
      if (editId !== undefined) throw new Error('Save or cancel the game edit first.');
      model.configure(schedule, readSetup());
      fillSetup();
      save('Schedule setup saved. Review the games against the new choices.');
    } catch (error) { status.textContent = error.message; }
  });
  byId('committee-generate').onclick = () => {
    if (!setupForm.reportValidity()) return;
    try {
      if (editId !== undefined) throw new Error('Save or cancel the game edit first.');
      if (sent()) throw new Error('This schedule has already been sent. Start another schedule for a new handoff.');
      const candidate = model.create();
      model.configure(candidate, readSetup());
      model.generate(candidate);
      confirmChange('Generate matchups', `Replace ${schedule.games.length} draft games with ${candidate.games.length} games for ${candidate.setup.roster.length} schools? Each opponent pairing uses your games-per-opponent choice. Review dates and home/away before sending.`, 'Use generated matchups', () => {
        schedule = candidate;
        endDraftEdit(); fillSetup(); save('Matchups generated. Review the grid and checks below.');
        byId('committee-title').focus();
      });
    } catch (error) { status.textContent = error.message; }
  };

  byId('committee-backup').onclick = () => {
    if (setupDirty || editId !== undefined) { status.textContent = 'Save or cancel your edits before saving a backup.'; return; }
    const blob = new Blob([JSON.stringify(schedule, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const tab = window.open('', '_blank');
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
      status.textContent = 'Backup opened in a new tab. Save that page as a JSON file, then open it in Schedule Builder on your other computer.';
    } else {
      const link = document.createElement('a');
      link.href = url; link.download = `schedule-builder-${schedule.setup.year}.json`;
      document.body.append(link); link.click(); link.remove();
      status.textContent = 'The browser blocked the new tab, so the backup was downloaded. Open it in Schedule Builder on your other computer.';
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const backupFile = byId('committee-backup-file');
  byId('committee-new').onclick = () => confirmChange('Start a new schedule', 'Replace the work on this screen with an empty schedule? Save a backup first if you need to keep these games.', 'Start new schedule', () => {
    schedule = model.create(); remote = null;
    endDraftEdit(); fillSetup(); save('New schedule started. Choose the schools and playing dates.');
  });
  byId('builder-start-another').onclick = () => byId('committee-new').click();
  byId('committee-restore').onclick = () => backupFile.click();
  backupFile.onchange = async () => {
    const file = backupFile.files[0];
    backupFile.value = '';
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Choose a Schedule Builder backup smaller than 2 MB.');
      const candidate = model.restore(JSON.parse(await file.text()));
      confirmChange('Open backup', `Replace the work on this screen with ${candidate.games.length} games from ${candidate.setup.division}, ${candidate.setup.year}? Save a backup of your current work first if you need it.`, 'Open this schedule', () => {
        schedule = candidate; remote = null;
        endDraftEdit(); fillSetup(); save('Backup opened as an unsent draft.');
      });
    } catch (error) { status.textContent = 'Backup not opened. ' + error.message; }
  };

  function button(label, action) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'button secondary';
    control.textContent = label;
    control.addEventListener('click', action);
    return control;
  }

  function row(title, date, information, pending, buttons) {
    const item = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = title;
    const meta = document.createElement('div');
    meta.className = 'committee-game-meta';
    const day = document.createElement('time');
    day.dateTime = date;
    day.textContent = dates.format(new Date(date));
    const detail = document.createElement('span');
    detail.classList.toggle('is-pending', pending);
    detail.classList.add('committee-game-meta');
    detail.textContent = information;
    meta.append(day, ' · ', detail);
    item.append(name, meta);
    if (buttons.length) {
      const actions = document.createElement('div');
      actions.className = 'actions';
      actions.append(...buttons);
      item.append(actions);
    }
    return item;
  }

  function endDraftEdit() {
    editId = undefined;
    form.reset();
    addButton.textContent = 'Add game';
    cancelEdit.hidden = true;
    updateGuide();
  }

  function startDraftEdit(game) {
    editId = game.id;
    for (const key of ['date', 'home', 'away']) form.elements[key].value = game[key];
    addButton.textContent = 'Save game change';
    cancelEdit.hidden = false;
    byId('builder-manual').open = true;
    updateGuide();
    form.elements.date.focus();
  }

  function render() {
    const report = model.review(schedule);
    if (report.issues.length && !reviewCount) byId('builder-review').open = true;
    reviewCount = report.issues.length;
    byId('builder-review').classList.toggle('needs-attention', Boolean(reviewCount));
    if (!reviewCount) byId('builder-review').open = false;
    updateGuide();
    const { setup } = schedule;
    const gridDateCount = new Set([...setup.dates, ...schedule.games.map(game => game.date)]).size;
    byId('builder-review-layout').classList.toggle('has-wide-grid', gridDateCount > 4);
    byId('committee-summary').textContent = `${setup.year} ${setup.gender} ${setup.level} ${setup.sport} · ${setup.division} · ${setup.roster.length} schools · ${schedule.games.length} games`;
    byId('committee-review-title').textContent = `Schedule review · ${report.issues.length} ${report.issues.length === 1 ? 'item' : 'items'} to check`;
    byId('committee-review').replaceChildren(...(report.issues.length ? report.issues : ['All selected opponent pairings are filled. No same-day overlaps or home/away imbalances found.']).map(text => {
      const item = document.createElement('li'); item.textContent = text; return item;
    }));
    renderGrid(report);
    releaseButton.disabled = busy || !store || sent() || setupDirty || editId !== undefined || !schedule.games.length || Boolean(reviewCount);
    releaseButton.textContent = sent() ? 'Sent to ADs' : 'Send to ADs';
    byId('builder-send-help').textContent = !store ? 'Shared delivery is not connected. Work can be saved here and backed up; nothing has been sent.'
      : sent() ? 'School assignments were created. School calendars have not been posted.'
      : reviewCount ? 'Resolve the schedule checks before sending. Checks cover this division only; school conflicts are checked when ADs finish their assignments.'
      : 'Sending creates one private assignment per school per game. It does not post school calendars.';
    const tally = byId('builder-totals');
    const tallyHead = document.createElement('thead'), tallyRow = document.createElement('tr');
    for (const label of ['School', 'Games', 'Required', 'Home', 'Away']) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = label; tallyRow.append(th); }
    tallyHead.append(tallyRow);
    const tallyBody = document.createElement('tbody');
    for (const total of report.totals) {
      const tr = document.createElement('tr');
      for (const [i, value] of [model.schools[total.school], total.home + total.away, (setup.roster.length - 1) * setup.meetings, total.home, total.away].entries()) {
        const cell = document.createElement(i ? 'td' : 'th'); if (!i) cell.scope = 'row'; cell.textContent = value; tr.append(cell);
      }
      tallyBody.append(tr);
    }
    tally.replaceChildren(tallyHead, tallyBody); tally.parentElement.hidden = !report.totals.length;
    committeeGames.replaceChildren(...[...schedule.games].sort((a, b) => a.date.localeCompare(b.date)).map(game => {
      const info = sent() ? 'Sent to ADs' : 'Working matchup';
      const actions = sent() ? [] : [
        button('Edit', () => startDraftEdit(game)),
        button('Remove', () => {
          model.remove(schedule, game.id);
          if (editId === game.id) endDraftEdit();
          save('Draft game removed.');
          addButton.focus();
        }),
      ];
      return row(`${model.schools[game.away]} at ${model.schools[game.home]}`, game.date, info, false, actions);
    }));
    committeeGames.hidden = !schedule.games.length;

  }

  function siteBadge(home, count) {
    const badge = document.createElement('span');
    badge.className = `builder-site-badge ${home ? 'is-home' : 'is-away'}`;
    const description = count === undefined ? (home ? 'Home' : 'Away') : `${count} ${home ? 'home' : 'away'} ${count === 1 ? 'game' : 'games'}`;
    badge.setAttribute('role', 'img');
    badge.setAttribute('aria-label', description);
    badge.setAttribute('title', description);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 20 20');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('focusable', 'false');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', home ? 'M2 9 10 2 18 9M4 8v10h4v-6h4v6h4V8' : 'M4 2h12v13H4ZM4 8h12M10 2v6M6 11h1M13 11h1M5 15v3h2v-3M13 15v3h2v-3');
    icon.append(path);
    badge.append(icon);
    if (count !== undefined) {
      const total = document.createElement('span');
      total.textContent = String(count);
      badge.append(total);
    }
    return badge;
  }

  function renderGrid(report) {
    const table = byId('committee-grid');
    const caption = document.createElement('caption');
    const legend = document.createElement('div');
    legend.className = 'builder-grid-legend';
    const title = document.createElement('strong'); title.textContent = 'Division grid';
    const note = document.createElement('span'); note.textContent = 'Open = no game assigned, not a bye.';
    legend.append(title, note);
    caption.append(legend);
    const datesInGrid = [...new Set([...schedule.setup.dates, ...schedule.games.map(game => game.date)])].sort();
    const head = document.createElement('thead');
    const header = document.createElement('tr');
    for (const label of ['School', ...datesInGrid.map(date => dates.format(new Date(date))), 'Home / Away']) {
      const cell = document.createElement('th'); cell.scope = 'col'; cell.textContent = label; header.append(cell);
    }
    head.append(header);
    const body = document.createElement('tbody');
    for (const total of report.totals) {
      const row = document.createElement('tr');
      const name = document.createElement('th'); name.scope = 'row'; name.textContent = model.schools[total.school]; row.append(name);
      for (const date of datesInGrid) {
        const cell = document.createElement('td');
        const games = schedule.games.filter(game => game.date === date && [game.home, game.away].includes(total.school));
        for (const game of games) {
          const home = game.home === total.school;
          const entry = document.createElement('div'); entry.className = 'builder-grid-game';
          const opponent = document.createElement('span'); opponent.className = 'builder-grid-opponent';
          opponent.textContent = model.schools[home ? game.away : game.home];
          entry.append(siteBadge(home), opponent);
          cell.append(entry);
        }
        if (!games.length) { cell.textContent = 'Open'; cell.classList.add('is-open'); }
        cell.classList.toggle('committee-notice', games.length > 1);
        row.append(cell);
      }
      const tally = document.createElement('td');
      const totals = document.createElement('div'); totals.className = 'builder-site-totals';
      totals.append(siteBadge(true, total.home), siteBadge(false, total.away));
      tally.append(totals); row.append(tally);
      body.append(row);
    }
    table.replaceChildren(caption, head, body);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const entry = Object.fromEntries(new FormData(form));
    try {
      if (sent()) throw new Error('This schedule has already been sent.');
      if (setupDirty) throw new Error('Save setup before changing games.');
      if (editId === undefined) model.add(schedule, entry);
      else model.update(schedule, editId, entry);
      const message = editId === undefined ? 'Draft game added.' : 'Draft game updated.';
      endDraftEdit();
      save(message);
    } catch (error) {
      status.textContent = error.message;
    }
  });

  cancelEdit.addEventListener('click', endDraftEdit);
  async function sharedSave() {
    if (!store || sent() || setupDirty || editId !== undefined) throw new Error('Save or cancel your edits before saving shared work.');
    const result = await store.save(remote, schedule);
    remote = result; persistBrowserSave(); await refreshSaved(); return result;
  }
  async function refreshSaved() {
    const records = await store.list();
    byId('builder-saved').replaceChildren(new Option('Choose an unfinished schedule', ''), ...records.filter(record => record.state === 'draft').map(record =>
      new Option(`${record.document.setup.year} ${record.document.setup.gender} ${record.document.setup.sport} \u00b7 ${record.document.setup.division || 'Unnamed division'} \u00b7 ${record.state}`, record.id)));
    if (remote) byId('builder-saved').value = remote.id;
  }
  async function runShared(action) {
    if (busy) return;
    busy = true; byId('committee-preview').inert = true; render();
    byId('builder-open').disabled = byId('builder-save-shared').disabled = true;
    try { await action(); }
    catch (error) { status.textContent = error.message || 'The shared action failed. Your browser copy is still here.'; }
    finally { busy = false; byId('committee-preview').inert = false; byId('builder-open').disabled = false; byId('builder-save-shared').disabled = sent(); render(); }
  }
  byId('builder-save-shared').onclick = () => runShared(async () => { await sharedSave(); save('Saved to the shared workspace.'); });
  window.openScheduleBuilderSave = id => {
    if (busy || !store) return;
    confirmChange('Open shared schedule', 'Replace the work on this screen with the saved shared schedule? Back up local changes you need to keep first.', 'Open schedule', () => runShared(async () => {
      const local = id === null ? readBuilderBrowserSave(store.identity) : null;
      if (id === null && (!local || local.shared?.id)) throw new Error('This browser draft changed. Refresh Saved schedules before opening it.');
      const record = id === null ? { document:local } : await store.get(id);
      const candidate = model.restore(record.document);
      schedule = candidate; remote = id === null ? null : record; endDraftEdit(); fillSetup(); save('Saved schedule opened.');
    }));
  };
  byId('builder-open').onclick = () => { const id = byId('builder-saved').value; if (id) window.openScheduleBuilderSave(id); };
  byId('builder-manage-saved').onclick = () => store?.manage?.();
  window.discardScheduleBuilderSave = id => {
    if (busy || (remote?.id ?? null) !== id) return false;
    schedule = model.create(); remote = null; endDraftEdit(); fillSetup(); save('Deleted save cleared. Start a new schedule when ready.'); return true;
  };
  releaseButton.addEventListener('click', () => {
    if (releaseButton.disabled) return;
    try { model.ready(schedule); } catch (error) { status.textContent = error.message; return; }
    confirmChange('Send assignments to ADs', `Send ${schedule.games.length} matchups to ${schedule.setup.roster.length} schools? ADs receive private assignments, finish the details and approve posting. No school calendar is posted by this action.`, 'Send to ADs', () => runShared(async () => {
      model.ready(schedule);
      await sharedSave();
      remote = await store.send(remote);
      fillSetup(); save('Assignments sent to ADs. Finished work removed from unfinished saves. School calendars have not been posted.');
      try { await refreshSaved(); } catch { status.textContent += ' Reopen Saved schedules to refresh its list.'; }
    }));
  });
  // The signed-in parent supplies only these scoped operations, never a token or a second login.
  window.connectScheduleBuilder = async connection => {
    try {
      await connection.list();
      store = connection;
      let notice = '';
      if (connection.identity) {
        storageKey = builderStorageKey(connection.identity);
        const local = readBuilderBrowserSave(connection.identity);
        browserSnapshot = local;
        schedule = local ? model.restore(local) : model.create(); remote = null;
        if (local?.shared?.id) {
          remote = { ...local.shared, state:'draft' };
          try {
            const checked = await store.get(local.shared.id);
            if (checked.state === 'sent') { remote = checked; schedule = model.restore(checked.document); persistBrowserSave(); }
            else if (checked.revision === local.shared.revision) remote = checked;
            else notice = 'The shared copy changed. Back up your browser work and reopen the latest shared save before saving.';
          } catch { notice = 'The linked shared save was deleted or is unavailable. Your browser copy is kept for backup; it will not create another shared save.'; }
        }
        endDraftEdit(); fillSetup();
      }
      byId('builder-shared').hidden = false;
      byId('builder-manage-saved').hidden = !connection.manage;
      byId('builder-connection').textContent = 'Shared workspace connected \u00b7 Sending assignments leaves school calendars private.';
      await refreshSaved(); render(); if (notice) status.textContent = notice;
    } catch {
      byId('builder-connection').textContent = 'Development mode \u00b7 Shared delivery is not connected. Work stays in this browser.';
    }
  };

  const frame = window.frameElement;
  if (frame?.id === 'staff-committee-frame') {
    document.body.classList.add('committee-embedded');
    new ResizeObserver(([entry]) => {
      frame.height = String(Math.ceil(entry.target.getBoundingClientRect().height));
    }).observe(byId('committee-preview'));
  }

  fillSetup();
  render();
  window.addEventListener('shore:divisions-updated', () => refreshDivisions(setupForm.elements.division.value, true));
  // The staff workspace calls this when returning from the conference alignment editor.
  window.refreshScheduleBuilderDivisions = () => startPublicDivisionEdits();
  startPublicDivisionEdits();
})();
