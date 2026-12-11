// Reports tab for ADs: pick games by team, level, home or away, dates and status, check them in a table, then open a
// printable PDF in a new tab. Reads the games the workspace already loaded; nothing is saved.
// reportRange, reportGames and reportTitle have no page access, so tests can run them.

const reportLevels = ['Varsity', 'JV', 'Freshman'];
const reportPresets = {
  next7: 'Next 7 days', next14: 'Next 2 weeks', next28: 'Next 4 weeks', month: 'This month', season: 'Rest of the season', all: 'All dates', custom: 'Choose dates',
};

// "YYYY-MM-DD" for a local date, and that many days later.
function reportDay(date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}
function reportAddDays(day, days) {
  const [year, month, date] = day.split('-').map(Number);
  return reportDay(new Date(year, month - 1, date + days));
}

// The first and last day a preset covers (both included), counted from today. Empty means no limit on that side.
function reportRange(preset, today, from = '', to = '') {
  if (preset === 'next7') return { from: today, to: reportAddDays(today, 6) };
  if (preset === 'next14') return { from: today, to: reportAddDays(today, 13) };
  if (preset === 'next28') return { from: today, to: reportAddDays(today, 27) };
  if (preset === 'month') {
    const [year, month] = today.split('-').map(Number);
    return { from: today, to: reportDay(new Date(year, month, 0)) };
  }
  if (preset === 'season') return { from: today, to: '' };
  if (preset === 'custom') return { from, to };
  return { from: '', to: '' };
}

// The games that match the choices, earliest first. choice: { team: [gender, sport, season] or null, level, side
// ('Home' | 'Away' | ''), from, to, includeOff (also Postponed and Canceled) }.
function reportGames(games, choice) {
  const [gender, sport, season] = choice.team ?? [];
  return games.filter(game =>
    (!choice.team || (game.teams?.gender === gender && game.teams?.sport === sport && game.teams?.season === season)) &&
    (!choice.level || game.teams?.level === choice.level) &&
    (!choice.side || game.home_away === choice.side) &&
    (!choice.from || game.game_date >= choice.from) &&
    (!choice.to || game.game_date <= choice.to) &&
    (choice.includeOff || game.status === 'Scheduled'))
    .sort((a, b) => (a.game_date + (a.start_time ?? '')).localeCompare(b.game_date + (b.start_time ?? '')));
}

// A team's sport without a repeated gender: "Girls Basketball", not "Girls Girls Basketball".
function reportSport(team) {
  return String(team?.sport ?? '').replace(new RegExp('^' + (team?.gender ?? '') + ' ', 'i'), '');
}

// "Dec 8" or "Dec 8, 2027" when the year differs from today's.
function reportShortDate(day, today) {
  const [year, month, date] = day.split('-').map(Number);
  const text = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month - 1] + ' ' + date;
  return String(year) === today.slice(0, 4) ? text : text + ', ' + year;
}

// The report's name, from the choices: "Shore Regional · Away games · Girls Basketball · Varsity · Dec 8–21".
function reportTitle(schoolName, choice, today) {
  const side = choice.side ? choice.side + ' games' : 'All games';
  const team = choice.team ? [choice.team[0], reportSport({ gender: choice.team[0], sport: choice.team[1] })].join(' ') : '';
  let dates = '';
  if (choice.from && choice.to) {
    const start = reportShortDate(choice.from, today), end = reportShortDate(choice.to, today);
    // "Dec 8–21" within one month, "Dec 22–Jan 4" across two.
    const sameMonth = choice.from.slice(0, 7) === choice.to.slice(0, 7) && !end.includes(',');
    dates = choice.from === choice.to ? start : start + '–' + (sameMonth ? end.split(' ')[1] : end);
  }
  else if (choice.from) dates = 'From ' + reportShortDate(choice.from, today);
  else if (choice.to) dates = 'Through ' + reportShortDate(choice.to, today);
  return [schoolName, side, team, choice.level, dates].filter(Boolean).join(' · ');
}

function startStaffReports({ games, currentSchool, schoolName = () => '', canEdit = () => true }) {
  const get = id => document.getElementById(id);
  const form = get('report-form');
  if (!form) return { show() {}, reset() {}, stop() {} };
  const fields = form.elements;
  const count = get('report-count');
  const preview = get('report-preview');
  const status = get('report-status');
  const openButton = get('report-open');
  const customDates = get('report-dates');
  let shown = [];

  const timeText = time => {
    if (!time) return 'TBD';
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
  const team = game => [game.teams?.gender, game.teams?.level, reportSport(game.teams)].filter(Boolean).join(' ');
  const transport = () => fields.transport.checked;

  // The team list: each sport for boys or girls, grouped by season, as in the Schedule filters.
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
      side: fields.side.value, from: range.from, to: range.to, includeOff: fields.include_off.checked };
  }

  // The table on the page shows exactly what the PDF will hold.
  function update() {
    customDates.hidden = fields.dates.value !== 'custom';
    const picked = choice();
    shown = reportGames(games(), picked);
    count.textContent = shown.length === 1 ? '1 game' : shown.length + ' games';
    get('report-title').textContent = reportTitle(schoolName(currentSchool()?.slug) || currentSchool()?.name || '', picked, picked.today);
    openButton.disabled = !shown.length;
    const head = ['Date', 'Time', 'Team', 'Home/Away', 'Opponent', 'Venue',
      ...(transport() ? ['Bus', 'Pickup', 'Dismissal', 'Return'] : []), ...(picked.includeOff ? ['Status'] : [])];
    const table = document.createElement('table');
    table.className = 'report-table';
    const headRow = table.createTHead().insertRow();
    for (const name of head) headRow.append(Object.assign(document.createElement('th'), { scope: 'col', textContent: name }));
    const body = table.createTBody();
    const notes = shown.map(game => reportNote(game, transport()));
    for (const [index, row] of reportRows(shown, picked.includeOff).entries()) {
      const line = body.insertRow();
      // Every other game is shaded; its note row shares the shade.
      const shade = index % 2 ? ' is-shaded' : '';
      line.className = shade.trim();
      for (const value of row) line.insertCell().textContent = value;
      // A game's notes on a full-width line under it, as in the PDF.
      if (!notes[index]) continue;
      line.className = ('has-note' + shade).trim();
      const note = body.insertRow();
      note.className = 'report-note' + shade;
      const cell = note.insertCell();
      cell.colSpan = head.length;
      cell.textContent = 'Note: ' + notes[index];
    }
    if (!shown.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = head.length;
      cell.textContent = 'No games match these choices.';
    }
    preview.replaceChildren(table);
    markQuick();
  }

  function reportRows(list, includeOff) {
    return list.map(game => {
      const bus = game.transportation ?? {};
      return [dayText(game.game_date), timeText(game.start_time), team(game), game.home_away ?? '', opponent(game), game.location ?? '',
        ...(transport() ? [bus.bus_departure ? timeText(bus.bus_departure) : '', bus.pickup_location ?? '',
          bus.early_dismissal_time ? timeText(bus.early_dismissal_time) : '', bus.return_time ? timeText(bus.return_time) : ''] : []),
        ...(includeOff ? [game.status] : [])];
    });
  }

  // Quick reports fill the choices in one click.
  const quick = {
    'away-2-weeks': { side: 'Away', dates: 'next14', transport: true },
    'this-week': { side: '', dates: 'next7', transport: false },
    'home-month': { side: 'Home', dates: 'month', transport: false },
  };
  for (const button of form.querySelectorAll('[data-report]')) {
    button.onclick = () => {
      const preset = quick[button.dataset.report];
      fields.team.value = '';
      fields.level.value = '';
      fields.side.value = preset.side;
      fields.dates.value = preset.dates;
      fields.transport.checked = preset.transport;
      fields.include_off.checked = false;
      update();
    };
  }
  // The quick report whose choices are on screen shows as selected (school color, aria-pressed); changing any
  // choice clears it, and setting the same choices by hand selects it again.
  function markQuick() {
    for (const button of form.querySelectorAll('[data-report]')) {
      const preset = quick[button.dataset.report];
      const on = Boolean(preset) && !fields.team.value && !fields.level.value && fields.side.value === preset.side &&
        fields.dates.value === preset.dates && fields.transport.checked === preset.transport && !fields.include_off.checked;
      button.setAttribute('aria-pressed', String(on));
    }
  }
  form.onsubmit = event => event.preventDefault();
  form.oninput = event => {
    // Picking Away turns transportation on; picking Home or All leaves the box as it is.
    if (event.target === fields.side && fields.side.value === 'Away') fields.transport.checked = true;
    update();
  };

  // The PDF: logo and title, the same columns as the table, landscape when transportation is included.
  openButton.onclick = async () => {
    if (!shown.length) return;
    const tab = openSchedulePdfTab();
    openButton.disabled = true;
    status.textContent = 'Making the PDF…';
    try {
      const picked = choice();
      const slug = currentSchool()?.slug;
      const school = typeof shoreSchools !== 'undefined' ? shoreSchools[slug] : null;
      const result = await downloadReportPdf({ tab, title: get('report-title').textContent, rows: reportRows(shown, picked.includeOff),
        notes: shown.map(game => reportNote(game, transport())),
        head: [...preview.querySelectorAll('thead th')].map(cell => cell.textContent), landscape: transport(),
        logo: school?.logo ?? 'assets/logos/shore-conference.svg',
        color: school?.color ?? '#00263e', ink: school && typeof readableInk === 'function' ? readableInk(school.color) : '#ffffff' });
      status.textContent = result === 'opened' ? 'The report opened in a new tab. Print or download it from there.' : 'Report downloaded.';
    } catch {
      tab?.close();
      status.textContent = 'The report could not be made. Check your connection and try again.';
    } finally {
      openButton.disabled = !shown.length;
    }
  };

  return {
    show() { fillTeams(); update(); },
    reset() { shown = []; form.reset(); preview.replaceChildren(); count.textContent = ''; status.textContent = ''; },
    stop() {
      form.onsubmit = form.oninput = openButton.onclick = null;
      for (const button of form.querySelectorAll('[data-report]')) button.onclick = null;
    },
  };
}

// What a report says under a game: its game notes, and its bus notes when transportation is included.
// Imported schedule-format text ("VS/JV 2 quarters") is left out, as on the public calendar.
function reportNote(game, withBus = false) {
  const notes = String(game?.notes ?? '').replace(/(?:^|\s*·\s*)VS\/JV\s+\d+\s+quarters?\s*$/i, '').trim();
  const bus = withBus ? String(game?.transportation?.notes ?? '').trim() : '';
  return [notes, bus && 'Bus: ' + bus].filter(Boolean).join(' · ').replace(/\s+/g, ' ');
}

// The PDF table's rows: each game, then its note (if any) across every column. A game and its note share one
// shade, alternating by game, so the note reads as part of the game above it.
function reportPdfBody(rows, notes = [], width = rows[0]?.length ?? 1) {
  return rows.flatMap((row, index) => {
    const fillColor = index % 2 ? [244, 246, 248] : [255, 255, 255];
    // No rule between a game and its note, so the two read as one entry.
    const open = { top: 0.5, right: 0.5, bottom: 0, left: 0.5 };
    const game = row.map(content => ({ content, styles: notes[index] ? { fillColor, lineWidth: open } : { fillColor } }));
    if (!notes[index]) return [game];
    return [game, [{ content: 'Note: ' + notes[index], colSpan: width,
      styles: { fillColor, fontStyle: 'italic', textColor: [55, 65, 75], cellPadding: { top: 0, right: 4.5, bottom: 5, left: 4.5 },
        lineWidth: { top: 0, right: 0.5, bottom: 0.5, left: 0.5 } } }]];
  });
}

// Draws the report PDF and opens it in the tab passed in (or downloads it when there is none). Returns 'opened' or
// 'downloaded'. Uses the PDF library and logo helper from js/schedule-pdf.js. `notes` (one per row, '' for none)
// puts each game's notes on a line under it.
async function downloadReportPdf({ tab = null, title, head, rows, notes = [], landscape = false, logo = '', color = '#00263e', ink = '#ffffff' }) {
  const [picture] = await Promise.all([schedulePdfLogo(logo), loadSchedulePdfLibrary()]);
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'letter', orientation: landscape ? 'landscape' : 'portrait' });
  const margin = 36;
  const width = doc.internal.pageSize.getWidth();
  let left = margin;
  let headerBottom = margin + 30;
  if (picture) {
    const size = 48 / Math.max(picture.width, picture.height);
    doc.addImage(picture.data, 'PNG', margin, margin - 6, picture.width * size, picture.height * size);
    left = margin + picture.width * size + 12;
    headerBottom = Math.max(headerBottom, margin - 6 + picture.height * size);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(0, 38, 62);
  const lines = doc.splitTextToSize(title, width - margin - left);
  doc.text(lines, left, margin + 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(70, 80, 90);
  const made = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());
  const noteTop = margin + 10 + lines.length * 18;
  doc.text(rows.length + (rows.length === 1 ? ' game' : ' games') + '. Report made ' + made + '; check the Schedule tab for later changes.', left, noteTop);
  headerBottom = Math.max(headerBottom, noteTop);
  const narrow = { Date: 72, Time: 54, 'Home/Away': 66, Bus: 52, Dismissal: 58, Return: 52, Status: 62 };
  doc.autoTable({
    startY: headerBottom + 14,
    margin: { left: margin, right: margin, bottom: margin + 8 },
    head: [head], body: reportPdfBody(rows, notes, head.length),
    styles: { font: 'helvetica', fontSize: landscape ? 8.5 : 9, cellPadding: 4.5, textColor: [20, 30, 40], lineColor: [205, 212, 220],
      lineWidth: 0.5, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: color, textColor: ink, fontStyle: 'bold' },
    columnStyles: Object.fromEntries(head.map((name, index) => [index, narrow[name] ? { cellWidth: narrow[name] } : {}])
      .concat([[head.indexOf('Home/Away'), { cellWidth: 66, fontStyle: 'bold' }]])),
    didDrawPage: () => {
      doc.setFontSize(8);
      doc.setTextColor(110, 118, 126);
      doc.text('The Shore Conference · Page ' + doc.internal.getNumberOfPages(), margin, doc.internal.pageSize.getHeight() - margin / 2 - 2);
    },
  });
  doc.setProperties({ title });
  if (tab && !tab.closed) {
    tab.location.href = URL.createObjectURL(doc.output('blob'));
    return 'opened';
  }
  doc.save(title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) + '.pdf');
  return 'downloaded';
}
