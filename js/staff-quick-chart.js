// AD Resources → Quick Chart: each sport's cut-off date and tournament rounds by season and school year
// (data/quick-chart.js), shown the same way for every season. It opens on the season and school year today falls in,
// and flags entries the conference office still needs to confirm.
function startQuickChart(section, { chart = typeof shoreQuickChart !== 'undefined' ? shoreQuickChart : null, today = () => new Date() } = {}) {
  if (!section || !chart?.seasons?.length) return { render() {} };
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
  const asDate = iso => new Date(iso + 'T12:00:00Z');
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  // A cell's dates: [{ from, to }]. One day has from = to; a span of days (basketball finals) runs from–to.
  const spans = value => (Array.isArray(value) ? value : [value ?? '']).flatMap(item => {
    const [from, to = from] = String(item).split('/');
    return iso.test(from) && iso.test(to) ? [{ from, to }] : [];
  });
  const labelOf = key => chart.columns.find(([column]) => column === key)?.[1] ?? key;
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  // One date or span on one line: "SAT Oct 24", "FRI–SUN Feb 19–21", "SAT–MON Jan 31–Feb 2".
  const when = ({ from, to }) => {
    const [a, b] = [asDate(from), asDate(to)];
    const element = node('span', '', 'quick-date');
    const days = from === to ? weekday.format(a) : weekday.format(a) + '–' + weekday.format(b);
    const dates = from === to ? month.format(a) + ' ' + a.getUTCDate()
      : month.format(a) === month.format(b) ? month.format(a) + ' ' + a.getUTCDate() + '–' + b.getUTCDate()
      : month.format(a) + ' ' + a.getUTCDate() + '–' + month.format(b) + ' ' + b.getUTCDate();
    // The weekday and the date each stay whole; a long span may wrap between them.
    const date = node('span', dates, 'quick-dates');
    element.append(node('span', days, 'quick-day'), ' ', date);
    element.date = date;
    return element;
  };

  // Opens on the season today falls in (fall to November, winter to February, spring after) and that school year.
  const now = today();
  const schoolYear = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  const monthNow = now.getMonth() + 1;
  const seasonNow = monthNow >= 7 && monthNow <= 11 ? 'Fall' : monthNow === 12 || monthNow <= 2 ? 'Winter' : 'Spring';
  let shownSeason = chart.seasons.some(item => item.season === seasonNow) ? seasonNow : chart.seasons[0].season;
  let shownYear = schoolYear;

  function render() {
    const season = chart.seasons.find(item => item.season === shownSeason);
    if (!season.years.some(item => item.schoolYear === shownYear)) shownYear = season.years.at(-1).schoolYear;
    const year = season.years.find(item => item.schoolYear === shownYear);

    const head = node('div', '', 'quick-head');
    const source = node('a', 'Original ' + season.season.toLowerCase() + ' chart (PDF)');
    source.href = season.source;
    source.target = '_blank';
    source.rel = 'noopener';
    head.append(node('h4', 'Conference Tournament Quick Chart', 'visually-hidden'), source);
    const parts = [head, node('p', 'Cut-off dates and tournament rounds for each season, from the conference’s Quick Charts.', 'staff-hint')];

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
      // A * marks anything explained in the notes under the table, so every row stays the same height.
      const mark = () => { const star = node('span', '*', 'quick-mark'); star.setAttribute('aria-hidden', 'true'); return star; };
      if (entry.note) name.append(mark());
      row.append(name);
      for (const [column, label] of chart.columns) {
        const value = entry[column];
        const cell = node('td');
        cell.dataset.label = label;
        const list = spans(value);
        if (list.length) {
          let last = null;
          list.forEach((span, index) => {
            if (index) cell.append(' & ');
            cell.append(last = when(span));
          });
          // The * sits right after the date it explains.
          if (entry.labels?.[column]) last.date.append(mark());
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

    // Notes for every *: the office's checks ("Tentative", "Check") and the chart's own words on a date ("Prelim").
    const notes = year.sports.flatMap(entry => [
      ...(entry.note ? [[entry.sport + ' · ' + (entry.flag ?? 'Check'), entry.note]] : []),
      ...Object.entries(entry.labels ?? {}).map(([column, label]) =>
        [entry.sport + ' · ' + labelOf(column), 'The chart marks this date “' + label + '.”']),
    ]);
    if (notes.length) {
      const list = node('ul', '', 'quick-notes');
      for (const [title, text] of notes) {
        const item = node('li');
        item.append(node('strong', '* ' + title + ': '), text);
        list.append(item);
      }
      parts.push(list);
    }
    section.replaceChildren(...parts);
  }

  return { render };
}
