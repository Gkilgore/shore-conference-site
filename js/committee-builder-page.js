// Runs the Schedule Builder, retaining local work and using authenticated shared storage when connected.
(() => {
  const model = committeeBuilder;
  const byId = id => document.getElementById(id);
  const form = byId('committee-game-form');
  const committeeGames = byId('committee-games');
  const releaseButton = byId('committee-release');
  const status = byId('committee-status');
  let storageKey = builderStorageKey();
  let store, remote = null, busy = false;
  let browserSnapshot = null;
  let sharedRecords = [];
  const sent = () => remote?.state === 'sent';
  const setupForm = byId('committee-setup-form');
  fillTeamSports(setupForm.elements.sport);
  const confirmation = byId('committee-confirm');
  let pendingChange;
  let setupDirty = false;
  let automaticRoster = false;
  const dates = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const counted = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
  let editId, editRow; // The matchup being changed, and its fields, shown in place of its row in the list.
  let reviewCount = 0;
  let savedCopy = ''; // What Saved schedules holds of the schedule on screen, to tell whether changes are saved.
  let shown;          // The schedule the steps were last opened for.
  // One step is on screen at a time.
  const steps = [
    { key: 'setup', name: 'Set up', title: 'builder-basics-title', panes: ['builder-basics'] },
    { key: 'dates', name: 'Choose dates', title: 'builder-dates-title', panes: ['builder-dates'] },
    { key: 'build', name: 'Build matchups', title: 'builder-build-title', panes: ['builder-build', 'builder-manual', 'builder-references'] },
    { key: 'review', name: 'Review & send', title: 'committee-title', panes: ['committee-panel'] },
  ];
  let step = 'setup';

  function loadSchedule() {
    // A staff frame waits for its signed-in account before reading any browser draft.
    if (window.frameElement?.id === 'staff-committee-frame') return model.create();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (saved) {
        const schedule = model.restore(saved);
        byId('committee-storage').textContent = 'Your work was reopened from this browser.';
        return schedule;
      }
    } catch {
      byId('committee-storage').textContent = 'The work kept in this browser could not be opened. Start a new schedule or open a schedule file; what was kept has not been changed.';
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
  const references = builderReferences.mount(byId('builder-references'), () => render());
  const datePicker = playingDates.mount(byId('playing-date-picker'), setupForm.elements.dates);
  function refreshDates(restore = false) {
    datePicker.refresh(setupForm.elements.season.value, Number(setupForm.elements.year.value),
      sent(), restore === true ? schedule.setup.blackouts : undefined);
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
    automaticRoster = false;
    for (const key of ['sport', 'gender', 'level', 'season', 'year', 'division', 'meetings', 'maxStreak']) setupForm.elements[key].value = schedule.setup[key];
    setupForm.elements.sport.value = teamSportName(schedule.setup.sport, schedule.setup.gender);
    refreshDivisions(schedule.setup.division, true);
    setupForm.elements.dates.value = schedule.setup.dates.join('\n');
    for (const check of roster.querySelectorAll('input')) check.checked = schedule.setup.roster.includes(check.value);
    setupForm.querySelectorAll('input, select, textarea, button').forEach(control => { control.disabled = sent(); });
    refreshDates(true);
    form.querySelectorAll('input, select, button').forEach(control => { control.disabled = sent(); });
    for (const select of [form.elements.home, form.elements.away]) {
      const previous = select.value;
      select.replaceChildren(...schedule.setup.roster.map(id => new Option(model.schools[id], id)));
      if (schedule.setup.roster.includes(previous)) select.value = previous;
    }
    if (form.elements.away.options[1]) form.elements.away.options[1].defaultSelected = true;
    setupDirty = false;
    byId('builder-build-error').hidden = true;
    // Opening, generating or starting a schedule shows the step it is ready for.
    if (shown !== schedule) {
      shown = schedule;
      const { roster: chosen, dates: playing } = schedule.setup;
      showStep(schedule.games.length ? 'review' : chosen.length < 2 ? 'setup' : playing.length ? 'build' : 'dates');
    }
  }

  function showStep(key) {
    step = key;
    const at = steps.findIndex(item => item.key === key);
    for (const item of steps) for (const id of item.panes) byId(id).hidden = item.key !== key;
    byId('builder-back').hidden = !at;
    byId('builder-back').textContent = 'Back' + (at ? ': ' + steps[at - 1].name : '');
    byId('builder-forward').hidden = at === steps.length - 1;
    byId('builder-forward').textContent = 'Next' + (steps[at + 1] ? ': ' + steps[at + 1].name : '');
    // On Build, generating is the main button.
    byId('builder-forward').className = 'button ' + (key === 'build' && !schedule.games.length ? 'secondary' : 'primary');
  }

  // Leaving a step keeps its choices, so nothing has to be saved between steps. Choices that don't fit yet stay in the
  // form with the reason shown above the steps.
  function goToStep(key) {
    if (busy) return;
    if (editId !== undefined) { finishEditFirst(); return; }
    const fits = applySetup();
    showStep(key);
    if (fits) render(); else updateGuide();
    const { title, panes } = steps.find(item => item.key === key);
    byId(title).focus({ preventScroll: true });
    byId(fits ? panes[0] : 'builder-build-error').scrollIntoView({ block: 'start' });
  }
  function applySetup() {
    if (!setupDirty || sent()) return true;
    try {
      model.configure(schedule, readSetup());
      fillSetup(); persistBrowserSave();
      return true;
    } catch (error) { buildError(error); return false; }
  }
  // A required choice on another step can't show its message there, so that step opens first.
  function fieldsComplete() {
    if (setupForm.reportValidity()) return true;
    const pane = setupForm.querySelector(':invalid')?.closest('[data-builder-step]');
    if (pane) { showStep(pane.dataset.builderStep); updateGuide(); setupForm.reportValidity(); }
    return false;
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
    values.blackouts = datePicker.getBlackouts();
    return values;
  }

  function updateGuide() {
    const selected = [...roster.querySelectorAll('input:checked')].map(input => model.schools[input.value]);
    const dateSelection = playingDates.read(setupForm.elements.dates.value);
    const unavailable = new Set(datePicker.getBlackouts().map(day => day.date));
    const dateCount = dateSelection.dates.filter(day => !unavailable.has(day)).length;
    const meetings = Number(setupForm.elements.meetings.value);
    const rounds = selected.length > 1 ? (selected.length % 2 ? selected.length : selected.length - 1) * meetings : 0;
    const plannedGames = selected.length * (selected.length - 1) / 2 * meetings;
    byId('builder-planned-games').textContent = selected.length > 1 ? `${plannedGames} matchups · ${rounds} rounds` : 'Choose at least two schools';
    byId('builder-planned-dates').textContent = dateSelection.error ? 'Check the playing date list.' : dateCount < rounds
      ? `${dateCount} dates selected · add ${rounds - dateCount} more`
      : `${dateCount} available dates${rounds && dateCount > rounds ? ` · ${dateCount - rounds} beyond minimum` : ''}`;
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
    byId('builder-review-count').textContent = released ? 'Sent to ADs' : !drafts ? 'Review before sending' : reviewCount ? counted(reviewCount, 'item') + ' to check' : 'Ready to send';
    let next = '';
    if (released) next = 'Assignments are with the schools. ADs finish and approve their own games before posting.';
    else if (step === 'review' && setupDirty) next = 'Go back and fix the setup before changing or sending matchups.';
    else if (step === 'review' && drafts) {
      next = reviewCount ? 'Next: check the highlighted schedule review, then confirm the grid and home/away totals before sending.'
        : 'Next: confirm the division grid and home/away totals, then send private assignments to the ADs.';
    }
    const saved = savedState();
    byId('builder-state').textContent = editId !== undefined ? 'Editing a matchup' : saved;
    byId('builder-state').hidden = !byId('builder-state').textContent;
    byId('builder-state').classList.toggle('needs-attention', editId !== undefined || /ot saved/.test(saved));
    byId('builder-next').textContent = next;
    byId('builder-guidance').hidden = !next;
    byId('builder-save').disabled = busy || released;
    byId('builder-start-another').hidden = !released;
    for (const link of document.querySelectorAll('[data-builder-link]')) {
      if (link.dataset.builderLink === step) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    }
  }

  // One word for where the work stands: Saved means Saved schedules has exactly what is on screen.
  function comparable(document) {
    try { return JSON.stringify(model.restore(document)); } catch { return ''; }
  }
  function savedState() {
    if (sent()) return 'Sent to ADs';
    if (!hasWork()) return ''; // Nothing to save yet.
    if (!store) return setupDirty ? 'Changes not saved yet' : 'Kept in this browser';
    if (!remote) return 'Not saved yet';
    return !setupDirty && comparable(schedule) === savedCopy ? 'Saved' : 'Changes not saved yet';
  }

  function confirmChange(title, message, label, action) {
    pendingChange = action;
    byId('committee-confirm-title').textContent = title;
    byId('committee-confirm-message').textContent = message;
    byId('committee-confirm-apply').textContent = label;
    positionBuilderDialog(confirmation);
    confirmation.showModal();
    byId('committee-confirm-cancel').focus({ preventScroll: true });
  }

  byId('committee-confirm-cancel').onclick = () => confirmation.close();
  byId('committee-confirm-apply').onclick = () => {
    const action = pendingChange;
    confirmation.close();
    action?.();
  };
  confirmation.addEventListener('close', () => { pendingChange = undefined; });

  // Setup choices are kept in this browser as they are made, apart from the saved schedule, so a refresh before
  // the next step or Generate loses nothing. They come back as unsaved changes. from is the setup they were made on: choices
  // made on another schedule are dropped.
  const unsavedKey = () => storageKey + ':unsaved-setup';
  // A reload can list the same setup's fields in another order, so they are sorted before comparing.
  const setupMark = setup => JSON.stringify(Object.entries(setup).sort(([a], [b]) => a.localeCompare(b)));
  function keepUnsavedSetup() {
    if (sent()) return;
    try {
      localStorage.setItem(unsavedKey(), JSON.stringify({ from: setupMark(schedule.setup), setup: readSetup() }));
      byId('committee-storage').textContent = 'Your choices are kept in this browser as you make them.';
    } catch {
      byId('committee-storage').textContent = 'This browser can’t keep your work. Download a copy before leaving.';
    }
  }
  function restoreUnsavedSetup() {
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(unsavedKey()) || 'null'); } catch { /* Nothing usable to bring back. */ }
    if (!kept?.setup || sent() || kept.from !== setupMark(schedule.setup)) return;
    const { setup } = kept, fields = setupForm.elements;
    for (const key of ['sport', 'gender', 'level', 'season', 'year', 'meetings', 'maxStreak']) fields[key].value = setup[key] ?? '';
    refreshDivisions(setup.division, true);
    fields.dates.value = (setup.dates ?? []).join('\n');
    for (const check of roster.querySelectorAll('input')) check.checked = (setup.roster ?? []).includes(check.value);
    datePicker.refresh(fields.season.value, Number(fields.year.value), false, setup.blackouts ?? []);
    setupDirty = true;
    showStep('setup');
    byId('committee-storage').textContent = 'Your last choices were brought back from this browser.';
  }

  function persistBrowserSave() {
    // Saving, generating, opening or starting over settles the setup, so the kept choices are no longer needed.
    if (!setupDirty) try { localStorage.removeItem(unsavedKey()); } catch { /* Storage is reported below. */ }
    try {
      if (sent()) {
        removeBuilderBrowserSave(store?.identity, remote.id, browserSnapshot);
        byId('committee-storage').textContent = 'This schedule was sent, so it moved from unfinished to sent in Saved schedules.';
      } else {
        browserSnapshot = JSON.parse(JSON.stringify({ ...schedule, shared: remote ? { id:remote.id, revision:remote.revision } : null }));
        localStorage.setItem(storageKey, JSON.stringify(browserSnapshot));
        byId('committee-storage').textContent = 'Your work is kept in this browser as you go. ' +
          (store ? 'Save schedule puts it in Saved schedules, on any computer.' : 'Download a copy to continue on another computer.');
      }
    } catch {
      byId('committee-storage').textContent = 'This browser can’t keep your work. Download a copy before leaving.';
    }
  }
  function save(message) {
    persistBrowserSave(); render();
    status.textContent = message;
  }

  // Choosing a division checks that division's schools from the saved list and clears the rest. A schedule already
  // sent to the ADs keeps its roster, and a list with the division's name but not its schools leaves the roster alone.
  function checkDivisionSchools() {
    const fields = setupForm.elements;
    const hint = byId('builder-division-hint');
    automaticRoster = !sent() && Boolean(fields.division.value);
    if (!automaticRoster) return;
    const { slugs, missing, source } = builderDivisionSchools(shoreConferenceResources.divisionLists, {
      sport: fields.sport.value, gender: fields.gender.value, season: fields.season.value, year: fields.year.value,
    }, fields.division.value);
    const base = builderDivisionChoices(shoreConferenceResources.divisionLists, {
      sport: fields.sport.value, gender: fields.gender.value, season: fields.season.value,
      year: fields.year.value, level: fields.level.value,
    }).note;
    if (!slugs) {
      hint.textContent = base + ' The saved list doesn’t have ' + fields.division.value + '’s schools, so check them below.';
      return;
    }
    const chosen = new Set(slugs);
    for (const check of roster.querySelectorAll('input')) check.checked = chosen.has(check.value);
    hint.textContent = 'Checked the ' + slugs.length + ' ' + fields.division.value + ' schools from ' + source + '.' +
      (fields.level.value !== 'Varsity' ? ' The saved list covers varsity.' : '') +
      (missing.length ? ' Not in the school list, so check by hand: ' + missing.join(', ') + '.' : '') +
      ' Add or remove any school below.';
  }

  function setupChanged(event) {
    byId('builder-build-error').hidden = true;
    if (['sport', 'gender'].includes(event.target.name)) {
      const fields = setupForm.elements;
      const next = builderTeamDefaults(shoreConferenceResources.divisionLists,
        { sport: fields.sport.value, gender: fields.gender.value, season: fields.season.value });
      if (event.target.name === 'sport') fields.gender.value = next.gender;
      if (fields.gender.value === next.gender && fields.season.value !== next.season) { fields.season.value = next.season; refreshDates(); }
    }
    if (['sport', 'gender', 'level', 'season', 'year'].includes(event.target.name)) {
      refreshDivisions();
      checkDivisionSchools();
    }
    if (event.target.name === 'division' && event.type === 'change') checkDivisionSchools();
    if (event.target.name === 'roster') automaticRoster = false;
    setupDirty = true;
    releaseButton.disabled = true;
    keepUnsavedSetup();
    updateGuide();
  }
  setupForm.addEventListener('input', setupChanged);
  setupForm.addEventListener('change', setupChanged);
  for (const [id, checked] of [['builder-schools-all', true], ['builder-schools-clear', false]]) {
    byId(id).onclick = event => {
      if (sent()) return;
      automaticRoster = false;
      for (const check of roster.querySelectorAll('input')) check.checked = checked;
      setupChanged(event);
    };
  }
  function buildError(error) {
    const warning = byId('builder-build-error');
    warning.hidden = false;
    warning.textContent = error.message;
  }
  byId('committee-generate').onclick = () => {
    if (!fieldsComplete()) return;
    try {
      if (sent()) throw new Error('This schedule has already been sent. Start another schedule for a new handoff.');
      const candidate = model.restore(schedule);
      candidate.games = candidate.games.filter(game => game.locked || game.pinned);
      const kept = candidate.games.length, replaced = schedule.games.length - kept;
      model.configure(candidate, readSetup());
      model.generate(candidate, references.history(candidate, sharedRecords));
      byId('builder-build-error').hidden = true;
      const built = candidate.games.length - kept, schools = candidate.setup.roster.length;
      const message = kept ? `Keep ${counted(kept, 'pinned or locked matchup')} and build ${built} more for ${schools} schools?`
        : replaced ? `Replace ${counted(replaced, 'draft matchup')} with ${built} new ones for ${schools} schools?`
          : `Build ${counted(built, 'matchup')} for ${schools} schools?`;
      confirmChange('Use generated matchups?', message, 'Use generated matchups', () => {
        schedule = candidate;
        endDraftEdit(); fillSetup(); save('Matchups generated. Review the grid and checks below.');
        byId('committee-title').focus();
      });
    } catch (error) { buildError(error); }
  };

  byId('committee-backup').onclick = () => {
    if (editId !== undefined) { finishEditFirst(); return; }
    if (!applySetup()) return;
    render();
    const blob = new Blob([JSON.stringify(schedule, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const tab = window.open('', '_blank');
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
      status.textContent = 'Your copy opened in a new tab. Save that page as a JSON file, then open it in Schedule Builder on your other computer.';
    } else {
      const link = document.createElement('a');
      link.href = url; link.download = `schedule-builder-${schedule.setup.year}.json`;
      document.body.append(link); link.click(); link.remove();
      status.textContent = 'Your copy was downloaded. Open it in Schedule Builder on your other computer.';
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const backupFile = byId('committee-backup-file');
  // Start a new schedule (the button at the top, the one under Saved work, and Start another schedule after sending).
  // Signed in, the schedule on screen is first saved to Saved schedules, so it can be
  // reopened from that list; an unsaved setup change is kept by saving the setup first. A sent or empty schedule
  // needs no save. Without a sign-in (development mode) it asks before clearing, as before.
  const scheduleName = () => {
    const { year, gender, level, sport, division } = schedule.setup;
    return [year, gender, level, sport].filter(Boolean).join(' ') + ' \u00b7 ' + (division || 'no division yet');
  };
  const hasWork = () => schedule.games.length > 0 || schedule.setup.roster.length > 0 || Boolean(schedule.setup.division) || setupDirty;
  function clearForNew(message) {
    schedule = model.create(); remote = null;
    endDraftEdit(); fillSetup(); save(message);
  }
  function startNewSchedule() {
    if (busy) return;
    if (editId !== undefined) { finishEditFirst(); return; }
    if (sent() || !hasWork()) {
      clearForNew('New schedule started. Choose the team, division and playing dates.');
      return;
    }
    const name = scheduleName();
    if (!store) {
      confirmChange('Start a new schedule', 'You aren’t signed in here, so “' + name + '” is lost unless you download a copy first. Replace the work on this screen with an empty schedule?', 'Start new schedule', () =>
        clearForNew('New schedule started. Choose the team, division and playing dates.'));
      return;
    }
    confirmChange('Start a new schedule', '“' + name + '” will be saved to Saved schedules, where you can open it again from the list. Then the screen clears for a new schedule.', 'Save and start new', () => runShared(async () => {
      if (setupDirty) {
        model.configure(schedule, readSetup());
        fillSetup();
      }
      await sharedSave();
      clearForNew('“' + name + '” is saved in Saved schedules. New schedule started.');
      byId('builder-saved').value = '';
    }));
  }
  byId('builder-new-top').onclick = startNewSchedule;
  byId('committee-new').onclick = startNewSchedule;
  byId('builder-start-another').onclick = startNewSchedule;
  byId('committee-restore').onclick = () => backupFile.click();
  // Opening a schedule file (a backup, or a schedule prepared outside the builder) shows what happened right under
  // the top buttons, so a file that can't be opened never looks like nothing happened.
  const fileStatus = byId('builder-file-status');
  const showFileStatus = (text, problem = false) => {
    fileStatus.textContent = text;
    fileStatus.classList.toggle('is-problem', problem);
    fileStatus.hidden = !text;
    status.textContent = text;
  };
  byId('builder-open-file-top').onclick = () => backupFile.click();
  backupFile.onchange = async () => {
    const file = backupFile.files[0];
    backupFile.value = '';
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Choose a Schedule Builder file smaller than 2 MB.');
      let contents;
      try { contents = JSON.parse(await file.text()); } catch { throw new Error(file.name + ' isn’t a Schedule Builder file. Choose a .json file saved from the builder.'); }
      const candidate = model.restore(contents);
      const name = [candidate.setup.year, candidate.setup.gender, candidate.setup.level, candidate.setup.sport].filter(Boolean).join(' ') +
        ' \u00b7 ' + (candidate.setup.division || 'no division');
      showFileStatus('');
      confirmChange('Open schedule file', `Open “${name}” (${candidate.games.length} games) from ${file.name}? It replaces the work on this screen${store ? '; use Start a new schedule first to keep your current schedule in Saved schedules' : ''}.`, 'Open this schedule', () => {
        schedule = candidate; remote = null;
        endDraftEdit(); fillSetup(); save('Schedule file opened as an unsent draft.');
        showFileStatus(`Opened ${file.name}: ${name}, ${candidate.games.length} games.${store ? ' Save schedule to keep it in Saved schedules.' : ''}`);
        byId('committee-setup').scrollIntoView({ block: 'start' });
      });
    } catch (error) { showFileStatus('Schedule file not opened. ' + error.message, true); }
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
    editId = editRow = undefined;
    form.reset();
  }
  function finishEditFirst() {
    status.textContent = 'Save or cancel the matchup you are editing first.';
    if (editRow) { editRow.problem.textContent = status.textContent; editRow.date.focus(); }
  }

  // Edit turns the matchup's own row into its fields. The row is kept until Save or Cancel, so redrawing the list
  // never loses what was typed.
  function startDraftEdit(game) {
    const item = document.createElement('li'), fields = document.createElement('form'), actions = document.createElement('div');
    const field = (label, control) => {
      const wrap = document.createElement('label');
      wrap.append(label + ' ', control);
      return wrap;
    };
    const schoolPicker = value => {
      const select = document.createElement('select');
      select.append(...schedule.setup.roster.map(id => new Option(model.schools[id], id)));
      select.value = value;
      return select;
    };
    const date = document.createElement('input');
    date.type = 'date'; date.required = true; date.value = game.date;
    const away = schoolPicker(game.away), home = schoolPicker(game.home);
    const problem = document.createElement('p');
    problem.setAttribute('role', 'alert');
    const done = () => { endDraftEdit(); render(); byId('edit-game-' + game.id)?.focus({ preventScroll: true }); };
    const keep = button('Save change', () => {
      try {
        model.update(schedule, game.id, { date: date.value, home: home.value, away: away.value });
      } catch (error) { problem.textContent = error.message; return; }
      // Keep the matchup in view when it moved off the date being reviewed.
      if (selections.date) selections.date = date.value;
      endDraftEdit();
      save('Matchup changed. It stays put when you regenerate.');
      byId('edit-game-' + game.id)?.focus({ preventScroll: true });
    });
    keep.className = 'button primary';
    fields.className = 'filters builder-edit-game';
    fields.setAttribute('aria-label', `Edit ${model.schools[game.away]} at ${model.schools[game.home]}, ${game.date}`);
    fields.addEventListener('submit', event => { event.preventDefault(); keep.click(); });
    fields.addEventListener('keydown', event => { if (event.key === 'Escape') done(); });
    actions.className = 'actions';
    actions.append(keep, button('Cancel', done));
    fields.append(field('Date', date), field('Away', away), field('Home', home), actions, problem);
    item.className = 'is-editing';
    item.append(fields);
    editId = game.id;
    editRow = { item, date, away, home, problem };
    render();
    date.focus();
  }

  const reviewView = byId('builder-view'), reviewFilter = byId('builder-filter');
  const selections = { date: '', school: '' };
  reviewView.onchange = () => render();
  reviewFilter.onchange = () => {
    selections[reviewView.value] = reviewFilter.value;
    render();
  };

  function filteredReview() {
    const bySchool = reviewView.value === 'school';
    const allDates = [...new Set([...schedule.setup.dates, ...schedule.games.map(game => game.date)])].sort();
    const choices = bySchool ? schedule.setup.roster : allDates;
    const options = choices.map(value => new Option(bySchool ? model.schools[value] : dates.format(new Date(value)), value));
    if (!bySchool) options.unshift(new Option('All dates', ''));
    reviewFilter.replaceChildren(...options);
    const wanted = selections[bySchool ? 'school' : 'date'];
    reviewFilter.value = choices.includes(wanted) ? wanted : bySchool ? (choices[0] || '') : '';
    const school = bySchool ? reviewFilter.value : '';
    const date = bySchool ? '' : reviewFilter.value;
    const games = schedule.games.filter(game => (!school || game.home === school || game.away === school) && (!date || game.date === date))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    byId('builder-filter-label').textContent = bySchool ? 'School' : 'Date';
    byId('builder-matchups-title').textContent = school ? model.schools[school] + ' matchups' : 'Matchups by date';
    byId('builder-filter-count').textContent = `${games.length} ${games.length === 1 ? 'matchup' : 'matchups'} shown.`;
    return { school, dates: date ? [date] : allDates, games };
  }

  function gameAction(action) {
    if (sent() || busy) return;
    if (editId !== undefined) { finishEditFirst(); return; }
    if (setupDirty) { status.textContent = 'Go back and fix the setup first.'; return; }
    action();
  }

  // Older drafts and backups reopen fully locked; this frees them in one step.
  byId('builder-unlock').onclick = () => gameAction(() => {
    const locked = schedule.games.filter(game => game.locked && !game.pinned);
    for (const game of locked) model.setProtection(schedule, game.id, { locked: false });
    save(`${locked.length} ${locked.length === 1 ? 'matchup' : 'matchups'} unlocked. Pinned matchups stay.`);
    byId('committee-generate').focus();
  });

  function flipGame(game, controlId) {
    gameAction(() => {
      model.update(schedule, game.id, { date: game.date, home: game.away, away: game.home });
      save('Home and away flipped. This change is protected during regeneration.');
      byId(controlId)?.focus({ preventScroll: true });
    });
  }

  function render() {
    // What is on screen, so it is clear which schedule is open.
    const { year, gender, level, sport, division } = schedule.setup;
    // A blank schedule (no division, schools or games yet) says so, rather than naming the form's starting choices.
    const blank = !division && !schedule.setup.roster.length && !schedule.games.length;
    byId('builder-current').textContent = blank ? 'Working on: a new schedule. Choose the team and division below.'
      : 'Working on: ' + [year, gender, level, sport].filter(Boolean).join(' ') + ' \u00b7 ' + (division || 'no division chosen yet');
    const report = model.review(schedule);
    if (report.issues.length && !reviewCount) byId('builder-review').open = true;
    reviewCount = report.issues.length;
    byId('builder-review').classList.toggle('needs-attention', Boolean(reviewCount));
    if (!reviewCount && !report.preferences.length) byId('builder-review').open = false;
    updateGuide();
    const { setup } = schedule;
    const view = filteredReview();
    reviewView.disabled = reviewFilter.disabled = editId !== undefined;
    byId('builder-review-layout').classList.toggle('has-wide-grid', view.dates.length > 4);
    byId('committee-summary').textContent = `${setup.year} ${setup.gender} ${setup.level} ${setup.sport} · ${setup.division} · ${setup.roster.length} schools · ${schedule.games.length} games`;
    byId('committee-review-title').textContent = `Schedule review · ${counted(reviewCount, 'conflict')} · ${counted(report.preferences.length, 'preference note')}`;
    const checks = [...report.issues, ...report.preferences.map(note => 'Preference: ' + note)];
    if (!checks.length) checks.push(schedule.games.length ? 'No conflicts in this master schedule.' : 'No matchups to review yet.');
    byId('committee-review').replaceChildren(...checks.map(text => {
      const item = document.createElement('li'); item.textContent = text; return item;
    }));
    renderGrid(report, view);
    references.render(schedule, sharedRecords);
    byId('committee-generate').textContent = schedule.games.length ? 'Regenerate unlocked matchups' : 'Generate matchups';
    byId('builder-unlock').hidden = sent() || !schedule.games.some(game => game.locked && !game.pinned);
    releaseButton.disabled = busy || !store || sent() || setupDirty || editId !== undefined || !schedule.games.length || Boolean(reviewCount);
    releaseButton.textContent = sent() ? 'Sent to ADs' : 'Send to ADs';
    byId('builder-send-help').textContent = !store ? 'Sign in on the staff page to send. Work can be kept here and downloaded; nothing has been sent.'
      : sent() ? 'School assignments were created. School calendars have not been posted.'
      : reviewCount ? 'Resolve the schedule checks before sending. Checks cover this division only; school conflicts are checked when ADs finish their assignments.'
      : setup.gender === 'Boys and Girls' ? 'Sending gives each school a boys\' and a girls\' assignment for every game. It does not post school calendars.'
      : 'Sending creates one private assignment per school per game. It does not post school calendars.';
    const tally = byId('builder-totals');
    const tallyHead = document.createElement('thead'), tallyRow = document.createElement('tr');
    for (const label of ['School', 'Games', 'Required', 'Home', 'Away']) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = label; tallyRow.append(th); }
    tallyHead.append(tallyRow);
    const tallyBody = document.createElement('tbody');
    for (const total of report.totals.filter(total => !view.school || total.school === view.school)) {
      const tr = document.createElement('tr');
      for (const [i, value] of [model.schools[total.school], total.home + total.away, (setup.roster.length - 1) * setup.meetings, total.home, total.away].entries()) {
        const cell = document.createElement(i ? 'td' : 'th'); if (!i) cell.scope = 'row'; cell.textContent = value; tr.append(cell);
      }
      tallyBody.append(tr);
    }
    tally.replaceChildren(tallyHead, tallyBody); tally.parentElement.hidden = !report.totals.length;
    committeeGames.replaceChildren(...view.games.map(game => {
      if (game.id === editId) return editRow.item;
      const info = sent() ? 'Sent to ADs' : game.pinned ? 'Pinned' : game.locked ? 'Locked' : 'Unlocked';
      const protectedGame = game.pinned || game.locked;
      const lockButton = button(protectedGame ? 'Unlock' : 'Lock', () => gameAction(() => {
        model.setProtection(schedule, game.id, { pinned: false, locked: !protectedGame });
        save(protectedGame ? 'Matchup unlocked for regeneration.' : 'Matchup locked.');
        byId('lock-game-' + game.id)?.focus({ preventScroll: true });
      }));
      lockButton.id = 'lock-game-' + game.id;
      const editButton = button('Edit', () => gameAction(() => startDraftEdit(game)));
      editButton.id = 'edit-game-' + game.id;
      const actions = sent() ? [] : [
        editButton,
        lockButton,
        button('Remove', () => gameAction(() => confirmChange('Remove matchup?', `Remove ${model.schools[game.away]} at ${model.schools[game.home]} on ${game.date} from this draft?`, 'Remove matchup', () => {
          model.remove(schedule, game.id);
          save('Draft game removed.');
          reviewFilter.focus();
        }))),
      ];
      for (const control of actions) {
        control.setAttribute('aria-label', `${control.textContent}: ${model.schools[game.away]} at ${model.schools[game.home]}, ${game.date}`);
      }
      return row(`${model.schools[game.away]} at ${model.schools[game.home]}`, game.date, info, false, actions);
    }));
    committeeGames.hidden = !view.games.length;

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

  function renderGrid(report, view) {
    const table = byId('committee-grid');
    const caption = document.createElement('caption');
    const legend = document.createElement('div');
    legend.className = 'builder-grid-legend';
    const title = document.createElement('strong'); title.textContent = 'Division grid';
    const note = document.createElement('span'); note.textContent = 'Open = no game assigned, not a bye.';
    legend.append(title, note);
    caption.append(legend);
    const datesInGrid = view.dates;
    const appearances = new Map();
    for (const game of view.games) for (const school of [game.home, game.away]) {
      const key = school + '|' + game.date;
      if (!appearances.has(key)) appearances.set(key, []);
      appearances.get(key).push(game);
    }
    const blocked = new Set(schedule.setup.blackouts.map(day => day.date));
    const head = document.createElement('thead');
    const header = document.createElement('tr');
    for (const label of ['School', ...datesInGrid.map(date => dates.format(new Date(date))), 'Season home / away']) {
      const cell = document.createElement('th'); cell.scope = 'col'; cell.textContent = label; header.append(cell);
    }
    head.append(header);
    const body = document.createElement('tbody');
    for (const total of report.totals) {
      if (view.school && total.school !== view.school) continue;
      const row = document.createElement('tr');
      const name = document.createElement('th'); name.scope = 'row'; name.textContent = model.schools[total.school]; row.append(name);
      for (const date of datesInGrid) {
        const cell = document.createElement('td');
        const games = appearances.get(total.school + '|' + date) || [];
        for (const game of games) {
          const home = game.home === total.school;
          const entry = document.createElement('div'); entry.className = 'builder-grid-game';
          const opponent = document.createElement('span'); opponent.className = 'builder-grid-opponent';
          opponent.textContent = model.schools[home ? game.away : game.home];
          entry.append(siteBadge(home), opponent);
          if (!sent()) {
            const id = 'flip-' + game.id + '-' + total.school;
            const flip = button('Flip', () => flipGame(game, id));
            flip.id = id;
            flip.setAttribute('aria-label', `Flip home and away: ${model.schools[game.away]} at ${model.schools[game.home]}, ${date}`);
            entry.append(flip);
          }
          cell.append(entry);
        }
        if (!games.length) { cell.textContent = blocked.has(date) ? 'Unavailable' : 'Open'; cell.classList.add('is-open'); }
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

  // New entries are pins: generation keeps their date and host.
  form.addEventListener('submit', event => {
    event.preventDefault();
    const entry = Object.fromEntries(new FormData(form));
    const pinStatus = byId('builder-pin-status');
    try {
      if (sent()) throw new Error('This schedule has already been sent.');
      if (!applySetup()) throw new Error('Fix the setup problem above before pinning a matchup.');
      if (entry.date && !schedule.setup.dates.includes(entry.date)) {
        throw new Error(`Add ${entry.date} to the playing dates before pinning a game on it.`);
      }
      model.add(schedule, { ...entry, pinned: true });
      form.reset();
      const message = `Pinned: ${model.schools[entry.away]} at ${model.schools[entry.home]} on ${entry.date}.`;
      save(message);
      pinStatus.textContent = message;
    } catch (error) {
      status.textContent = pinStatus.textContent = error.message;
    }
  });

  async function sharedSave() {
    if (!store || sent() || setupDirty || editId !== undefined) throw new Error('Finish your changes before saving.');
    const result = await store.save(remote, schedule);
    remote = result; savedCopy = comparable(schedule); persistBrowserSave(); await refreshSaved(); return result;
  }
  async function refreshSaved() {
    const records = await store.list();
    // Sent masters supply prior hosts; same-year Varsity work supplies JV/Freshman references.
    sharedRecords = records;
    byId('builder-saved').replaceChildren(new Option('Choose an unfinished schedule', ''), ...records.filter(record => record.state === 'draft').map(record =>
      new Option(`${record.document.setup.year} ${record.document.setup.gender} ${record.document.setup.sport} \u00b7 ${record.document.setup.division || 'Unnamed division'} \u00b7 ${record.state}`, record.id)));
    if (remote) byId('builder-saved').value = remote.id;
  }
  async function runShared(action) {
    if (busy) return;
    busy = true; byId('committee-preview').inert = true; render();
    byId('builder-open').disabled = true;
    try { await action(); }
    catch (error) { status.textContent = error.message || 'That didn’t work. Your work is still in this browser.'; }
    finally { busy = false; byId('committee-preview').inert = false; byId('builder-open').disabled = false; render(); }
  }
  // The one way to save: into Saved schedules when signed in, otherwise in this browser.
  byId('builder-save').onclick = () => {
    if (busy || sent()) return;
    if (editId !== undefined) { finishEditFirst(); return; }
    if (!hasWork()) { status.textContent = 'There is nothing to save yet. Choose a team and division first.'; return; }
    if (!applySetup()) { status.textContent = 'Not saved. Fix the setup problem above first.'; return; }
    if (!store) { save('Kept in this browser. Sign in on the staff page to save it to Saved schedules.'); return; }
    runShared(async () => { await sharedSave(); save('Saved. Open it any time from Saved schedules.'); });
  };
  byId('builder-back').onclick = () => goToStep(steps[steps.findIndex(item => item.key === step) - 1].key);
  byId('builder-forward').onclick = () => {
    if (step === 'setup' && !sent() && !fieldsComplete()) return;
    goToStep(steps[steps.findIndex(item => item.key === step) + 1].key);
  };
  for (const link of document.querySelectorAll('[data-builder-link]')) link.onclick = () => goToStep(link.dataset.builderLink);
  window.openScheduleBuilderSave = id => {
    if (busy || !store) return;
    confirmChange('Open saved schedule', 'Replace the work on this screen with the saved schedule? Save the one on screen first if you need it.', 'Open schedule', () => runShared(async () => {
      const local = id === null ? readBuilderBrowserSave(store.identity) : null;
      if (id === null && (!local || local.shared?.id)) throw new Error('This browser draft changed. Refresh Saved schedules before opening it.');
      const record = id === null ? { document:local } : await store.get(id);
      const candidate = model.restore(record.document);
      schedule = candidate; remote = id === null ? null : record; savedCopy = remote ? comparable(record.document) : ''; endDraftEdit(); fillSetup(); save('Saved schedule opened.');
    }));
  };
  byId('builder-open').onclick = () => { const id = byId('builder-saved').value; if (id) window.openScheduleBuilderSave(id); };
  byId('builder-manage-saved').onclick = () => store?.manage?.();
  window.discardScheduleBuilderSave = id => {
    if (busy || (remote?.id ?? null) !== id) return false;
    schedule = model.create(); remote = null; endDraftEdit(); fillSetup(); save('That schedule was deleted. Start a new one when ready.'); return true;
  };
  releaseButton.addEventListener('click', () => {
    if (releaseButton.disabled) return;
    try { model.ready(schedule); } catch (error) { status.textContent = error.message; return; }
    confirmChange('Send assignments to ADs', `Send ${schedule.games.length} matchups to ${schedule.setup.roster.length} schools?${schedule.setup.gender === 'Boys and Girls' ? ' Each school gets a boys\' and a girls\' assignment for every matchup.' : ''} ADs get an email and private assignments, finish the details and approve posting. No school calendar is posted by this action.`, 'Send to ADs', () => runShared(async () => {
      model.ready(schedule);
      await sharedSave();
      remote = await store.send(remote);
      fillSetup(); save('Assignments sent to ADs. School calendars have not been posted.');
      const emailed = await store.email?.(remote.id);
      if (emailed) status.textContent += ' ' + emailed.text;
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
        references.clear();
        storageKey = builderStorageKey(connection.identity);
        const local = readBuilderBrowserSave(connection.identity);
        browserSnapshot = local;
        schedule = local ? model.restore(local) : model.create(); remote = null;
        if (local?.shared?.id) {
          remote = { ...local.shared, state:'draft' };
          try {
            const checked = await store.get(local.shared.id);
            if (checked.state === 'sent') { remote = checked; schedule = model.restore(checked.document); persistBrowserSave(); }
            else if (checked.revision === local.shared.revision) { remote = checked; savedCopy = comparable(checked.document); }
            else notice = 'Someone saved this schedule after you. Download a copy of yours, then open the latest from Saved schedules.';
          } catch { notice = 'This schedule was deleted from Saved schedules or can’t be reached. Your work is still in this browser; download a copy to keep it.'; }
        }
        endDraftEdit(); fillSetup(); restoreUnsavedSetup();
      }
      byId('builder-shared').hidden = false;
      byId('builder-manage-saved').hidden = !connection.manage;
      byId('builder-connection').textContent = 'Sending assignments leaves school calendars private.';
      await refreshSaved(); render(); if (notice) status.textContent = notice;
    } catch {
      byId('builder-connection').textContent = 'Development mode \u00b7 Not signed in. Work stays in this browser.';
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
  // The staff page restores after its account connects, from that account's own copy.
  if (frame?.id !== 'staff-committee-frame') restoreUnsavedSetup();
  render();
  window.addEventListener('shore:divisions-updated', () => {
    refreshDivisions(setupForm.elements.division.value, true);
    // Finish a new selection against the published list if it arrived after the user picked the division.
    if (automaticRoster) { checkDivisionSchools(); keepUnsavedSetup(); updateGuide(); }
  });
  // The staff workspace calls this when returning from the conference alignment editor.
  window.refreshScheduleBuilderDivisions = () => startPublicDivisionEdits();
  startPublicDivisionEdits();
})();
