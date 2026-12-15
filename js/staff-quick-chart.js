// AD Resources → Quick Chart: each sport's cut-off date and tournament rounds by season and school year, shown the same
// way for every season. It opens on the season and school year today falls in.
// The chart starts as data/quick-chart.js; once the conference office saves a change it is the site page "quick-chart"
// (read_site_page), which every AD sees at once. The office and site admins edit it in place: Edit chart turns each
// cell into date boxes, and Save changes saves and publishes in one step (each save is kept as a version).
function startQuickChart(section, {
  chart = typeof shoreQuickChart !== 'undefined' ? shoreQuickChart : null,
  today = () => new Date(),
  client = null,
  canEdit = () => false,
  confirmDiscard = message => typeof confirm === 'function' ? confirm(message) : true,
} = {}) {
  if (!section || !chart?.seasons?.length) return { render() {}, reset() {}, editing: () => false };
  const slug = 'quick-chart';
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
  const asDate = iso => new Date(iso + 'T12:00:00Z');
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const realDate = value => iso.test(value ?? '') && asDate(value).toISOString().slice(0, 10) === value;
  const copy = value => JSON.parse(JSON.stringify(value));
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
  const button = (text, className, onclick) => {
    const element = node('button', text, className);
    element.type = 'button';
    element.onclick = onclick;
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
  const yearLabel = year => year + '–' + String((year + 1) % 100).padStart(2, '0');
  // "Original 2025–2028 fall chart (PDF)": the years come from the file name.
  const sourceLabel = (season, source) => {
    const [, from, to] = /(\d{4})[_-](\d{4})/.exec(source) ?? [];
    return 'Original ' + (from ? from + '–' + to + ' ' : '') + season.toLowerCase() + ' chart (PDF)';
  };
  const blankRow = (sport, format) => ({ sport, ...(format ? { format } : {}), ...Object.fromEntries(chart.columns.map(([column]) => [column, ''])) });
  // A one-day event (gymnastics, cross country) is listed apart, with just its cut-off and championship date: its start
  // is the same day (the finals date) and it has no middle rounds.
  const oneDayColumns = [['cutoff', 'Cut-off'], ['finals', 'Championship']];
  const isOneDay = entry => entry.format === 'one-day';
  const columnsFor = entry => isOneDay(entry) ? oneDayColumns : chart.columns;
  // A one-day event's championship is its finals date; when the chart gives a different start day too (2025–26 spring
  // track ran May 20 and May 26), both days show, so nothing on the chart is lost.
  const championship = entry => {
    const finals = entry.finals ?? '';
    if (Array.isArray(finals) || !realDate(entry.start) || !realDate(finals) || entry.start === finals) return finals;
    return [entry.start, finals];
  };
  const valueIn = (entry, column) => isOneDay(entry) && column === 'finals' ? championship(entry) : entry[column];

  // The published chart keeps the columns and PDF links built into the site; only seasons and their years change.
  const withSources = content => ({
    columns: chart.columns,
    updatedAt: content.updatedAt ?? null,
    seasons: content.seasons.map(season => ({
      ...season,
      source: chart.seasons.find(item => item.season === season.season)?.source ?? '',
    })),
  });

  // Opens on the season today falls in (fall to November, winter to February, spring after) and that school year.
  const now = today();
  const schoolYear = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  const monthNow = now.getMonth() + 1;
  const seasonNow = monthNow >= 7 && monthNow <= 11 ? 'Fall' : monthNow === 12 || monthNow <= 2 ? 'Winter' : 'Spring';
  let shownSeason = chart.seasons.some(item => item.season === seasonNow) ? seasonNow : chart.seasons[0].season;
  let shownYear = schoolYear;
  // 'idle' until the published chart is asked for, then 'loading', 'ready' or 'failed'. Without a client the built-in
  // chart is all there is, and it cannot be edited.
  let loadState = client ? 'idle' : 'none';
  let loading = null;
  let editing = null;
  let changed = false;
  let saving = false;
  let message = null;
  let focusNext = null;
  // One menu open at a time; a redraw keeps it closed.
  let openMenu = null;

  function load() {
    loadState = 'loading';
    loading = (async () => {
      try {
        const { data, error } = await client.rpc('read_site_page', { p_slug: slug });
        if (error) throw error;
        if (Array.isArray(data?.seasons) && data.seasons.length) chart = withSources(data);
        loadState = 'ready';
      } catch {
        loadState = 'failed';
      }
      if (!editing) render();
    })();
    return loading;
  }

  // Editing works on a copy of every season, so switching season or year keeps unsaved dates.
  function startEditing() {
    editing = copy({ seasons: chart.seasons });
    // A one-day event edits its championship day(s) in one cell.
    for (const season of editing.seasons) for (const year of season.years) for (const entry of year.sports) {
      if (isOneDay(entry)) entry.finals = championship(entry);
    }
    changed = false;
    message = null;
    render();
  }
  function stopEditing() {
    editing = null;
    changed = false;
    openMenu = null;
    render();
  }
  function cancel() {
    if (changed && !confirmDiscard('Discard your changes to the Quick Chart?')) return;
    message = null;
    stopEditing();
  }
  function touch() {
    changed = true;
    if (message && message.kind !== 'error') message = null;
    const state = section.querySelector?.('.quick-save-state');
    if (state) state.textContent = 'Unsaved changes';
    const save = section.querySelector?.('.quick-save-bar .button.primary');
    if (save && !saving) save.disabled = false;
  }

  // A cell's value as editable dates: [{ from, to }], with to = null for one day. 'N/A' stays 'N/A'.
  // A list may hold a blank date the office just added; one blank date is an empty cell.
  const itemsOf = value => value === 'N/A' ? 'N/A' : (Array.isArray(value) ? value : value ? [value] : [])
    .map(item => { const [from, to] = String(item).split('/'); return { from, to: String(item).includes('/') ? to : null }; });
  const one = item => item.to === null ? item.from : item.from + '/' + item.to;
  const valueOf = items => items === 'N/A' ? 'N/A' : items.length === 0 ? '' : items.length === 1 ? one(items[0]) : items.map(one);
  const filled = items => items === 'N/A' ? 'N/A' : valueOf(items.filter(item => item.from || item.to));

  // Every problem that would stop a save, in reading order: "Fall 2026–27 · Boys Soccer · Finals: ...".
  function problems(seasons) {
    const found = [];
    for (const season of seasons) for (const year of season.years) {
      const where = season.season + ' ' + year.label;
      const names = new Set();
      for (const entry of year.sports) {
        const name = entry.sport.trim();
        if (!name) found.push(where + ': every sport needs a name.');
        else if (names.has(name.toLowerCase())) found.push(where + ': ' + name + ' is listed twice.');
        names.add(name.toLowerCase());
        for (const [column, label] of columnsFor(entry)) {
          const items = itemsOf(entry[column]);
          if (items === 'N/A') continue;
          const at = where + ' · ' + (name || 'A sport') + ' · ' + label;
          if (items.length > 1 && items.some(item => !item.from && !item.to)) found.push(at + ': fill in or remove the empty date.');
          for (const item of items) {
            if (!item.from && !item.to) continue;
            if (!realDate(item.from)) found.push(at + ': pick a start date.');
            else if (item.to !== null && !realDate(item.to)) found.push(at + ': pick an end date, or remove it.');
            else if (item.to !== null && item.to <= item.from) found.push(at + ': the end date must come after the start.');
          }
        }
      }
    }
    return found;
  }

  // Saved content: no PDF links (they stay in the site), blank notes and labels dropped.
  const cleaned = seasons => seasons.map(season => ({
    season: season.season,
    years: season.years.map(year => ({
      schoolYear: year.schoolYear,
      label: year.label,
      sports: year.sports.map(entry => {
        const out = { sport: entry.sport.trim() };
        if (isOneDay(entry)) out.format = 'one-day';
        for (const [column] of chart.columns) out[column] = filled(itemsOf(entry[column]));
        // Its start is the first championship day.
        if (isOneDay(entry)) Object.assign(out, { start: Array.isArray(out.finals) ? out.finals[0].split('/')[0] : out.finals.split('/')[0], round2: 'N/A', round3: 'N/A', semifinals: 'N/A' });
        const note = (entry.note ?? '').trim();
        if (note) {
          out.note = note;
          if (entry.flag && entry.flag !== 'Check') out.flag = entry.flag;
        }
        const labels = Object.fromEntries(Object.entries(entry.labels ?? {})
          .map(([column, label]) => [column, String(label).trim()]).filter(([, label]) => label));
        if (Object.keys(labels).length) out.labels = labels;
        return out;
      }),
    })),
  }));

  async function save() {
    const found = problems(editing.seasons);
    if (found.length) {
      message = { kind: 'error', text: 'Fix these before saving:', list: found };
      render();
      return;
    }
    saving = true;
    message = { kind: 'status', text: 'Saving…' };
    render();
    const content = { seasons: cleaned(editing.seasons), updatedAt: new Date().toISOString() };
    try {
      const saved = await client.rpc('save_site_page_draft', { p_slug: slug, p_content: content });
      if (saved.error) throw saved.error;
      const published = await client.rpc('publish_site_page', { p_slug: slug });
      if (published.error) throw published.error;
      chart = withSources(content);
      saving = false;
      message = { kind: 'status', text: 'Saved. Every AD sees the new chart now.' };
      stopEditing();
    } catch (error) {
      saving = false;
      message = { kind: 'error', text: 'The chart was not saved: ' + (error?.message || 'try again.') };
      render();
    }
  }

  // A small menu of actions on a cell or a sport. Each action changes the copy being edited and redraws.
  function menu(label, actions, key) {
    const details = node('details', '', 'quick-menu');
    details.open = openMenu === key;
    details.ontoggle = () => {
      if (details.open) {
        if (openMenu && openMenu !== key) for (const other of section.querySelectorAll?.('details.quick-menu[open]') ?? []) if (other !== details) other.open = false;
        openMenu = key;
      } else if (openMenu === key) openMenu = null;
    };
    const summary = node('summary', '⋯');
    summary.setAttribute('aria-label', label);
    summary.title = label;
    const list = node('div', '', 'quick-menu-list');
    for (const [text, act] of actions) list.append(button(text, 'quick-menu-item', () => { act(); openMenu = null; touch(); render(); }));
    details.append(summary, list);
    return details;
  }

  // A date box with the weekday beside it, so a Sunday stands out while typing.
  function dateBox(value, label, onchange) {
    const wrap = node('span', '', 'quick-date-box');
    const input = node('input');
    input.type = 'date';
    input.value = value ?? '';
    input.setAttribute('aria-label', label);
    const day = node('span', realDate(value) ? weekday.format(asDate(value)) : '', 'quick-day');
    input.oninput = input.onchange = () => {
      onchange(input.value);
      day.textContent = realDate(input.value) ? weekday.format(asDate(input.value)) : '';
      touch();
    };
    wrap.append(input, day);
    return wrap;
  }

  function editCell(entry, column, label, rowIndex) {
    const cell = node('td', '', 'is-editing');
    cell.dataset.label = label;
    const where = (entry.sport.trim() || 'New sport') + ' ' + label;
    const current = itemsOf(entry[column]);
    const set = items => { entry[column] = valueOf(items); };
    const boxes = node('div', '', 'quick-cell-dates');
    const actions = [];
    if (current === 'N/A') {
      boxes.append(node('span', 'N/A', 'quick-na'));
      actions.push(['Use a date instead', () => set([])]);
    } else {
      // An empty cell still shows one box to type into.
      const items = current.length ? current : [{ from: '', to: null }];
      items.forEach((item, index) => {
        const line = node('div', '', 'quick-cell-line');
        const nth = items.length > 1 ? ' date ' + (index + 1) : '';
        line.append(dateBox(item.from, where + nth, value => { item.from = value; set(items); }));
        if (item.to !== null) {
          line.append(node('span', 'to', 'quick-to'), dateBox(item.to, where + nth + ' end', value => { item.to = value; set(items); }));
        }
        boxes.append(line);
      });
      const last = items.at(-1);
      if (last.to === null) actions.push(['Add an end date', () => { last.to = ''; set(items); focusNext = where + (items.length > 1 ? ' date ' + items.length : '') + ' end'; }]);
      else actions.push(['Remove the end date', () => { last.to = null; set(items); }]);
      actions.push(['Add another date', () => { items.push({ from: '', to: null }); set(items); focusNext = where + ' date ' + items.length; }]);
      if (items.length > 1) actions.push(['Remove the last date', () => { items.pop(); set(items); }]);
      actions.push(['Mark N/A', () => set('N/A')]);
    }
    if (entry.labels && column in entry.labels) {
      const input = node('input', '', 'quick-label-input');
      input.type = 'text';
      input.value = entry.labels[column];
      input.placeholder = 'Label, like Prelim';
      input.maxLength = 40;
      input.setAttribute('aria-label', where + ' label');
      input.oninput = () => { entry.labels[column] = input.value; touch(); };
      boxes.append(input);
      actions.push(['Remove the label', () => { delete entry.labels[column]; if (!Object.keys(entry.labels).length) delete entry.labels; }]);
    } else {
      actions.push(['Add a label (like Prelim)', () => { entry.labels = { ...(entry.labels ?? {}), [column]: '' }; focusNext = where + ' label'; }]);
    }
    actions.push(['Clear', () => set([])]);
    cell.append(boxes, menu('More for ' + where, actions, rowIndex + ':' + column));
    return cell;
  }

  function editRow(year, entry, index) {
    const row = node('tr', '', 'is-editing');
    const head = node('th');
    head.scope = 'row';
    const name = node('input', '', 'quick-sport-input');
    name.type = 'text';
    name.value = entry.sport;
    name.maxLength = 60;
    name.placeholder = 'Sport';
    name.setAttribute('aria-label', 'Sport ' + (index + 1) + ' name');
    name.oninput = () => { entry.sport = name.value; touch(); };
    const shown = entry.sport.trim() || 'this sport';
    const actions = [];
    if ('note' in entry) actions.push(['Remove the note', () => { delete entry.note; delete entry.flag; }]);
    else actions.push(['Add a note', () => { entry.note = ''; entry.flag = 'Note'; focusNext = shown + ' note'; }]);
    // Moving swaps with the next sport in the same table.
    const group = year.sports.map((item, at) => [item, at]).filter(([item]) => isOneDay(item) === isOneDay(entry)).map(([, at]) => at);
    const place = group.indexOf(index);
    const swap = other => { [year.sports[index], year.sports[other]] = [year.sports[other], year.sports[index]]; };
    if (place > 0) actions.push(['Move up', () => swap(group[place - 1])]);
    if (place < group.length - 1) actions.push(['Move down', () => swap(group[place + 1])]);
    if (isOneDay(entry)) {
      actions.push(['Give it full tournament rounds', () => {
        delete entry.format;
        for (const column of ['round2', 'round3', 'semifinals']) if (entry[column] === 'N/A') entry[column] = '';
      }]);
    } else {
      actions.push(['Make it a one-day championship', () => {
        entry.format = 'one-day';
        // A bracket's first round is not a championship day: only the finals carry over.
        entry.start = entry.finals;
        Object.assign(entry, { round2: 'N/A', round3: 'N/A', semifinals: 'N/A' });
      }]);
    }
    actions.push(['Remove ' + shown, () => year.sports.splice(index, 1)]);
    const top = node('div', '', 'quick-sport-line');
    top.append(name, menu('More for ' + shown, actions, index + ':sport'));
    head.append(top);
    if ('note' in entry) {
      const kind = node('select', '', 'quick-flag-input');
      kind.setAttribute('aria-label', shown + ' note type');
      for (const option of ['Note', 'Check', 'Tentative']) {
        const choice = node('option', option);
        choice.value = option;
        choice.selected = (entry.flag ?? 'Check') === option;
        kind.append(choice);
      }
      kind.onchange = () => { entry.flag = kind.value; touch(); };
      const note = node('textarea', '', 'quick-note-input');
      note.rows = 2;
      note.maxLength = 300;
      note.value = entry.note;
      note.placeholder = 'What ADs should know';
      note.setAttribute('aria-label', shown + ' note');
      note.oninput = () => { entry.note = note.value; touch(); };
      head.append(kind, note);
    }
    row.append(head);
    for (const [column, label] of columnsFor(entry)) row.append(editCell(entry, column, label, index));
    return row;
  }

  function viewRow(entry) {
    const row = node('tr');
    const name = node('th', entry.sport);
    name.scope = 'row';
    // A * marks anything explained in the notes under the table, so every row stays the same height.
    const mark = () => { const star = node('span', '*', 'quick-mark'); star.setAttribute('aria-hidden', 'true'); return star; };
    if (entry.note) name.append(mark());
    row.append(name);
    for (const [column, label] of columnsFor(entry)) {
      const value = valueIn(entry, column);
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
    return row;
  }

  function render() {
    if (loadState === 'idle') load();
    const mayEdit = canEdit() && loadState !== 'none';
    if (editing && !mayEdit) { editing = null; changed = false; }
    const seasons = editing ? editing.seasons : chart.seasons;
    const season = seasons.find(item => item.season === shownSeason) ?? seasons[0];
    shownSeason = season.season;
    if (!season.years.some(item => item.schoolYear === shownYear)) shownYear = season.years.at(-1).schoolYear;
    const year = season.years.find(item => item.schoolYear === shownYear);
    const source = chart.seasons.find(item => item.season === season.season)?.source ?? '';

    const head = node('div', '', 'quick-head');
    head.append(node('h4', 'Conference Tournament Quick Chart', 'visually-hidden'));
    const tools = node('div', '', 'quick-tools');
    if (source) {
      const link = node('a', sourceLabel(season.season, source));
      link.href = source;
      link.target = '_blank';
      link.rel = 'noopener';
      tools.append(link);
    }
    if (mayEdit && !editing) {
      const edit = button(loadState === 'ready' ? 'Edit chart' : loadState === 'failed' ? 'Edit chart (unavailable)' : 'Loading…', 'button primary', startEditing);
      edit.disabled = loadState !== 'ready';
      tools.append(edit);
    }
    head.append(tools);
    const parts = [head];
    const updated = chart.updatedAt && !Number.isNaN(Date.parse(chart.updatedAt))
      ? ' Last updated by the conference office on ' + new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(chart.updatedAt)) + '.'
      : '';
    parts.push(node('p', editing
      ? 'Type dates straight into the chart. Use ⋯ on a cell for an end date, a second date, N/A or a label, and on a sport for a note. Save changes posts the chart to every AD at once.'
      : 'Cut-off dates and tournament rounds for each season, from the conference’s Quick Charts.' + updated, 'staff-hint'));
    if (loadState === 'failed' && mayEdit) parts.push(node('p', 'The latest saved chart could not be loaded, so this is the built-in chart. Reload the page to edit.', 'staff-hint quick-warning'));

    const pickers = node('div', '', 'quick-pickers');
    const group = (label, items, current, choose, extra = []) => {
      const set = node('div', '', 'quick-years');
      set.setAttribute('role', 'group');
      set.setAttribute('aria-label', label);
      for (const [value, text] of items) {
        const choice = button(text, 'button secondary', () => { choose(value); openMenu = null; render(); });
        choice.setAttribute('aria-pressed', String(value === current));
        set.append(choice);
      }
      set.append(...extra);
      return set;
    };
    const yearTools = [];
    if (editing) {
      const last = season.years.at(-1);
      const next = last.schoolYear + 1;
      yearTools.push(button('+ Start ' + yearLabel(next), 'button secondary quick-add-year', () => {
        // The new year starts with last year's sports in the same order, and no dates.
        season.years.push({ schoolYear: next, label: yearLabel(next), sports: last.sports.map(entry => blankRow(entry.sport, entry.format)) });
        shownYear = next;
        touch();
        render();
      }));
      const empty = year.sports.every(entry => chart.columns.every(([column]) => !entry[column]));
      if (season.years.length > 1 && year === last && empty) {
        yearTools.push(button('Remove ' + year.label, 'button secondary quick-add-year', () => {
          season.years.pop();
          shownYear = season.years.at(-1).schoolYear;
          touch();
          render();
        }));
      }
    }
    pickers.append(group('Season', seasons.map(item => [item.season, item.season]), shownSeason, value => { shownSeason = value; }),
      group('School year', season.years.map(item => [item.schoolYear, item.label]), shownYear, value => { shownYear = value; }, yearTools));
    parts.push(pickers);

    // Sports with full tournament rounds, then one-day championships in their own short table.
    const table = (entries, columns, title) => {
      const element = node('table', '', 'quick-table' + (editing ? ' is-editing' : '') + (title ? ' is-one-day' : ''));
      const caption = node('caption', season.season + ' ' + year.label + (title ? ' ' + title.toLowerCase() : ''));
      caption.className = 'visually-hidden';
      const headRow = node('tr');
      const corner = node('th', 'Sport');
      corner.scope = 'col';
      headRow.append(corner, ...columns.map(([, label]) => { const cell = node('th', label); cell.scope = 'col'; return cell; }));
      const thead = node('thead');
      thead.append(headRow);
      const body = node('tbody');
      for (const [entry, index] of entries) body.append(editing ? editRow(year, entry, index) : viewRow(entry));
      element.append(caption, thead, body);
      const wrap = node('div', '', 'quick-wrap');
      if (title) wrap.append(node('h5', title, 'quick-subhead'));
      wrap.append(element);
      return wrap;
    };
    const indexed = year.sports.map((entry, index) => [entry, index]);
    const rounds = indexed.filter(([entry]) => !isOneDay(entry));
    const oneDay = indexed.filter(([entry]) => isOneDay(entry));
    if (rounds.length || !oneDay.length) parts.push(table(rounds, chart.columns));
    if (oneDay.length) parts.push(table(oneDay, oneDayColumns, 'One-day championships'));

    if (editing) {
      parts.push(button('+ Add a sport', 'button secondary quick-add-sport', () => {
        year.sports.push(blankRow(''));
        focusNext = 'Sport ' + year.sports.length + ' name';
        touch();
        render();
      }));
    } else {
      // Notes for every *: the office's notes and checks ("Tentative", "Check") and the chart's words on a date ("Prelim").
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
    }

    if (message) {
      const box = node('div', '', message.kind === 'error' ? 'quick-message is-error' : 'quick-message');
      box.setAttribute('role', message.kind === 'error' ? 'alert' : 'status');
      box.append(node('p', message.text));
      if (message.list) {
        const list = node('ul');
        for (const text of message.list.slice(0, 12)) list.append(node('li', text));
        if (message.list.length > 12) list.append(node('li', 'And ' + (message.list.length - 12) + ' more.'));
        box.append(list);
      }
      parts.push(box);
    }

    if (editing) {
      const bar = node('div', '', 'quick-save-bar');
      const saveButton = button(saving ? 'Saving…' : 'Save changes', 'button primary', save);
      saveButton.disabled = saving || !changed;
      const cancelButton = button('Cancel', 'button secondary', cancel);
      cancelButton.disabled = saving;
      bar.append(saveButton, cancelButton, node('span', changed ? 'Unsaved changes' : 'No changes yet', 'quick-save-state'));
      parts.push(bar);
    }
    section.replaceChildren(...parts);

    if (focusNext && section.querySelectorAll) {
      [...section.querySelectorAll('input, textarea')].find(item => item.getAttribute('aria-label') === focusNext)?.focus();
    }
    focusNext = null;
  }

  // Leaving the dashboard with unsaved dates asks first.
  if (typeof addEventListener === 'function') {
    addEventListener('beforeunload', event => { if (editing && changed) event.preventDefault(); });
  }

  return {
    render,
    // A view change (a site admin previewing an AD) leaves edit mode without saving.
    reset() { editing = null; changed = false; message = null; openMenu = null; },
    editing: () => !!editing && changed,
    loaded: () => loading ?? Promise.resolve(),
  };
}
