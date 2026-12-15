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
  const blankRow = (sport, format, play) => ({ sport, ...(format ? { format } : {}), ...(play ? { play } : {}),
    ...Object.fromEntries(chart.columns.map(([column]) => [column, ''])) });
  // A multi-day tournament's round dates are either play-by (finish the round by that date) or play-on (play it that
  // day). The office sets it per sport; the charts don't say, so it starts unset.
  const playKinds = { by: ['Play by', 'Play by: each round must be finished by its date.'], on: ['Play on', 'Play on: each round is played on its date.'] };
  const playOf = entry => !isOneDay(entry) && playKinds[entry.play] ? entry.play : null;
  // A one-day event (gymnastics, cross country) is listed apart, with just its cut-off and championship date: its start
  // is the same day (the finals date) and it has no middle rounds.
  const oneDayColumns = [['cutoff', 'Cut-off'], ['finals', 'Championship']];
  const isOneDay = entry => entry.format === 'one-day';
  const columnsFor = entry => isOneDay(entry) ? oneDayColumns : chart.columns;
  // A one-day event's championship is its finals date; when the chart gives a different start day too (2025–26 spring
  // track ran May 20 and May 26; wrestling starts Friday, finishes Saturday), both days show, so nothing is lost.
  const championship = entry => {
    const finals = entry.finals ?? '';
    if (Array.isArray(finals) || !realDate(entry.start) || !realDate(finals) || entry.start === finals) return finals;
    // Back-to-back days (wrestling, Friday into Saturday) read as one span, like basketball finals.
    const nextDay = new Date(asDate(entry.start).getTime() + 86400000).toISOString().slice(0, 10);
    if (nextDay === finals) return entry.start + '/' + finals;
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
  // The sport open in Edit chart, by its entry in the copy being edited.
  let openEntry = null;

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
    openEntry = null;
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
        if (playOf(entry)) out.play = entry.play;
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

  // Edit chart keeps the chart readable: each sport has an Edit button, and the open sport gets a roomy panel right under
  // its row with every round's date. One sport is open at a time; its row in the chart updates as dates change.
  const longDay = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });
  const act = (text, fn, className = 'quick-act') => button(text, className, () => { fn(); touch(); render(); });
  const caption = text => node('span', text, 'quick-caption');

  // A date box with the weekday spelled out under it, so a Sunday stands out while typing.
  function dateBox(value, ariaLabel, title, onchange, refresh) {
    const wrap = node('div', '', 'quick-date-box');
    if (title) wrap.append(caption(title));
    const input = node('input');
    input.type = 'date';
    input.value = value ?? '';
    input.setAttribute('aria-label', ariaLabel);
    const day = node('span', '', 'quick-weekday');
    const show = () => { day.textContent = realDate(input.value) ? longDay.format(asDate(input.value)) : 'No date yet'; };
    show();
    input.oninput = input.onchange = () => { onchange(input.value); show(); touch(); refresh(); };
    wrap.append(input, day);
    return wrap;
  }

  // One round: its name, its date box(es), and plain buttons for an end date, another date, N/A, a label or Clear.
  function editField(entry, column, label, refresh) {
    const field = node('div', '', 'quick-field');
    field.dataset.label = label;
    field.append(node('h6', label, 'quick-field-name'));
    const where = (entry.sport.trim() || 'New sport') + ' ' + label;
    const current = itemsOf(entry[column]);
    const set = items => { entry[column] = valueOf(items); };
    const tools = node('div', '', 'quick-field-tools');
    if (current === 'N/A') {
      field.append(node('p', 'N/A: no round this year', 'quick-na'));
      tools.append(act('Use a date', () => set([])));
    } else {
      // An empty round still shows one box to type into.
      const items = current.length ? current : [{ from: '', to: null }];
      items.forEach((item, index) => {
        const line = node('div', '', 'quick-field-line');
        const nth = items.length > 1 ? ' date ' + (index + 1) : '';
        const span = item.to !== null;
        const title = span ? (items.length > 1 ? 'Date ' + (index + 1) + ' from' : 'From') : items.length > 1 ? 'Date ' + (index + 1) : '';
        line.append(dateBox(item.from, where + nth, title, value => { item.from = value; set(items); }, refresh));
        if (span) line.append(dateBox(item.to, where + nth + ' end', 'To', value => { item.to = value; set(items); }, refresh));
        field.append(line);
      });
      const last = items.at(-1);
      if (last.to === null) tools.append(act('+ End date', () => { last.to = ''; set(items); focusNext = where + (items.length > 1 ? ' date ' + items.length : '') + ' end'; }));
      else tools.append(act('Remove end date', () => { last.to = null; set(items); }));
      tools.append(act('+ Another date', () => { items.push({ from: '', to: null }); set(items); focusNext = where + ' date ' + items.length; }));
      if (items.length > 1) tools.append(act('Remove last date', () => { items.pop(); set(items); }));
      tools.append(act('Mark N/A', () => set('N/A')));
      if (current.length) tools.append(act('Clear', () => set([])));
    }
    if (entry.labels && column in entry.labels) {
      const box = node('label', '', 'quick-label-box');
      const input = node('input', '', 'quick-label-input');
      input.type = 'text';
      input.value = entry.labels[column];
      input.placeholder = 'Like Prelim';
      input.maxLength = 40;
      input.setAttribute('aria-label', where + ' label');
      input.oninput = () => { entry.labels[column] = input.value; touch(); refresh(); };
      box.append(caption('Label on this date'), input);
      field.append(box);
      tools.append(act('Remove label', () => { delete entry.labels[column]; if (!Object.keys(entry.labels).length) delete entry.labels; }));
    } else {
      tools.append(act('+ Label', () => { entry.labels = { ...(entry.labels ?? {}), [column]: '' }; focusNext = where + ' label'; }));
    }
    field.append(tools);
    return field;
  }

  function editPanel(year, entry, index, columns, refresh) {
    const row = node('tr', '', 'quick-editor-row');
    const cell = node('td', '', 'quick-editor-cell');
    cell.colSpan = columns.length + 1;
    const panel = node('div', '', 'quick-editor');
    const shown = entry.sport.trim() || 'this sport';

    const head = node('div', '', 'quick-editor-head');
    const nameBox = node('label', '', 'quick-name-box');
    const name = node('input', '', 'quick-sport-input');
    name.type = 'text';
    name.value = entry.sport;
    name.maxLength = 60;
    name.placeholder = 'Sport name';
    name.setAttribute('aria-label', 'Sport ' + (index + 1) + ' name');
    name.oninput = () => { entry.sport = name.value; touch(); refresh(); };
    nameBox.append(caption('Sport'), name);
    head.append(nameBox, button('Done', 'button primary quick-done', () => { openEntry = null; render(); }));
    panel.append(head);

    if (!isOneDay(entry)) {
      const play = node('div', '', 'quick-play-choice');
      play.setAttribute('role', 'group');
      play.setAttribute('aria-label', shown + ' round dates are');
      play.append(caption('Round dates are'));
      const choices = node('div', '', 'quick-years');
      for (const [value, text] of [[null, 'Not set'], ['by', 'Play by'], ['on', 'Play on']]) {
        const choice = button(text, 'button secondary', () => {
          if (value) entry.play = value; else delete entry.play;
          touch();
          render();
        });
        choice.setAttribute('aria-pressed', String(playOf(entry) === value));
        choices.append(choice);
      }
      play.append(choices, node('span', playOf(entry) ? playKinds[entry.play][1] : 'Shows under the sport’s name in the chart.', 'quick-play-hint'));
      panel.append(play);
    }

    const fields = node('div', '', 'quick-fields');
    for (const [column, label] of columns) fields.append(editField(entry, column, label, refresh));
    panel.append(fields);

    if ('note' in entry) {
      const noteBox = node('div', '', 'quick-note-box');
      const kindBox = node('label');
      const kind = node('select', '', 'quick-flag-input');
      kind.setAttribute('aria-label', shown + ' note type');
      for (const option of ['Note', 'Check', 'Tentative']) {
        const choice = node('option', option);
        choice.value = option;
        choice.selected = (entry.flag ?? 'Check') === option;
        kind.append(choice);
      }
      kind.onchange = () => { entry.flag = kind.value; touch(); };
      kindBox.append(caption('Note type'), kind);
      const textBox = node('label');
      const note = node('textarea', '', 'quick-note-input');
      note.rows = 2;
      note.maxLength = 300;
      note.value = entry.note;
      note.placeholder = 'What ADs should know';
      note.setAttribute('aria-label', shown + ' note');
      note.oninput = () => { entry.note = note.value; touch(); refresh(); };
      textBox.append(caption('Note for ADs (shows under the chart)'), note);
      noteBox.append(kindBox, textBox);
      panel.append(noteBox);
    }

    const tools = node('div', '', 'quick-editor-tools');
    if ('note' in entry) tools.append(act('Remove the note', () => { delete entry.note; delete entry.flag; }));
    else tools.append(act('Add a note', () => { entry.note = ''; entry.flag = 'Note'; focusNext = shown + ' note'; }));
    // Moving swaps with the next sport in the same table.
    const group = year.sports.map((item, at) => [item, at]).filter(([item]) => isOneDay(item) === isOneDay(entry)).map(([, at]) => at);
    const place = group.indexOf(index);
    const swap = other => { [year.sports[index], year.sports[other]] = [year.sports[other], year.sports[index]]; };
    if (place > 0) tools.append(act('Move up', () => swap(group[place - 1])));
    if (place < group.length - 1) tools.append(act('Move down', () => swap(group[place + 1])));
    if (isOneDay(entry)) {
      tools.append(act('Give it full tournament rounds', () => {
        delete entry.format;
        for (const column of ['round2', 'round3', 'semifinals']) if (entry[column] === 'N/A') entry[column] = '';
      }));
    } else {
      tools.append(act('Make it a one-day championship', () => {
        entry.format = 'one-day';
        // A bracket's first round is not a championship day: only the finals carry over.
        entry.start = entry.finals;
        Object.assign(entry, { round2: 'N/A', round3: 'N/A', semifinals: 'N/A' });
      }));
    }
    tools.append(act('Remove ' + shown, () => { year.sports.splice(index, 1); openEntry = null; }, 'quick-act is-danger'));
    panel.append(tools);
    cell.append(panel);
    row.append(cell);
    return row;
  }

  function viewRow(entry) {
    const row = node('tr', '', editing && entry === openEntry ? 'is-open' : '');
    const name = node('th');
    name.scope = 'row';
    // The sport's name, with its Play by / Play on tag centered under it.
    const label = node('span', '', 'quick-sport-label');
    const title = node('span', editing ? entry.sport.trim() || 'New sport' : entry.sport, 'quick-sport-name');
    label.append(title);
    name.append(label);
    // A * marks anything explained in the notes under the table, so every row stays the same height.
    const mark = () => { const star = node('span', '*', 'quick-mark'); star.setAttribute('aria-hidden', 'true'); return star; };
    if (entry.note) title.append(mark());
    if (playOf(entry)) label.append(node('span', playKinds[entry.play][0], 'quick-play is-' + entry.play));
    if (editing) {
      const open = entry === openEntry;
      const edit = button(open ? 'Close' : 'Edit', 'quick-edit', () => { openEntry = open ? null : entry; render(); });
      edit.setAttribute('aria-label', (open ? 'Close ' : 'Edit ') + (entry.sport.trim() || 'new sport'));
      edit.setAttribute('aria-expanded', String(open));
      name.append(edit);
    }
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
      ? 'Choose Edit beside a sport to change its dates. Save changes posts the chart to every AD at once.'
      : 'Cut-off dates and tournament rounds for each season, from the conference’s Quick Charts.' + updated, 'staff-hint'));
    if (loadState === 'failed' && mayEdit) parts.push(node('p', 'The latest saved chart could not be loaded, so this is the built-in chart. Reload the page to edit.', 'staff-hint quick-warning'));

    const pickers = node('div', '', 'quick-pickers');
    const group = (label, items, current, choose, extra = []) => {
      const set = node('div', '', 'quick-years');
      set.setAttribute('role', 'group');
      set.setAttribute('aria-label', label);
      for (const [value, text] of items) {
        const choice = button(text, 'button secondary', () => { choose(value); openEntry = null; render(); });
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
        season.years.push({ schoolYear: next, label: yearLabel(next), sports: last.sports.map(entry => blankRow(entry.sport, entry.format, playOf(entry))) });
        openEntry = null;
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
      for (const [entry, index] of entries) {
        let row = viewRow(entry);
        body.append(row);
        if (editing && entry === openEntry) {
          // Typing in the panel redraws just this sport's row, so focus stays in the box being typed in.
          const refresh = () => { const next = viewRow(entry); row.replaceWith?.(next); row = next; };
          body.append(editPanel(year, entry, index, columns, refresh));
        }
      }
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
    // A key for Play by / Play on, only when a sport in the chart uses one.
    const plays = Object.keys(playKinds).filter(kind => rounds.some(([entry]) => playOf(entry) === kind));
    if (plays.length) {
      const key = node('p', '', 'quick-play-key');
      plays.forEach((kind, at) => {
        if (at) key.append(' ');
        key.append(node('span', playKinds[kind][0], 'quick-play is-' + kind), ' ' + playKinds[kind][1].split(': ')[1]);
      });
      parts.push(key);
    }
    if (oneDay.length) parts.push(table(oneDay, oneDayColumns, 'One-day championships'));

    if (editing) {
      parts.push(button('+ Add a sport', 'button secondary quick-add-sport', () => {
        year.sports.push(blankRow(''));
        openEntry = year.sports.at(-1);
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
    reset() { editing = null; changed = false; message = null; openEntry = null; },
    editing: () => !!editing && changed,
    loaded: () => loading ?? Promise.resolve(),
  };
}
