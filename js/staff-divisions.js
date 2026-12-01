// Website updates, Divisions: conference admins change a sport's divisions and their schools.
// Only changed lists are saved, as the "divisions" site page ({ lists: [{ key, divisions, notes, edited_at }] }).
// Changes save as a private draft; Publish changes makes them public; Undo steps back; versions can be restored.
// Also switches the Website updates side tabs between About and Divisions.
function startStaffDivisions(client) {
  const slug = 'divisions';
  const editor = document.getElementById('website-divisions-editor');
  const aboutEditor = document.getElementById('website-about-editor');
  const aboutTab = document.getElementById('website-tab-about');
  const divisionsTab = document.getElementById('website-tab-divisions');
  const picker = document.getElementById('divisions-picker');
  const listBox = document.getElementById('divisions-list');
  const status = document.getElementById('divisions-status');
  const confirmBox = document.getElementById('divisions-confirm');
  const publishButton = document.getElementById('divisions-publish');
  const undoButton = document.getElementById('divisions-undo');
  const discardButton = document.getElementById('divisions-discard');
  const versions = document.getElementById('divisions-versions');
  const versionList = document.getElementById('divisions-version-list');
  if (!editor || typeof shoreConferenceResources === 'undefined') return { load() {}, stop() {} };

  const missingSetup = 'Division changes need a database update before they can be saved. Ask the site admin to apply it.';
  const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const copy = value => JSON.parse(JSON.stringify(value));
  const schools = typeof shoreSchools !== 'undefined' ? shoreSchools : {};
  // The official lists, untouched: what every unchanged sport shows, and what "Go back to the official list" restores.
  const official = copy(shoreConferenceResources.divisionLists);
  let edits = [];            // Changed lists only.
  let page = null;
  let ready = false;
  let hasDraft = false;
  let selected = null;       // Key of the list being edited.
  let renaming = null;       // Index of the division whose name is being changed.
  let removing = null;       // Index of the division awaiting "Yes, remove".
  let undoStack = [];
  let saveTimer = null;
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

  // ----- Side tabs: About or Divisions -----
  function showSection(name) {
    const divisions = name === 'divisions';
    aboutEditor.hidden = divisions;
    editor.hidden = !divisions;
    aboutTab.toggleAttribute('aria-current', !divisions);
    divisionsTab.toggleAttribute('aria-current', divisions);
    if (divisions && !loaded) load();
  }
  aboutTab.onclick = () => showSection('about');
  divisionsTab.onclick = () => showSection('divisions');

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
      key: edit.key, divisions: edit.divisions, notes: edit.notes, edited_at: edit.editedAt }));
    undoStack = [];
    renaming = removing = null;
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
    renaming = removing = null;
    render();
    saveSoon();
  }

  // Replace one list's divisions and notes in the saved changes.
  function setList(list, state) {
    const key = divisionListKey(list);
    edits = edits.filter(item => item.key !== key)
      .concat({ key, divisions: state.divisions, notes: state.notes, edited_at: new Date().toISOString() });
  }

  // ----- Drawing -----
  function render() {
    publishButton.disabled = !ready || !hasDraft;
    discardButton.disabled = !ready || (!hasDraft && !undoStack.length);
    undoButton.disabled = !undoStack.length;
    const list = official.find(item => divisionListKey(item) === selected);
    picker.hidden = Boolean(list);
    listBox.hidden = !list;
    if (list) drawList(list);
    else drawPicker();
    renderVersions();
  }

  // All sports by season, like the public Divisions tab; changed ones are marked.
  function drawPicker() {
    const intro = node('p', 'Choose a sport to change its divisions and schools.', 'staff-hint');
    picker.replaceChildren(intro, ...divisionGroups(official).flatMap(group => {
      const buttons = node('div', '', 'division-teams');
      buttons.append(...group.teams.map(team => {
        const changed = edits.some(item => item.key === divisionListKey(team.list));
        const pick = button(team.label, () => { selected = divisionListKey(team.list); renaming = removing = null; render();
          document.getElementById('website-divisions-title').focus(); });
        if (changed) pick.append(node('small', 'Changed', 'divisions-changed'));
        return pick;
      }));
      return [node('h3', group.label, 'eyebrow'), buttons];
    }));
  }

  function drawList(list) {
    const state = current(list);
    const teams = divisionGroups(official).flatMap(group => group.teams);
    const team = teams.find(item => item.list === list);
    const used = new Set(state.divisions.flatMap(division => division.entries));
    const head = node('div', '', 'divisions-head');
    const title = node('h3', team.label + ' · ' + divisionSeasonLabel(list));
    const back = button('Back to all sports', () => { selected = null; render(); });
    head.append(title, back);
    if (state.edited) {
      head.append(button('Go back to the official list', () => askInline(head,
        'Throw away every change to ' + team.label + ' and show the official list again?', 'Yes, go back',
        () => change(() => { edits = edits.filter(item => item.key !== divisionListKey(list)); }))));
    }
    const note = node('p', state.edited
      ? 'Changed by the conference office. The public pop-up will say so, and still link to the original list.'
      : 'This is the official list. Any change you make here is saved as the conference office’s version.', 'staff-hint');

    const cards = node('div', '', 'divisions-cards');
    state.divisions.forEach((division, index) => cards.append(divisionCard(list, state, division, index, used)));

    // A new division at the end.
    const add = node('form', '', 'divisions-add');
    const addLabel = node('label', 'New division name');
    const addInput = node('input');
    addInput.maxLength = 80;
    addInput.placeholder = 'For example: C North';
    addLabel.append(addInput);
    const addProblem = node('p', '', 'edit-problem');
    add.append(addLabel, button('Add a division', null, 'button primary'), addProblem);
    add.lastElementChild.previousElementSibling.type = 'submit';
    add.onsubmit = event => {
      event.preventDefault();
      const name = addInput.value.replace(/\s+/g, ' ').trim();
      const problem = nameProblem(state, name, -1);
      if (problem) { addProblem.textContent = problem; return; }
      change(() => setList(list, { ...state, divisions: [...state.divisions, { name, entries: [] }] }));
    };

    const parts = [head, note, cards, add];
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
    listBox.replaceChildren(...parts);
  }

  function nameProblem(state, name, index) {
    if (!name) return 'Type a name for the division.';
    const same = state.divisions.find((division, at) => at !== index && division.name.toLowerCase() === name.toLowerCase());
    if (same) return 'This sport already has a division called ' + same.name + '.';
    return '';
  }

  function divisionCard(list, state, division, index, used) {
    const card = node('section', '', 'divisions-card');
    card.setAttribute('aria-label', division.name);
    const bar = node('div', '', 'divisions-card-bar');
    const update = divisions => change(() => setList(list, { ...state, divisions }));
    const withDivision = (at, replacement) => state.divisions.map((item, position) => position === at ? replacement : item);

    if (renaming === index) {
      const form = node('form', '', 'divisions-rename');
      const label = node('label', 'Division name');
      const input = node('input');
      input.value = division.name;
      input.maxLength = 80;
      label.append(input);
      const problem = node('p', '', 'edit-problem');
      const save = button('Save name', null, 'button primary');
      save.type = 'submit';
      form.append(label, save, button('Cancel', () => { renaming = null; render(); }), problem);
      form.onsubmit = event => {
        event.preventDefault();
        const name = input.value.replace(/\s+/g, ' ').trim();
        const issue = nameProblem(state, name, index);
        if (issue) { problem.textContent = issue; return; }
        update(withDivision(index, { ...division, name }));
      };
      bar.append(form);
      setTimeout(() => input.focus(), 0);
    } else if (removing === index) {
      bar.append(node('h4', division.name), node('p', 'Remove ' + division.name +
        (division.entries.length ? ' and its ' + division.entries.length + (division.entries.length === 1 ? ' school' : ' schools') : '') +
        ' from this sport?', 'divisions-question'),
        button('Yes, remove', () => update(state.divisions.filter((_, at) => at !== index)), 'button primary is-danger'),
        button('Keep it', () => { removing = null; render(); }));
    } else {
      const up = button('Move up', () => update(swap(state.divisions, index, index - 1)));
      const down = button('Move down', () => update(swap(state.divisions, index, index + 1)));
      up.disabled = index === 0;
      down.disabled = index === state.divisions.length - 1;
      bar.append(node('h4', division.name),
        button('Rename', () => { renaming = index; removing = null; render(); }), up, down,
        button('Remove', () => { removing = index; renaming = null; render(); }));
    }
    card.append(bar);

    // The schools, each with "Move to" and Remove.
    const members = node('ul', '', 'divisions-members');
    if (!division.entries.length) members.append(node('li', 'No schools yet.', 'staff-empty'));
    division.entries.forEach((entry, position) => {
      const item = node('li');
      const name = node('span', divisionEntryName(entry, schools), divisionEntrySchools(entry, schools).length ? '' : 'printed-name');
      const move = node('select');
      move.setAttribute('aria-label', 'Move ' + divisionEntryName(entry, schools) + ' to another division');
      move.append(new Option('Move to…', ''), ...state.divisions.filter((_, at) => at !== index).map(other => new Option(other.name, other.name)));
      move.disabled = state.divisions.length < 2;
      move.onchange = () => {
        const target = state.divisions.findIndex(other => other.name === move.value);
        if (target < 0) return;
        update(state.divisions.map((other, at) => at === index ? { ...other, entries: other.entries.filter((_, p) => p !== position) }
          : at === target ? { ...other, entries: [...other.entries, entry] } : other));
      };
      item.append(name, move, button('Remove', () =>
        update(withDivision(index, { ...division, entries: division.entries.filter((_, p) => p !== position) }))));
      members.append(item);
    });
    card.append(members);

    // Add a school that isn't already in this sport.
    const add = node('div', '', 'divisions-add-school');
    const choose = node('select');
    choose.setAttribute('aria-label', 'Add a school to ' + division.name);
    const available = Object.entries(schools).filter(([slug]) => !used.has(slug) &&
      ![...used].some(entry => entry.split('/').includes(slug)))
      .sort(([, a], [, b]) => a.name.localeCompare(b.name));
    choose.append(new Option(available.length ? 'Add a school…' : 'Every school is already in this sport', ''),
      ...available.map(([slug, school]) => new Option(school.name, slug)));
    choose.disabled = !available.length;
    choose.onchange = () => {
      if (!choose.value) return;
      update(withDivision(index, { ...division, entries: [...division.entries, choose.value] }));
    };
    add.append(choose);
    card.append(add);
    return card;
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

  // A question beside the control that asked it (for a single list's reset).
  function askInline(place, question, yesText, onYes) {
    const box = node('div', '', 'website-confirm');
    const actions = node('div', '', 'actions');
    actions.append(button(yesText, onYes, 'button primary'), button('Not yet', () => box.remove()));
    box.append(node('p', question), actions);
    place.after(box);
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
    const { data, error } = await client.rpc('save_site_page_draft', { p_slug: slug, p_content: { lists: edits } });
    if (!active) return;
    if (error) return say('Your draft could not be saved. Check your connection and try again. ' + (error.message ?? ''));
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

  publishButton.onclick = () => ask('Publish your division changes to the public website now?', 'Yes, publish', async () => {
    await flushDraft();
    const { error } = await client.rpc('publish_site_page', { p_slug: slug });
    if (!active) return;
    if (error) return say('The changes could not be published. ' + (error.message ?? 'Try again.'));
    await load();
    say('Published. Visitors now see these divisions on the Information page and school pages.');
  });
  undoButton.onclick = () => {
    if (!undoStack.length) return;
    edits = undoStack.pop();
    renaming = removing = null;
    render();
    saveSoon();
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
    load,
    stop() {
      active = false;
      clearTimeout(saveTimer);
    },
  };
}
