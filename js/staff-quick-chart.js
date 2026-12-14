// AD Resources → Quick Chart: each sport's cut-off date and tournament rounds by season and school year
// (data/quick-chart.js). It opens on the season and year of the next date to come and names that date, dims dates
// that have passed, and flags entries the conference office still needs to confirm.
function startQuickChart(section, { chart = typeof shoreQuickChart !== 'undefined' ? shoreQuickChart : null, today = () => new Date() } = {}) {
  if (!section || !chart?.seasons?.length) return { render() {} };
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
  const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const long = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const asDate = iso => new Date(iso + 'T12:00:00Z');
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  // A cell's dates: [{ from, to }]. One day has from = to; a span of days (basketball finals) runs from–to.
  const spans = value => (Array.isArray(value) ? value : [value ?? '']).flatMap(item => {
    const [from, to = from] = String(item).split('/');
    return iso.test(from) && iso.test(to) ? [{ from, to }] : [];
  });
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const labelOf = key => chart.columns.find(([column]) => column === key)?.[1] ?? key;
  // One date kept on one line: "SAT Oct 24".
  const day = date => {
    const element = node('span', '', 'quick-date');
    element.append(node('span', weekday.format(asDate(date)), 'quick-day'), ' ' + monthDay.format(asDate(date)));
    return [element];
  };
  let shownSeason = null, shownYear = null;

  // Every date on the charts, by start: { season, year, sport, column, from, to }.
  const all = chart.seasons.flatMap(season => season.years.flatMap(year => year.sports.flatMap(entry => chart.columns.flatMap(([column]) =>
    spans(entry[column]).map(span => ({ season: season.season, year: year.schoolYear, sport: entry.sport, column, ...span }))))))
    .sort((a, b) => a.from.localeCompare(b.from));
  const todayIso = () => today().toLocaleDateString('en-CA');
  // The next date to come (or a span under way), with every sport and round starting that same day.
  function nextUp() {
    const now = todayIso();
    const first = all.find(item => item.to >= now);
    return first ? all.filter(item => item.from === first.from && item.to >= now) : [];
  }

  function render() {
    const now = todayIso();
    const next = nextUp();
    const nextKeys = new Set(next.map(item => [item.season, item.year, item.sport, item.column].join('|')));
    shownSeason ??= next[0]?.season ?? chart.seasons[0].season;
    const season = chart.seasons.find(item => item.season === shownSeason);
    const datedYears = season.years.filter(year => all.some(item => item.season === season.season && item.year === year.schoolYear));
    if (!season.years.some(item => item.schoolYear === shownYear)) {
      shownYear = (next[0]?.season === season.season ? next[0].year : null) ?? datedYears.at(-1)?.schoolYear ?? season.years[0].schoolYear;
    }
    const year = season.years.find(item => item.schoolYear === shownYear);

    const head = node('div', '', 'quick-head');
    const source = node('a', 'Original ' + season.season.toLowerCase() + ' chart (PDF)');
    source.href = season.source;
    source.target = '_blank';
    source.rel = 'noopener';
    head.append(node('h4', 'Quick Chart'), source);
    const parts = [head, node('p', 'Cut-off dates and tournament rounds for each season, from the conference’s Quick Charts.', 'staff-hint')];

    if (next.length) {
      // "Girls Soccer 3rd round · Field Hockey tournament start"; sports sharing a round are named together.
      const byRound = new Map();
      for (const item of next) byRound.set(item.column, [...(byRound.get(item.column) ?? []), item.sport]);
      const events = [...byRound].map(([column, sports]) => sports.join(' and ') + ' ' + labelOf(column).toLowerCase());
      const line = node('p', '', 'quick-next');
      line.append(node('strong', 'Next up · ' + next[0].season), ' ' + long.format(asDate(next[0].from)) + ': ' + events.join(' · '));
      parts.push(line);
    }

    const pickers = node('div', '', 'quick-pickers');
    const group = (label, items, current, choose) => {
      const set = node('div', '', 'quick-years');
      set.setAttribute('role', 'group');
      set.setAttribute('aria-label', label);
      for (const [value, text] of items) {
        const choice = node('button', text, 'button secondary');
        choice.type = 'button';
        choice.setAttribute('aria-pressed', String(value === current));
        choice.onclick = () => { choose(value); render(); };
        set.append(choice);
      }
      return set;
    };
    pickers.append(group('Season', chart.seasons.map(item => [item.season, item.season]), shownSeason, value => { shownSeason = value; }),
      group('School year', season.years.map(item => [item.schoolYear, item.label]), shownYear, value => { shownYear = value; }));
    parts.push(pickers);

    const table = node('table', '', 'quick-table');
    const caption = node('caption', season.season + ' ' + year.label);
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
      if (entry.note) name.append(' ', node('span', entry.flag ?? 'Check', 'quick-flag'));
      row.append(name);
      for (const [column, label] of chart.columns) {
        const value = entry[column];
        const cell = node('td');
        cell.dataset.label = label;
        const list = spans(value);
        if (list.length) {
          // "SAT Oct 24": the weekday small beside the date, so seven columns fit. A span reads "FRI Feb 20 – SUN Feb 22".
          list.forEach((span, index) => {
            if (index) cell.append(' & ');
            cell.append(...day(span.from));
            if (span.to !== span.from) cell.append(' – ', ...day(span.to));
          });
          if (entry.labels?.[column]) cell.append(' ', node('span', entry.labels[column], 'quick-label'));
          if (list.every(span => span.to < now)) cell.className = 'is-past';
          if (nextKeys.has([season.season, year.schoolYear, entry.sport, column].join('|'))) cell.className = 'is-next';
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
    if (!all.some(item => item.season === season.season && item.year === year.schoolYear)) {
      parts.push(node('p', 'No ' + season.season.toLowerCase() + ' dates are set for ' + year.label + ' yet.', 'staff-empty'));
    }
    section.replaceChildren(...parts);
  }

  return { render };
}
