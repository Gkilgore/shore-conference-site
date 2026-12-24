// Transportation tab's bus sheet: pick games the way Reports does (team, level, home or away, dates, only games
// without a bus), then type bus departure, pickup, early dismissal and return right in the table and save them all at
// once. Each save goes through the game's normal save, so it posts and sends the transportation email as usual.
// Uses reportRange, reportGames, reportSport, reportTitle and downloadReportPdf from js/staff-reports.js.

// The bus fields a row can change, in table order.
const busSheetFields = [
  ['bus_departure', 'Bus', 'time'], ['pickup_location', 'Pickup', 'text'],
  ['early_dismissal_time', 'Dismissal', 'time'], ['return_time', 'Return', 'time'],
];

// A game's saved bus details, as the inputs show them ("14:30", "Main entrance", or '').
function busSheetSaved(game) {
  const bus = game.transportation ?? {};
  return Object.fromEntries(busSheetFields.map(([name, , type]) => {
    const value = bus[name] ?? '';
    return [name, type === 'time' ? String(value).slice(0, 5) : String(value)];
  }));
}

// Only the fields that differ from what is saved; null when nothing changed.
function busSheetChanges(game, typed) {
  const saved = busSheetSaved(game);
  const changed = busSheetFields.filter(([name]) => (typed[name] ?? '').trim() !== saved[name]);
  return changed.length ? Object.fromEntries(busSheetFields.map(([name]) => [name, (typed[name] ?? saved[name]).trim() || null])) : null;
}

function startStaffBusSheet({ games, currentSchool, schoolName = () => '', save, reload }) {
  const get = id => document.getElementById(id);
  const form = get('bus-form');
  if (!form) return { show() {}, reset() {}, stop() {}, dirty: () => false };
  const fields = form.elements;
  const sheet = get('bus-sheet');
  const count = get('bus-count');
  const status = get('bus-status');
  const saveButton = get('bus-save');
  const pdfButton = get('bus-pdf');
  const customDates = get('bus-dates');
  // What has been typed but not saved, by game id. Kept while the choices change, so nothing typed is lost.
  const edits = new Map();
  let shown = [];
  let busy = false;

  const timeText = time => {
    if (!time) return '';
    const [hour, minute] = String(time).split(':').map(Number);
    return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
  };
  const dayText = day => {
    const [year, month, date] = day.split('-').map(Number);
    return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(year, month - 1, date));
  };
  // The opponent's name, with "(Scrimmage)" after it for a scrimmage, on screen and in the PDF.
  // Every team in a multi-team event too ("Holmdel, Marlboro & Wall"), then "(Scrimmage)" for a scrimmage.
  const firstOpponent = game => String(schoolName(game.opponent_school_id) || game.opponent_name || 'Opponent').replace(/^\s*(vs\.?|at|@)\s+/i, '');
  const opponent = game => (typeof matchupOpponents === 'function' ? matchupOpponents(game, firstOpponent(game), schoolName) : firstOpponent(game)) +
    (game.game_type === 'Scrimmage' ? ' (Scrimmage)' : '');
  const teamName = game => [game.teams?.gender, game.teams?.level, reportSport(game.teams)].filter(Boolean).join(' ');
  const findGame = id => games().find(game => game.id === id);

  function fillTeams() {
    const keep = fields.team.value;
    const seasons = ['Fall', 'Winter', 'Spring'];
    const teams = new Map();
    for (const game of games()) {
      const value = JSON.stringify([game.teams?.gender, game.teams?.sport, game.teams?.season]);
      if (!teams.has(value)) teams.set(value, game.teams);
    }
    const groups = [...seasons, ''].map(season => {
      const inSeason = [...teams].filter(([, item]) => (seasons.includes(item.season) ? item.season : '') === season)
        .sort((a, b) => (a[1].gender + reportSport(a[1])).localeCompare(b[1].gender + reportSport(b[1])));
      if (!inSeason.length) return null;
      const group = document.createElement('optgroup');
      group.label = season || 'Other';
      group.append(...inSeason.map(([value, item]) => new Option(item.gender + ' ' + reportSport(item), value)));
      return group;
    }).filter(Boolean);
    fields.team.replaceChildren(new Option('All teams', ''), ...groups);
    fields.team.value = [...fields.team.options].some(option => option.value === keep) ? keep : '';
  }

  function choice() {
    const today = reportDay(new Date());
    const range = reportRange(fields.dates.value, today, fields.from.value, fields.to.value);
    return { today, team: fields.team.value ? JSON.parse(fields.team.value) : null, level: fields.level.value,
      side: fields.side.value, from: range.from, to: range.to, includeOff: false };
  }

  function syncButtons() {
    saveButton.textContent = edits.size ? 'Save changes (' + edits.size + ')' : 'Save changes';
    saveButton.disabled = busy || !edits.size;
    pdfButton.disabled = busy || !shown.length;
  }

  // The sheet: game details, then the four bus fields as inputs. A changed row is marked until it is saved.
  function update() {
    customDates.hidden = fields.dates.value !== 'custom';
    const picked = choice();
    shown = reportGames(games(), picked)
      .filter(game => !fields.only_missing.checked || !game.transportation?.bus_departure || edits.has(game.id));
    count.textContent = shown.length === 1 ? '1 game' : shown.length + ' games';
    get('bus-title').textContent = reportTitle(schoolName(currentSchool()?.slug) || currentSchool()?.name || '', picked, picked.today) +
      (fields.only_missing.checked ? ' · Without a bus' : '');
    const table = document.createElement('table');
    table.className = 'report-table bus-table';
    const headRow = table.createTHead().insertRow();
    // Game details in three columns (When, Game, Venue) so the four bus fields fit beside them.
    for (const name of ['When', 'Game', 'Venue', ...busSheetFields.map(([, label]) => label)]) {
      headRow.append(Object.assign(document.createElement('th'), { scope: 'col', textContent: name }));
    }
    const body = table.createTBody();
    for (const game of shown) {
      const row = body.insertRow();
      row.dataset.game = game.id;
      const typed = edits.get(game.id) ?? busSheetSaved(game);
      const when = row.insertCell();
      when.className = 'bus-when';
      when.append(Object.assign(document.createElement('b'), { textContent: dayText(game.game_date) }), document.createElement('br'),
        timeText(game.start_time) || 'TBD');
      const match = row.insertCell();
      match.append(teamName(game), document.createElement('br'),
        Object.assign(document.createElement('strong'), { textContent: (game.home_away === 'Home' ? 'vs. ' : 'at ') + opponent(game) }));
      row.insertCell().textContent = game.location ?? '';
      for (const [name, label, type] of busSheetFields) {
        const input = document.createElement('input');
        input.type = type;
        input.name = name;
        if (type === 'text') { input.maxLength = 200; input.placeholder = 'Pickup'; }
        input.value = typed[name] ?? '';
        input.setAttribute('aria-label', label + ' for ' + dayText(game.game_date) + ' ' + teamName(game) + ' ' + opponent(game));
        input.oninput = () => {
          const values = Object.fromEntries([...row.querySelectorAll('input')].map(item => [item.name, item.value]));
          if (busSheetChanges(game, values)) edits.set(game.id, values);
          else edits.delete(game.id);
          row.classList.toggle('is-changed', edits.has(game.id));
          status.textContent = '';
          syncButtons();
        };
        const cell = row.insertCell();
        // On a phone each game is a card, and this names the box (css/staff.css).
        cell.dataset.label = label === 'Bus' ? 'Bus leaves' : label;
        cell.append(input);
      }
      row.classList.toggle('is-changed', edits.has(game.id));
    }
    if (!shown.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = 3 + busSheetFields.length;
      cell.textContent = fields.only_missing.checked ? 'Every game in these choices has a bus.' : 'No games match these choices.';
    }
    sheet.replaceChildren(table);
    markQuick();
    syncButtons();
  }

  // Saves every changed row, one game at a time, then reloads the schedule once.
  saveButton.onclick = async () => {
    if (busy || !edits.size) return;
    busy = true;
    syncButtons();
    const pending = [...edits];
    let saved = 0, emailed = 0;
    const problems = [];
    for (const [index, [id, values]] of pending.entries()) {
      status.textContent = 'Saving ' + (index + 1) + ' of ' + pending.length + '…';
      const game = findGame(id);
      const changes = game && busSheetChanges(game, values);
      if (!changes) { edits.delete(id); continue; }
      const result = await save(game, changes);
      if (result.ok) {
        saved++;
        edits.delete(id);
        if (result.emailed) emailed++;
        if (result.problem) problems.push(dayText(game.game_date) + ' ' + teamName(game) + ': ' + result.problem);
      } else {
        problems.push(dayText(game.game_date) + ' ' + teamName(game) + ': ' + result.message);
      }
    }
    await reload();
    busy = false;
    fillTeams();
    update();
    status.textContent = [saved && (saved === 1 ? '1 game saved.' : saved + ' games saved.'),
      emailed && (emailed === 1 ? 'Transportation email sent for 1 game.' : 'Transportation emails sent for ' + emailed + ' games.'),
      problems.length && 'Not finished: ' + problems.join(' · ')].filter(Boolean).join(' ');
  };

  // The bus list as a PDF (saved details only), landscape, in a new tab.
  pdfButton.onclick = async () => {
    if (edits.size) { status.textContent = 'Save your changes first, so the PDF shows them.'; return; }
    if (!shown.length) return;
    const tab = openSchedulePdfTab();
    pdfButton.disabled = true;
    status.textContent = 'Making the PDF…';
    try {
      const slug = currentSchool()?.slug;
      const school = typeof shoreSchools !== 'undefined' ? shoreSchools[slug] : null;
      const rows = shown.map(game => {
        const bus = busSheetSaved(game);
        return [dayText(game.game_date), timeText(game.start_time) || 'TBD', teamName(game), game.home_away ?? '', opponent(game),
          game.location ?? '', timeText(bus.bus_departure), bus.pickup_location, timeText(bus.early_dismissal_time), timeText(bus.return_time)];
      });
      const result = await downloadReportPdf({ tab, title: get('bus-title').textContent, rows, landscape: true,
        head: ['Date', 'Time', 'Team', 'Home/Away', 'Opponent', 'Venue', 'Bus', 'Pickup', 'Dismissal', 'Return'],
        logo: school?.logo ?? 'assets/logos/shore-conference.svg', color: school?.color ?? '#00263e',
        ink: school && typeof readableInk === 'function' ? readableInk(school.color) : '#ffffff' });
      status.textContent = result === 'opened' ? 'The bus list opened in a new tab. Print or download it from there.' : 'Bus list downloaded.';
    } catch {
      tab?.close();
      status.textContent = 'The PDF could not be made. Check your connection and try again.';
    } finally {
      syncButtons();
    }
  };

  // Quick picks fill the choices in one click; the one on screen stays selected, as in Reports.
  const quick = {
    'away-2-weeks': { side: 'Away', dates: 'next14', missing: false },
    'away-month': { side: 'Away', dates: 'month', missing: false },
  };
  function markQuick() {
    for (const button of form.querySelectorAll('[data-bus]')) {
      const preset = quick[button.dataset.bus];
      button.setAttribute('aria-pressed', String(Boolean(preset) && !fields.team.value && !fields.level.value &&
        fields.side.value === preset.side && fields.dates.value === preset.dates && fields.only_missing.checked === preset.missing));
    }
  }
  for (const button of form.querySelectorAll('[data-bus]')) {
    button.onclick = () => {
      const preset = quick[button.dataset.bus];
      fields.team.value = '';
      fields.level.value = '';
      fields.side.value = preset.side;
      fields.dates.value = preset.dates;
      fields.only_missing.checked = preset.missing;
      update();
    };
  }
  form.onsubmit = event => event.preventDefault();
  form.oninput = () => update();

  return {
    show() { fillTeams(); update(); },
    // From Overview: the next two weeks' away games that still need a bus.
    showMissing() {
      fields.team.value = fields.level.value = '';
      fields.side.value = 'Away';
      fields.dates.value = 'next14';
      fields.only_missing.checked = true;
      update();
    },
    // Unsaved typing: the workspace asks before leaving the tab or school while this is true.
    dirty: () => edits.size > 0,
    reset() { edits.clear(); shown = []; form.reset(); sheet.replaceChildren(); count.textContent = ''; status.textContent = ''; },
    stop() {
      form.onsubmit = form.oninput = saveButton.onclick = pdfButton.onclick = null;
      for (const button of form.querySelectorAll('[data-bus]')) button.onclick = null;
    },
  };
}
