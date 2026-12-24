// Divisions workspace: conference admins maintain the alignments used throughout the website.
// Only changed lists are saved, as the "divisions" site page ({ lists: [{ key, divisions, notes, edited_at }] }).
// Changes save as a private draft; Publish changes makes them public; Undo steps back; versions can be restored.
// Publish changes asks which seasons to publish when more than one has changed, so Fall 2027 can go live while
// Winter and Spring keep last year's lists. "Start 2027–28 divisions" copies every list of the newest school year into the next one (each copy saved as a
// change with "added", js/division-edits.js); the copies are then changed like any other list.
function startStaffDivisions(client, { onPublished = () => {} } = {}) {
  const slug = 'divisions';
  const editor = document.getElementById('divisions-editor');
  const picker = document.getElementById('divisions-picker');
  const listBox = document.getElementById('divisions-list');
  const status = document.getElementById('divisions-status');
  const confirmBox = document.getElementById('divisions-confirm');
  const publishButton = document.getElementById('divisions-publish');
  const undoButton = document.getElementById('divisions-undo');
  const discardButton = document.getElementById('divisions-discard');
  const versions = document.getElementById('divisions-versions');
  const versionList = document.getElementById('divisions-version-list');
  if (!editor || typeof shoreConferenceResources === 'undefined') return { open() {}, load() {}, stop() {} };

  const missingSetup = 'Division changes need a database update before they can be saved. Ask the site admin to apply it.';
  const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const copy = value => JSON.parse(JSON.stringify(value));
  const schools = typeof shoreSchools !== 'undefined' ? shoreSchools : {};
  // The official lists, untouched: what every unchanged sport shows, and what "Go back to the official list" restores.
  const official = originalDivisionLists(shoreConferenceResources.divisionLists);
  let edits = [];            // Changed lists only.
  let page = null;
  let ready = false;
  let hasDraft = false;
  let selected = null;       // Key of the list being edited.
  let undoStack = [];
  let saveTimer = null;
  let dirty = false;         // Changes not saved to the draft yet.
  let saveFailed = false;
  let saving = false;
  let savedAt = null;        // When the draft was last saved from this screen.
  let loaded = false;
  let active = true;

  const say = text => { status.textContent = text; };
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
    return element;
  };

  // ----- Loading and what each list holds now -----
  async function load() {
    loaded = true;
    say('Loading the division lists…');
    const { data, error } = await client.rpc('read_site_page_draft', { p_slug: slug });
    if (!active) return;
    ready = !error;
    page = error ? null : data;
    hasDraft = Boolean(page?.draft);
    edits = cleanDivisionEdits(page?.draft ?? page?.published ?? { lists: [] }).map(edit => ({
      key: edit.key, divisions: edit.divisions, notes: edit.notes, edited_at: edit.editedAt, ...(edit.added ? { added: edit.added } : {}) }));
    undoStack = [];
    dirty = saveFailed = false;
    describe();
    render();
  }

  function describe() {
    if (!ready) return say(missingSetup + ' You can try changes here, but nothing will be saved.');
    const when = value => value ? stamp.format(new Date(value)) : '';
    say(hasDraft ? 'You have changes that are not published yet (draft saved ' + when(page.draft_updated_at) + ').'
      : page?.published_at ? 'Showing the published lists (published ' + when(page.published_at) + ').'
      : 'Showing the official lists. Nothing has been changed from here yet.');
  }

  // The official lists plus the ones the office added (next year's copies), in school-year order.
  function allLists() {
    const lists = copy(official);
    for (const edit of edits) if (edit.added && !lists.some(list => divisionListKey(list) === edit.key)) lists.push(addedDivisionList(edit.added, lists));
    return lists;
  }
  const findList = key => allLists().find(item => divisionListKey(item) === key);
  const newestYear = () => Math.max(...allLists().map(divisionSchoolYear));
  const yearLabel = year => year + '–' + String(year + 1).slice(-2);
  const thisSchoolYear = () => { const today = new Date(); return today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1; };

  // A list as it stands: the office's change if there is one, otherwise the official list.
  function current(list) {
    const edit = edits.find(item => item.key === divisionListKey(list));
    if (edit) return { divisions: edit.divisions, notes: edit.notes, edited: true };
    return { divisions: Object.entries(list.divisions || {}).map(([name, entries]) => ({ name, entries: [...entries] })),
      notes: [...(list.notes || [])], edited: false };
  }

  // Every change goes through here: remember the old state for Undo, apply, redraw, and save the draft.
  function change(apply) {
    undoStack.push(copy(edits));
    if (undoStack.length > 50) undoStack.shift();
    apply();
    dirty = true;
    saveSoon();
    render();
  }

  // Replace one list's divisions and notes in the saved changes.
  function setList(list, state) {
    const key = divisionListKey(list);
    const added = edits.find(item => item.key === key)?.added;
    edits = edits.filter(item => item.key !== key)
      .concat({ key, divisions: state.divisions, notes: state.notes, edited_at: new Date().toISOString(), ...(added ? { added } : {}) });
  }

  // Copies every list of the newest school year into the next one, with its current divisions and schools.
  function startNextYear() {
    const from = newestYear(), to = from + 1;
    const sources = allLists().filter(list => divisionSchoolYear(list) === from);
    openDialog('Start the ' + yearLabel(to) + ' divisions?', body => {
      body.append(node('p', 'Every ' + yearLabel(from) + ' list (' + sources.length + ' sports) is copied into ' + yearLabel(to) +
        ', with the same divisions and schools. Then change any of them the same way you do now.'),
      node('p', 'The ' + yearLabel(from) + ' lists stay as they are. Nothing goes public until you publish.', 'staff-hint'));
      body.append(actions(button('Yes, start ' + yearLabel(to), () => {
        closeDialog();
        change(() => {
          for (const source of sources) {
            const added = { sports: [...source.sports], genders: [...source.genders], season: source.season, year: source.year + 1,
              level: source.level || 'Varsity', from: divisionListKey(source) };
            const key = divisionListKey(added);
            if (edits.some(item => item.key === key)) continue;
            edits.push({ key, divisions: copy(current(source).divisions), notes: [], edited_at: new Date().toISOString(), added });
          }
        });
        say('Started ' + yearLabel(to) + ' from the ' + yearLabel(from) + ' lists. Choose a sport to change it.');
      }, 'button primary'), button('Not now', closeDialog)));
    });
  }

  // Removes every list the office added for one school year.
  function removeYear(year) {
    openDialog('Remove the ' + yearLabel(year) + ' divisions?', body => {
      body.append(node('p', 'This removes every ' + yearLabel(year) + ' list and its changes. The ' + yearLabel(year - 1) +
        ' lists are not affected. Once you publish, the public pages stop showing ' + yearLabel(year) + '.'));
      body.append(actions(button('Yes, remove ' + yearLabel(year), () => { closeDialog(); change(() => {
        edits = edits.filter(item => !item.added || divisionSchoolYear(item.added) !== year); }); }, 'button primary is-danger'),
      button('Keep them', closeDialog)));
    });
  }

  // ----- Drawing -----
  function render() {
    publishButton.disabled = !ready || !hasDraft;
    // Yellow only while something here is not public yet.
    document.getElementById('divisions-banner').classList.toggle('has-changes', hasDraft || undoStack.length > 0);
    discardButton.disabled = !ready || (!hasDraft && !undoStack.length);
    undoButton.disabled = !undoStack.length;
    const list = findList(selected);
    picker.hidden = Boolean(list);
    listBox.hidden = !list;
    if (list) drawList(list);
    else drawPicker();
    renderVersions();
  }

  // All sports by season, like the public Divisions tab; changed ones are marked.
  function drawPicker() {
    const intro = node('p', 'Choose a sport to change its divisions and schools.', 'staff-hint');
    const lists = allLists();
    const newest = newestYear(), current = thisSchoolYear();
    const published = publishedEdits(), changed = changedSeasons();
    // What the public site has: the official lists plus the added ones that are published.
    const publicLists = copy(official);
    for (const edit of published) if (edit.added && !publicLists.some(list => divisionListKey(list) === edit.key)) publicLists.push(addedDivisionList(edit.added, publicLists));
    // One panel per school year, oldest first. Next year's stands apart (tinted, labeled "Next school year"), and
    // each of its seasons says whether it is live yet, since seasons publish one at a time.
    const years = [...new Set(lists.map(divisionSchoolYear))].sort((a, b) => a - b);
    const panels = years.map(year => {
      const upcoming = year > current;
      const panel = node('section', '', 'divisions-year' + (upcoming ? ' is-next' : ''));
      panel.setAttribute('aria-label', yearLabel(year) + ' school year');
      const head = node('div', '', 'divisions-year-head');
      const title = node('h3');
      if (upcoming) title.append(node('span', 'Next school year', 'divisions-year-tag'));
      title.append(yearLabel(year) + ' school year');
      head.append(title);
      if (edits.some(item => item.added && divisionSchoolYear(item.added) === year)) {
        head.append(button('Remove ' + yearLabel(year) + ' divisions', () => removeYear(year)));
      }
      panel.append(head);
      for (const group of divisionGroups(lists.filter(list => divisionSchoolYear(list) === year))) {
        const heading = node('h4', group.label, 'eyebrow divisions-season');
        const keys = group.teams.map(team => divisionListKey(team.list));
        const live = !upcoming || published.some(item => keys.includes(item.key));
        if (upcoming) heading.append(node('small', live ? 'Live' : 'Not published yet', live ? 'divisions-state is-live' : 'divisions-state'));
        // Once a newer year of this season is published, this one is no longer on the public site.
        const replacement = group.teams.map(team => liveDivisionListFor(team.list, publicLists)).find(item => item.year > group.teams[0].list.year);
        if (replacement) heading.append(node('small', 'Replaced on the site by ' + divisionSeasonLabel(replacement), 'divisions-state is-replaced'));
        if (changed.includes(group.label) && live) heading.append(node('small', 'Unpublished changes', 'divisions-state'));
        const buttons = node('div', '', 'division-teams' + (replacement ? ' is-replaced' : ''));
        buttons.append(...group.teams.map(team => {
          const edit = edits.find(item => item.key === divisionListKey(team.list));
          const pick = button(team.label, () => { selected = divisionListKey(team.list); render();
            document.getElementById('division-editor-title').focus(); });
          if (edit && !edit.added) pick.append(node('small', 'Changed', 'divisions-changed'));
          return pick;
        }));
        panel.append(heading, buttons);
      }
      return panel;
    });
    // Next year can start once this school year's lists exist; one year ahead at a time. Until then its place is held
    // by an empty panel with the button in it.
    if (newest <= current) {
      const empty = node('section', '', 'divisions-year is-next is-empty');
      empty.setAttribute('aria-label', yearLabel(newest + 1) + ' school year');
      const title = node('h3');
      title.append(node('span', 'Next school year', 'divisions-year-tag'), yearLabel(newest + 1) + ' school year');
      empty.append(title, node('p', 'Not started. Copy the ' + yearLabel(newest) + ' lists, then change them for next year.', 'staff-hint'),
        button('Start ' + yearLabel(newest + 1) + ' divisions', startNextYear, 'button primary'));
      panels.push(empty);
    }
    picker.replaceChildren(intro, ...panels);
  }

  // ----- One sport: each division a card of school chips. Drag a school to move it; click a school or a
  // division's name for its options (also the keyboard way to move things). Add buttons sit at the bottom.
  // Autosave runs as you work; Save changes is the clear "I'm done" step and says when it last saved. It is lit while
  // something is waiting to save, and checks off once everything is in the draft.
  function saveBar() {
    const bar = node('div', '', 'divisions-save');
    const when = savedAt ? ' at ' + new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(savedAt)) : '';
    const text = !ready ? 'Can’t save: the database update is missing.'
      : saveFailed ? 'Not saved. Check your connection, then choose Save changes.'
      : saveTimer || saving ? 'Saving…'
      : dirty ? 'Not saved yet.'
      : savedAt ? '✓ All changes saved' + when + '. Private until you publish.'
      : 'No changes yet.';
    const state = node('span', text, 'divisions-save-state' + (!dirty && savedAt && !saveFailed ? ' is-saved' : saveFailed ? ' is-failed' : ''));
    state.setAttribute('role', 'status');
    const save = button('Save changes', async () => {
      clearTimeout(saveTimer);
      saveTimer = null;
      await saveDraft();
    }, 'button primary');
    save.disabled = !ready || (!dirty && !saveFailed);
    bar.append(state, save);
    return bar;
  }

  function drawList(list) {
    const state = current(list);
    const lists = allLists();
    const team = divisionGroups(lists).flatMap(group => group.teams).find(item => divisionListKey(item.list) === divisionListKey(list));
    const added = edits.find(item => item.key === divisionListKey(list))?.added;
    const source = added && lists.find(item => divisionListKey(item) === added.from);
    const head = node('div', '', 'divisions-head');
    head.append(node('h3', team.label + ' · ' + divisionSeasonLabel(list)),
      button('Back to all sports', async () => { await flushDraft(); selected = null; render(); }));
    if (source) {
      head.append(button('Start over from ' + divisionSeasonLabel(source), () => openDialog('Start over from ' + divisionSeasonLabel(source) + '?', body => {
        body.append(node('p', 'This throws away every change to the ' + divisionSeasonLabel(list) + ' ' + team.label +
          ' list and copies ' + divisionSeasonLabel(source) + ' again.'));
        body.append(actions(button('Yes, start over', () => { closeDialog(); change(() =>
          setList(list, { divisions: copy(current(source).divisions), notes: [] })); }, 'button primary is-danger'),
        button('Keep my changes', closeDialog)));
      })));
    } else if (state.edited) {
      head.append(button('Go back to the official list', () => openDialog('Go back to the official list?', body => {
        body.append(node('p', 'This throws away every change to ' + team.label + ' and shows the official list again.'));
        body.append(actions(button('Yes, go back', () => { closeDialog(); change(() => {
          edits = edits.filter(item => item.key !== divisionListKey(list)); }); }, 'button primary is-danger'),
        button('Keep my changes', closeDialog)));
      })));
    }
    const note = node('p', (added ? 'New for ' + divisionSeasonLabel(list) + (source ? ', copied from ' + divisionSeasonLabel(source) : '') + '. '
      : state.edited ? 'Changed by the conference office; the public list will say so. ' : '') +
      'Drag a school onto another division to move it, or onto a school to put it in that spot. ' +
      'Click a school or a division’s name for more options.', 'staff-hint');

    const cards = node('div', '', 'divisions-cards');
    state.divisions.forEach((division, index) => cards.append(divisionCard(list, state, division, index)));
    if (!state.divisions.length) cards.append(node('p', 'This sport has no divisions yet. Add one below.', 'staff-empty'));

    // Always in reach at the bottom of the screen.
    const bottom = node('div', '', 'divisions-bottom');
    bottom.append(button('Add a new division', () => addDivisionDialog(list, state), 'button primary'),
      button('Add a new team', () => addTeamDialog(list, state), 'button primary'), saveBar());

    const parts = [head, note, cards];
    if (state.notes.length) {
      const notes = node('section', '', 'divisions-notes');
      notes.append(node('h4', 'To confirm'), node('p', 'Notes shown on the public list. Remove one once it is settled.', 'staff-hint'));
      const items = node('ul');
      items.append(...state.notes.map((text, index) => {
        const item = node('li');
        item.append(node('span', text), button('Remove note', () => change(() =>
          setList(list, { ...state, notes: state.notes.filter((_, at) => at !== index) }))));
        return item;
      }));
      notes.append(items);
      parts.push(notes);
    }
    parts.push(bottom);
    listBox.replaceChildren(...parts);
  }

  function divisionCard(list, state, division, index) {
    const card = node('section', '', 'divisions-card');
    card.dataset.division = index;
    card.setAttribute('aria-label', division.name);
    const title = button('', () => divisionDialog(list, state, index), 'divisions-card-title');
    title.append(node('span', division.name), node('small', 'Options'));
    title.setAttribute('aria-haspopup', 'dialog');
    title.setAttribute('aria-label', division.name + ': options');
    const chips = node('ul', '', 'divisions-chips');
    if (!division.entries.length) chips.append(node('li', 'Drag schools here.', 'divisions-empty'));
    division.entries.forEach((entry, position) => {
      const item = node('li');
      const chip = button(divisionEntryName(entry, schools), null, 'divisions-chip');
      chip.dataset.division = index;
      chip.dataset.position = position;
      chip.setAttribute('aria-haspopup', 'dialog');
      dragOrClick(chip, list, state, index, position);
      item.append(chip);
      chips.append(item);
    });
    card.append(title, chips);
    return card;
  }

  // A press that moves becomes a drag (mouse, pen or finger); a press that doesn't is a click and opens the
  // school's options. Keyboard Enter or Space also opens them, which is the way to move without dragging.
  function dragOrClick(chip, list, state, from, position) {
    chip.addEventListener('click', event => { if (event.detail === 0) teamDialog(list, state, from, position); });
    chip.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      const start = { x: event.clientX, y: event.clientY };
      let ghost = null;
      let target = null;
      chip.setPointerCapture?.(event.pointerId);
      const clear = () => listBox.querySelectorAll('.is-drop-target, .is-drop-before')
        .forEach(item => item.classList.remove('is-drop-target', 'is-drop-before'));
      const move = moved => {
        if (!ghost && Math.hypot(moved.clientX - start.x, moved.clientY - start.y) < 6) return;
        if (!ghost) {
          ghost = node('div', chip.textContent, 'divisions-ghost');
          document.body.append(ghost);
          chip.classList.add('is-dragging');
        }
        ghost.style.left = moved.clientX + 'px';
        ghost.style.top = moved.clientY + 'px';
        const under = document.elementFromPoint(moved.clientX, moved.clientY);
        const card = under?.closest?.('.divisions-card');
        const before = under?.closest?.('.divisions-chip:not(.is-dragging)');
        clear();
        target = card ? { division: Number(card.dataset.division),
          before: before && before.dataset.division === card.dataset.division ? Number(before.dataset.position) : null } : null;
        card?.classList.add('is-drop-target');
        if (target?.before !== null) before?.classList.add('is-drop-before');
        // Near the top or bottom of the window, scroll so far-away divisions can be reached.
        if (moved.clientY < 90) scrollBy(0, -14);
        else if (moved.clientY > innerHeight - 90) scrollBy(0, 14);
      };
      const finish = done => {
        chip.removeEventListener('pointermove', move);
        chip.removeEventListener('pointerup', up);
        chip.removeEventListener('pointercancel', cancel);
        ghost?.remove();
        chip.classList.remove('is-dragging');
        clear();
        done();
      };
      const up = () => finish(() => {
        if (!ghost) teamDialog(list, state, from, position);
        else if (target) moveEntry(list, state, from, position, target.division, target.before);
      });
      const cancel = () => finish(() => {});
      chip.addEventListener('pointermove', move);
      chip.addEventListener('pointerup', up);
      chip.addEventListener('pointercancel', cancel);
    });
  }

  // Moves one school: to the end of another division, or in front of the school it was dropped on.
  function moveEntry(list, state, from, position, to, before) {
    const divisions = copy(state.divisions);
    const [entry] = divisions[from].entries.splice(position, 1);
    let at = before ?? divisions[to].entries.length;
    if (to === from && before !== null && before > position) at -= 1;
    if (to === from && at === position) return;
    divisions[to].entries.splice(at, 0, entry);
    change(() => setList(list, { ...state, divisions }));
    say(divisionEntryName(entry, schools) + (to === from ? ' moved within ' : ' moved to ') + divisions[to].name + '. Saving your draft…');
  }

  // ----- Pop-ups -----
  const dialog = node('dialog', '', 'game-details divisions-dialog');
  dialog.setAttribute('aria-labelledby', 'divisions-dialog-title');
  editor.append(dialog);
  dialog.addEventListener('click', event => { if (event.target === dialog) closeDialog(); });
  function openDialog(title, build) {
    const heading = node('h2', title);
    heading.id = 'divisions-dialog-title';
    const body = node('div', '', 'divisions-dialog-body');
    dialog.replaceChildren(heading, body);
    build(body);
    dialog.append(actions(button('Close', closeDialog)));
    if (!dialog.open) dialog.showModal();
    body.querySelector('input, select, button')?.focus();
  }
  function closeDialog() { if (dialog.open) dialog.close(); }
  function actions(...buttons) {
    const row = node('div', '', 'actions');
    row.append(...buttons);
    return row;
  }

  // A school: move it, or delete it from this sport.
  function teamDialog(list, state, from, position) {
    const entry = state.divisions[from].entries[position];
    const name = divisionEntryName(entry, schools);
    openDialog(name, body => {
      body.append(node('p', 'In ' + state.divisions[from].name + '.'));
      const others = state.divisions.map((division, at) => ({ division, at })).filter(item => item.at !== from);
      if (others.length) {
        body.append(node('h3', 'Move to'));
        const moves = node('div', '', 'divisions-dialog-moves');
        moves.append(...others.map(({ division, at }) => button(division.name, () => {
          closeDialog();
          moveEntry(list, state, from, position, at, null);
        })));
        body.append(moves);
      }
      body.append(node('h3', 'Remove'), actions(button('Delete team', () => openDialog('Delete ' + name + '?', confirm => {
        confirm.append(node('p', 'Remove ' + name + ' from this sport’s divisions? You can add it back later.'),
          actions(button('Yes, delete team', () => {
            closeDialog();
            change(() => setList(list, { ...state, divisions: state.divisions.map((division, at) => at === from
              ? { ...division, entries: division.entries.filter((_, p) => p !== position) } : division) }));
          }, 'button primary is-danger'), button('Keep it', () => teamDialog(list, state, from, position))));
      }), 'button secondary is-danger-outline')));
    });
  }

  // A division: rename, reorder, or delete it.
  function divisionDialog(list, state, index) {
    const division = state.divisions[index];
    openDialog(division.name, body => {
      const form = node('form', '', 'divisions-rename');
      const label = node('label', 'Division name');
      const input = node('input');
      input.value = division.name;
      input.maxLength = 80;
      label.append(input);
      const problem = node('p', '', 'edit-problem');
      const save = button('Save name', null, 'button primary');
      save.type = 'submit';
      form.append(label, save, problem);
      form.onsubmit = event => {
        event.preventDefault();
        const name = input.value.replace(/\s+/g, ' ').trim();
        const issue = nameProblem(state, name, index);
        if (issue) { problem.textContent = issue; return; }
        closeDialog();
        if (name !== division.name) change(() => setList(list, { ...state, divisions: state.divisions.map((item, at) =>
          at === index ? { ...item, name } : item) }));
      };
      const up = button('Move up', () => { closeDialog(); change(() => setList(list, { ...state, divisions: swap(state.divisions, index, index - 1) })); });
      const down = button('Move down', () => { closeDialog(); change(() => setList(list, { ...state, divisions: swap(state.divisions, index, index + 1) })); });
      up.disabled = index === 0;
      down.disabled = index === state.divisions.length - 1;
      const count = division.entries.length;
      body.append(form, node('h3', 'Order'), actions(up, down), node('h3', 'Remove'),
        actions(button('Delete division', () => openDialog('Delete ' + division.name + '?', confirm => {
          confirm.append(node('p', 'Remove ' + division.name + (count ? ' and its ' + count + (count === 1 ? ' school' : ' schools') : '') +
            ' from this sport?' + (count ? ' Those schools will no longer be in any division for this sport.' : '')),
          actions(button('Yes, delete division', () => {
            closeDialog();
            change(() => setList(list, { ...state, divisions: state.divisions.filter((_, at) => at !== index) }));
          }, 'button primary is-danger'), button('Keep it', () => divisionDialog(list, state, index))));
        }), 'button secondary is-danger-outline')));
    });
  }

  function addDivisionDialog(list, state) {
    openDialog('Add a new division', body => {
      const form = node('form', '', 'divisions-rename');
      const label = node('label', 'Division name');
      const input = node('input');
      input.maxLength = 80;
      input.placeholder = 'For example: C North';
      label.append(input);
      const problem = node('p', '', 'edit-problem');
      const add = button('Add division', null, 'button primary');
      add.type = 'submit';
      form.append(label, add, problem);
      form.onsubmit = event => {
        event.preventDefault();
        const name = input.value.replace(/\s+/g, ' ').trim();
        const issue = nameProblem(state, name, -1);
        if (issue) { problem.textContent = issue; return; }
        closeDialog();
        change(() => setList(list, { ...state, divisions: [...state.divisions, { name, entries: [] }] }));
      };
      body.append(node('p', 'It is added at the end. Drag schools into it, or use Add a new team.'), form);
    });
  }

  // A school not already in this sport, into the division the editor picks.
  function addTeamDialog(list, state) {
    const used = state.divisions.flatMap(division => division.entries.flatMap(entry => entry.split('/')));
    const available = Object.entries(schools).filter(([slug]) => !used.includes(slug))
      .sort(([, a], [, b]) => a.name.localeCompare(b.name));
    openDialog('Add a new team', body => {
      if (!state.divisions.length) { body.append(node('p', 'Add a division first, then add teams to it.')); return; }
      if (!available.length) { body.append(node('p', 'Every school in the directory is already in this sport.')); return; }
      const form = node('form', '', 'divisions-add-team');
      const schoolLabel = node('label', 'School');
      const school = node('select');
      school.append(new Option('Choose a school', ''), ...available.map(([slug, item]) => new Option(item.name, slug)));
      schoolLabel.append(school);
      const divisionLabel = node('label', 'Division');
      const division = node('select');
      division.append(...state.divisions.map((item, at) => new Option(item.name, String(at))));
      divisionLabel.append(division);
      const problem = node('p', '', 'edit-problem');
      const add = button('Add team', null, 'button primary');
      add.type = 'submit';
      form.append(schoolLabel, divisionLabel, add, problem);
      form.onsubmit = event => {
        event.preventDefault();
        if (!school.value) { problem.textContent = 'Choose a school.'; return; }
        const at = Number(division.value);
        closeDialog();
        change(() => setList(list, { ...state, divisions: state.divisions.map((item, position) => position === at
          ? { ...item, entries: [...item.entries, school.value] } : item) }));
      };
      body.append(form);
    });
  }

  function nameProblem(state, name, index) {
    if (!name) return 'Type a name for the division.';
    const same = state.divisions.find((division, at) => at !== index && division.name.toLowerCase() === name.toLowerCase());
    if (same) return 'This sport already has a division called ' + same.name + '.';
    return '';
  }

  function swap(items, from, to) {
    const next = [...items];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
  }

  // ----- Yes/No questions, draft saving, publish, discard, versions -----
  function ask(question, yesText, onYes) {
    confirmBox.replaceChildren();
    const actions = node('div', '', 'actions');
    actions.append(button(yesText, async () => { confirmBox.hidden = true; await onYes(); }, 'button primary'),
      button('Not yet', () => { confirmBox.hidden = true; }));
    confirmBox.append(node('p', question), actions);
    confirmBox.hidden = false;
    actions.firstChild.focus();
  }

  function saveSoon() {
    if (!ready) return say('Not saved. ' + missingSetup);
    say('Saving your draft…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDraft, 500);
  }

  async function saveDraft() {
    saveTimer = null;
    saving = true;
    const sent = edits;
    const { data, error } = await client.rpc('save_site_page_draft', { p_slug: slug, p_content: { lists: edits } });
    saving = false;
    if (!active) return;
    if (error) { saveFailed = true; render(); return say('Your draft could not be saved. Check your connection and try again. ' + (error.message ?? '')); }
    saveFailed = false;
    // A change made while this save was on its way is still waiting for its own.
    dirty = edits !== sent || Boolean(saveTimer);
    savedAt = data ?? new Date().toISOString();
    hasDraft = true;
    page = { ...(page ?? {}), draft: { lists: copy(edits) }, draft_updated_at: data };
    say('Draft saved ' + stamp.format(new Date(data ?? Date.now())) + '. Visitors still see the published lists.');
    render();
  }

  async function flushDraft() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    await saveDraft();
  }

  // ----- Publishing, by season -----
  // The published changes, keyed by list. A season counts as changed when any of its lists differs from them.
  const publishedEdits = () => cleanDivisionEdits(page?.published ?? { lists: [] }).map(edit => ({
    key: edit.key, divisions: edit.divisions, notes: edit.notes, edited_at: edit.editedAt, ...(edit.added ? { added: edit.added } : {}) }));
  const sameEdit = (a, b) => JSON.stringify(a ? [a.divisions, a.notes, a.added ?? null] : null) ===
    JSON.stringify(b ? [b.divisions, b.notes, b.added ?? null] : null);
  // "Fall 2027", "Winter 2027–28": the season a list key belongs to.
  function seasonOf(key) {
    const edit = [...edits, ...publishedEdits()].find(item => item.key === key && item.added);
    const list = edit ? edit.added : official.find(item => divisionListKey(item) === key);
    return list ? divisionSeasonLabel(list) : 'Other';
  }
  function changedSeasons() {
    const published = publishedEdits();
    const keys = [...new Set([...edits, ...published].map(item => item.key))];
    const changed = keys.filter(key => !sameEdit(edits.find(item => item.key === key), published.find(item => item.key === key)));
    const order = divisionGroups(allLists()).map(group => group.label);
    return [...new Set(changed.map(seasonOf))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }

  async function publish(seasons, everything) {
    await flushDraft();
    const full = copy(edits);
    // Only some seasons: publish what is live now plus those seasons' changes, then keep the rest as the draft.
    if (!everything) {
      const chosen = key => seasons.includes(seasonOf(key));
      const partial = publishedEdits().filter(item => !chosen(item.key)).concat(full.filter(item => chosen(item.key)));
      const { error } = await client.rpc('save_site_page_draft', { p_slug: slug, p_content: { lists: partial } });
      if (!active) return;
      if (error) return say('The changes could not be published. ' + (error.message ?? 'Try again.'));
    }
    const { error } = await client.rpc('publish_site_page', { p_slug: slug });
    if (!active) return;
    if (!everything) {
      // The rest of the work goes back as the draft, whether or not publishing worked.
      const kept = await client.rpc('save_site_page_draft', { p_slug: slug, p_content: { lists: full } });
      if (!active) return;
      if (kept.error) {
        edits = full;
        render();
        return say('Published, but your other changes could not be saved as a draft. Stay on this page and make any change to save them again.');
      }
    }
    if (error) { await load(); return say('The changes could not be published. ' + (error.message ?? 'Try again.')); }
    await load();
    await onPublished();
    say(everything ? 'Published. These alignments now govern the Divisions page, school division displays and Schedule Builder.'
      : 'Published ' + seasons.join(', ') + '. Your other changes are still a private draft.');
  }

  publishButton.onclick = () => {
    const seasons = changedSeasons();
    if (seasons.length < 2) return ask('Publish your division changes to the public website now?', 'Yes, publish', () => publish(seasons, true));
    // Several seasons changed: choose which go live. Seasons left unchecked stay private.
    confirmBox.replaceChildren();
    const choices = node('fieldset', '', 'divisions-publish-seasons');
    choices.append(node('legend', 'Which seasons should go live?'));
    const boxes = seasons.map(season => {
      const label = node('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = true;
      box.value = season;
      label.append(box, ' ' + season);
      choices.append(label);
      return box;
    });
    const go = button('Publish selected seasons', async () => {
      const picked = boxes.filter(box => box.checked).map(box => box.value);
      if (!picked.length) return say('Choose at least one season to publish.');
      confirmBox.hidden = true;
      await publish(picked, picked.length === seasons.length);
    }, 'button primary');
    const row = node('div', '', 'actions');
    row.append(go, button('Not yet', () => { confirmBox.hidden = true; }));
    confirmBox.append(node('p', 'Publish to the public website now? Seasons you leave unchecked stay private, and the public keeps showing what is live for them.'),
      choices, row);
    confirmBox.hidden = false;
    go.focus();
  };
  undoButton.onclick = () => {
    if (!undoStack.length) return;
    edits = undoStack.pop();
    dirty = true;
    saveSoon();
    render();
  };
  discardButton.onclick = () => ask('Throw away all unpublished division changes and go back to the published lists?', 'Yes, discard', async () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    const { error } = await client.rpc('discard_site_page_draft', { p_slug: slug });
    if (!active) return;
    if (error) return say('The changes could not be discarded. ' + (error.message ?? 'Try again.'));
    await load();
    say('Changes discarded. These are the published lists again.');
  });

  function renderVersions() {
    const list = page?.versions ?? [];
    versions.hidden = !ready || !list.length;
    versionList.replaceChildren(...list.map(version => {
      const item = node('li');
      item.append(node('span', 'Published ' + stamp.format(new Date(version.published_at)) +
        (version.published_by ? ' by ' + version.published_by : '')),
      button('Restore as my draft', () => ask('Replace your current draft with this version? It goes public only when you publish.',
        'Yes, restore', async () => {
          const { data, error } = await client.rpc('restore_site_page_version', { p_slug: slug, p_version: version.id });
          if (!active) return;
          if (error) return say('That version could not be restored. ' + (error.message ?? ''));
          undoStack.push(copy(edits));
          edits = cleanDivisionEdits(data).map(edit => ({ key: edit.key, divisions: edit.divisions, notes: edit.notes, edited_at: edit.editedAt }));
          hasDraft = true;
          render();
          say('That version is now your draft. Publish changes to make it public.');
        })));
      return item;
    }));
  }

  return {
    // Returning to this tab keeps work that is still waiting for its draft-save timer.
    open() { if (!loaded) return load(); render(); },
    load,
    stop() {
      active = false;
      clearTimeout(saveTimer);
    },
  };
}
