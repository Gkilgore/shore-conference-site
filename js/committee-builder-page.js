// Runs the local committee and school calendar views without a database connection.
(() => {
  const model = committeeBuilder;
  const byId = id => document.getElementById(id);
  const form = byId('committee-game-form');
  const schoolSelect = byId('calendar-school');
  const committeeGames = byId('committee-games');
  const schoolGames = byId('school-games');
  const addButton = byId('committee-add');
  const cancelEdit = byId('committee-cancel-edit');
  const releaseButton = byId('committee-release');
  const status = byId('committee-status');
  const details = byId('committee-details');
  const detailsForm = byId('committee-details-form');
  const detailsError = byId('committee-details-error');
  const storageKey = 'shore-committee-preview-v1';
  const dates = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const times = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  let selectedView = 'committee';
  let editId;
  let detailGame;

  function loadSchedule() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (Array.isArray(saved?.games) && Number.isInteger(saved.nextId)) return saved;
    } catch { /* The preview can also run without browser storage. */ }
    const schedule = model.create();
    model.add(schedule, { date: '2027-10-04', home: 'marlboro', away: 'colts-neck' });
    model.add(schedule, { date: '2027-10-06', home: 'colts-neck', away: 'shore-regional' });
    model.add(schedule, { date: '2027-10-08', home: 'shore-regional', away: 'marlboro' });
    return schedule;
  }

  const schedule = loadSchedule();
  const schoolOptions = Object.entries(model.schools);
  for (const select of [form.elements.home, form.elements.away, schoolSelect]) {
    select.replaceChildren(...schoolOptions.map(([id, name]) => new Option(name, id)));
  }
  form.elements.away.options[1].defaultSelected = true;

  function save(message) {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(schedule));
    } catch {
      message += ' This browser will clear changes on refresh.';
    }
    render();
    status.textContent = message;
  }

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
  }

  function startDraftEdit(game) {
    editId = game.id;
    for (const key of ['date', 'home', 'away']) form.elements[key].value = game[key];
    addButton.textContent = 'Save game change';
    cancelEdit.hidden = false;
    form.elements.date.focus();
  }

  function openDetails(game) {
    detailGame = { id: game.id, school: schoolSelect.value };
    byId('committee-details-game').textContent = `${game.site} · ${model.schools[game.opponent]} · ${dates.format(new Date(game.date))}`;
    detailsForm.elements.time.value = game.time;
    detailsForm.elements.location.value = game.location;
    detailsError.textContent = '';
    details.showModal();
  }

  function render() {
    const draftCount = schedule.games.filter(game => !game.released).length;
    releaseButton.disabled = !draftCount;
    const emptyLabel = schedule.games.length ? 'All games released' : 'No games to release';
    releaseButton.textContent = draftCount ? `Release ${draftCount} ${draftCount === 1 ? 'game' : 'games'} to school calendars` : emptyLabel;
    committeeGames.replaceChildren(...[...schedule.games].sort((a, b) => a.date.localeCompare(b.date)).map(game => {
      const complete = Object.keys(game.details).length;
      const info = game.released ? `Released · ${complete} of 2 schools added details` : 'Draft';
      const actions = game.released ? [] : [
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

    const games = model.calendar(schedule, schoolSelect.value);
    const publicView = selectedView === 'public';
    byId('school-empty').hidden = Boolean(games.length);
    schoolGames.hidden = !games.length;
    schoolGames.replaceChildren(...games.map(game => {
      const completed = Boolean(game.time && game.location);
      const time = completed ? times.format(new Date(`2000-01-01T${game.time}:00Z`)) : '';
      const actions = [];
      if (!publicView) {
        const edit = button(completed ? 'Edit details' : 'Add time and location', () => openDetails(game));
        edit.id = `school-game-${game.id}`;
        actions.push(edit);
      }
      const pending = publicView ? 'Time and location TBD' : 'Time and location needed';
      return row(`${game.site === 'Home' ? 'Home vs.' : 'Away at'} ${model.schools[game.opponent]}`, game.date,
        completed ? `${time} · ${game.location}` : pending, !completed, actions);
    }));
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const entry = Object.fromEntries(new FormData(form));
    try {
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
  releaseButton.addEventListener('click', () => {
    if (editId !== undefined) {
      status.textContent = 'Save or cancel the current game edit before releasing the schedule.';
      addButton.focus();
      return;
    }
    const count = model.release(schedule);
    if (count) save(`${count} ${count === 1 ? 'game added' : 'games added'} to the participating schools’ calendars.`);
  });

  schoolSelect.addEventListener('change', render);
  const views = { committee: byId('view-committee'), school: byId('view-school'), public: byId('view-public') };
  function showView(view) {
    selectedView = view;
    for (const [name, control] of Object.entries(views)) {
      const active = name === view;
      control.setAttribute('aria-pressed', String(active));
      control.classList.toggle('dark', active);
      control.classList.toggle('secondary', !active);
    }
    byId('committee-panel').hidden = view !== 'committee';
    byId('school-panel').hidden = view === 'committee';
    if (view !== 'committee') byId('school-title').textContent = views[view].textContent;
    status.textContent = '';
    render();
  }
  for (const [name, control] of Object.entries(views)) control.addEventListener('click', () => showView(name));

  detailsForm.addEventListener('submit', event => {
    event.preventDefault();
    try {
      model.setDetails(schedule, detailGame.id, detailGame.school, Object.fromEntries(new FormData(detailsForm)));
      save('Game details saved for ' + model.schools[detailGame.school] + '.');
      details.close();
    } catch (error) {
      detailsError.textContent = error.message;
    }
  });
  byId('committee-details-close').addEventListener('click', () => details.close());
  details.addEventListener('close', () => byId(`school-game-${detailGame.id}`)?.focus());

  const frame = window.frameElement;
  if (frame?.id === 'staff-committee-frame') {
    document.body.classList.add('committee-embedded');
    new ResizeObserver(([entry]) => {
      frame.height = String(Math.ceil(entry.target.getBoundingClientRect().height));
    }).observe(byId('committee-preview'));
  }

  render();
})();
