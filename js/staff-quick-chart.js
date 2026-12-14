// AD Resources → Quick Chart: each fall sport's cut-off date and tournament rounds by school year
// (data/quick-chart.js). It opens on the year of the next date to come, names that date, dims dates that have
// passed and flags entries the conference office still needs to confirm.
function startQuickChart(section, { chart = typeof shoreQuickChart !== 'undefined' ? shoreQuickChart : null, today = () => new Date() } = {}) {
  if (!section || !chart) return { render() {} };
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
  const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const long = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const asDate = iso => new Date(iso + 'T12:00:00Z');
  const dates = value => Array.isArray(value) ? value : /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? [value] : [];
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const labelOf = key => chart.columns.find(([column]) => column === key)?.[1] ?? key;
  let shown = null;

  // Every date on the chart, oldest first: { year, sport, column, date }.
  const all = chart.years.flatMap(year => year.sports.flatMap(entry => chart.columns.flatMap(([column]) =>
    dates(entry[column]).map(date => ({ year: year.schoolYear, sport: entry.sport, column, date })))))
    .sort((a, b) => a.date.localeCompare(b.date));
  const todayIso = () => today().toLocaleDateString('en-CA');
  // The next date to come, with every sport and round on that same day.
  function nextUp() {
    const now = todayIso();
    const first = all.find(item => item.date >= now);
    return first ? all.filter(item => item.date === first.date) : [];
  }

  function render() {
    const now = todayIso();
    const next = nextUp();
    const nextKeys = new Set(next.map(item => item.year + '|' + item.sport + '|' + item.column));
    const withDates = chart.years.filter(year => all.some(item => item.year === year.schoolYear));
    shown ??= next[0]?.year ?? withDates.at(-1)?.schoolYear ?? chart.years[0].schoolYear;
    const year = chart.years.find(item => item.schoolYear === shown);

    const head = node('div', '', 'quick-head');
    const source = node('a', 'Original chart (PDF)');
    source.href = chart.source;
    source.target = '_blank';
    source.rel = 'noopener';
    head.append(node('h4', 'Quick Chart · ' + chart.season), source);
    const parts = [head, node('p', 'Cut-off dates and tournament rounds for ' + chart.season.toLowerCase() + ' sports, from the conference’s Quick Chart.', 'staff-hint')];

    if (next.length) {
      // "Girls Soccer 3rd round · Field Hockey tournament start"; sports sharing a round are named together.
      const byRound = new Map();
      for (const item of next) byRound.set(item.column, [...(byRound.get(item.column) ?? []), item.sport]);
      const events = [...byRound].map(([column, sports]) => sports.join(' and ') + ' ' + labelOf(column).toLowerCase());
      const line = node('p', '', 'quick-next');
      line.append(node('strong', 'Next up'), ' ' + long.format(asDate(next[0].date)) + ': ' + events.join(' · '));
      parts.push(line);
    }

    const years = node('div', '', 'quick-years');
    years.setAttribute('role', 'group');
    years.setAttribute('aria-label', 'School year');
    for (const item of chart.years) {
      const choice = node('button', item.label, 'button secondary');
      choice.type = 'button';
      choice.setAttribute('aria-pressed', String(item.schoolYear === shown));
      choice.onclick = () => { shown = item.schoolYear; render(); };
      years.append(choice);
    }
    parts.push(years);

    const table = node('table', '', 'quick-table');
    const caption = node('caption', chart.season + ' ' + year.label);
    caption.className = 'visually-hidden';
    const headRow = node('tr');
    const corner = node('th', 'Sport');
    corner.scope = 'col';
    headRow.append(corner, ...chart.columns.map(([, label]) => { const cell = node('th', label); cell.scope = 'col'; return cell; }));
    const thead = node('thead');
    thead.append(headRow);
    const body = node('tbody');
    for (const entry of year.sports) {
      const row = node('tr');
      const name = node('th', entry.sport);
      name.scope = 'row';
      if (entry.note) name.append(' ', node('span', 'Check', 'quick-flag'));
      row.append(name);
      for (const [column, label] of chart.columns) {
        const value = entry[column];
        const cell = node('td');
        cell.dataset.label = label;
        const list = dates(value);
        if (list.length) {
          // "Sat Oct 24": the weekday small beside the date, so seven columns fit.
          list.forEach((date, index) => {
            if (index) cell.append(' & ');
            cell.append(node('span', weekday.format(asDate(date)), 'quick-day'), ' ' + monthDay.format(asDate(date)));
          });
          if (list.every(date => date < now)) cell.className = 'is-past';
          if (nextKeys.has(year.schoolYear + '|' + entry.sport + '|' + column)) cell.className = 'is-next';
        } else {
          cell.textContent = value === 'N/A' ? 'N/A' : 'Not set';
          cell.className = 'is-empty';
        }
        row.append(cell);
      }
      body.append(row);
    }
    table.append(caption, thead, body);
    const wrap = node('div', '', 'quick-wrap');
    wrap.append(table);
    parts.push(wrap);

    const notes = year.sports.filter(entry => entry.note);
    if (notes.length) {
      const list = node('ul', '', 'quick-notes');
      for (const entry of notes) {
        const item = node('li');
        item.append(node('strong', entry.sport + ': '), entry.note);
        list.append(item);
      }
      parts.push(list);
    }
    if (!all.some(item => item.year === year.schoolYear && dates(item.date).length)) {
      parts.push(node('p', 'No dates are set for ' + year.label + ' yet.', 'staff-empty'));
    }
    section.replaceChildren(...parts);
  }

  return { render };
}
