// Individual champions on a sport page (sport.html), year by year and by weight or event, for tournaments that crown
// them: wrestling by weight class, swimming by event, track once its results are entered. Greg, December 7: "look
// back year by year and see a styled version of the winners". Under the header band, the champion banner is joined
// to a Year bar (‹ 2026 ›) in one frame, and that year's champions follow as small scorebug cards; further down,
// Champions by weight (Winners by event) lists one weight's champions year by year. The address keeps the view:
// sport.html?sport=boys-wrestling&year=2019&event=106. Uses the helpers in js/sport-page.js, which loads after this
// file. Every name is set as text, never as HTML.

// A weight or event compared across years: case and spacing do not matter ("Hwt" is "hwt").
function sportEventKey(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

// An id made from a weight or event: "200 Freestyle" becomes "200-freestyle".
function sportEventId(event) {
  return sportEventKey(event).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Whether a tournament's page shows its individual champions year by year: it crowns them, and some are entered.
function sportShowsYears(tournament, rows) {
  return tournament.honors === 'individuals' && rows.some(row => row.individuals?.length);
}

// The years with individual champions, newest first: the years the Year bar steps through. A year without them (a
// dual-meet final, a year not held) stays in Past champions.
function sportIndividualYears(rows) {
  return [...new Set(rows.filter(row => row.individuals?.length).map(row => String(row.season)))];
}

// How a tournament names its individual titles: by weight (wrestling) or by event (swimming, track).
function sportEventWords(tournament) {
  const words = sportWords(tournament);
  const one = /event/i.test(words.classes) ? 'event' : 'weight';
  const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
  return { one, all: 'All ' + one + 's', label: capital(one), heading: capital(words.people) + ' by ' + one };
}

// Every weight or event entered, each spelled as in its newest year: weights by number with heavyweight last;
// events in the meet records' order, then in the order the newest years list them.
function sportEventOrder(tournament, rows) {
  const spelled = new Map();
  for (const row of rows) for (const [event] of row.individuals ?? []) {
    const key = sportEventKey(event);
    if (key && !spelled.has(key)) spelled.set(key, String(event).replace(/\s+/g, ' ').trim());
  }
  const seen = [...spelled.keys()];
  const records = (tournament.records ?? []).map(record => sportEventKey(record.event));
  const rank = sportEventWords(tournament).one === 'weight'
    ? key => (Number.isFinite(parseFloat(key)) ? parseFloat(key) : Infinity)
    : key => (records.includes(key) ? records.indexOf(key) : Infinity);
  return [...seen].sort((a, b) => (rank(a) - rank(b)) || (seen.indexOf(a) - seen.indexOf(b))).map(key => spelled.get(key));
}

// One weight's or event's champions, newest first, each with its year: [{ row, entry }].
function sportEventChampions(rows, event) {
  const key = sportEventKey(event);
  return rows.flatMap(row => (row.individuals ?? []).filter(entry => sportEventKey(entry[0]) === key).map(entry => ({ row, entry })));
}

// The view an address or a choice asks for, kept only when it exists: a year with champions, and a weight or event
// that was entered, in its own spelling. '' means the latest year, or every weight.
function sportReadView(view, years, events) {
  const year = String(view?.year ?? '');
  const key = sportEventKey(view?.event);
  return { year: years.includes(year) ? year : '', event: key ? events.find(name => sportEventKey(name) === key) ?? '' : '' };
}

// The address of a view: this page's address with year and event set or taken off. The sport, the tournament and the
// sample bar's settings stay.
function sportViewHref(view, href = location.href) {
  const url = new URL(href);
  for (const key of ['year', 'event']) {
    if (view[key]) url.searchParams.set(key, view[key]);
    else url.searchParams.delete(key);
  }
  return url.pathname.split('/').pop() + url.search + url.hash;
}

// "A and B", or "A, B and C".
function sportJoinNames(names) {
  return names.length < 3 ? names.join(' and ') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
}

// The school that won the most of a year's titles, when one won more than one: "Most titles: Howell, 3." or
// "Most titles: Howell and Brick Memorial, 2 each." Nothing for a list kept incomplete (showCount: false).
function sportMostTitles(tournament, entries) {
  const words = sportWords(tournament);
  if (words.showCount === false) return '';
  const counts = new Map();
  for (const [, , school] of entries) counts.set(sportTeam(school).key, (counts.get(sportTeam(school).key) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  if (most < 2) return '';
  const leaders = [...counts].filter(([, count]) => count === most).map(([key]) => sportKeyName(key));
  return 'Most ' + words.titles + ': ' + sportJoinNames(leaders) + ', ' + most + (leaders.length > 1 ? ' each' : '') + '.';
}

// One champion as a small scorebug: the weight or event (or the year) in the status bar, as a link to that view, with
// a tag such as "Meet record"; then the logo, the name over the school, and the time or result when kept; then the
// runner-up, when entered, in the same row form but not bold. A relay names its school first, then its swimmers.
// entry is [weight or event, name, school, mark, note, runnerUp], where runnerUp is [name, school, mark].
function sportWinnerCard(entry, { label, hidden, href, data, id, current }) {
  const [, name, school, mark, note, runnerUp] = entry;
  const runner = Array.isArray(runnerUp) && (runnerUp[0] || runnerUp[1]) ? runnerUp : null;
  const hasMark = Boolean(mark || runner?.[2]);
  const card = sportNode('li', '', 'sport-scorebug sport-winner' + (hasMark ? ' has-mark' : '') + (current ? ' is-current' : ''));
  if (current) card.setAttribute('aria-current', 'true');
  const status = sportNode('p', '', 'sport-scorebug-status');
  const link = sportNode('a', label, 'sport-winner-label');
  link.href = href;
  link.id = id;
  link.dataset[data[0]] = data[1];
  link.append(sportNode('span', hidden, 'visually-hidden'));
  status.append(link);
  if (note) status.append(sportNode('mark', note, 'sport-record'));
  card.append(status);
  const add = (who, value, time, winner) => {
    // A neutral square: the champion banner stays the one block in school colors.
    const square = sportNode('span', '', 'sport-scorebug-logo');
    const logo = value ? sportLogo(value, 'sport-logo') : null;
    if (logo) square.append(logo);
    const team = sportNode('span', '', 'sport-scorebug-team sport-winner-team' + (winner ? ' is-winner' : ''));
    if (!winner) team.append(sportNode('span', 'Runner-up: ', 'visually-hidden'));
    const schoolName = value ? sportSchoolName(value) : '';
    const relay = Boolean(who) && who.includes(',');
    // An event listed before its winner is entered (track's 2026 events) says so, in the muted style.
    const pending = !who && !schoolName;
    const [first, second] = pending ? ['Winner not entered yet', ''] : !who ? [schoolName, ''] : relay ? [schoolName, who] : [who, schoolName];
    team.append(sportNode('span', first, 'sport-winner-name' + (pending ? ' is-pending' : '')));
    if (second) team.append(sportNode('span', second, 'sport-winner-school'));
    card.append(square, team);
    if (hasMark) card.append(sportNode('span', time ?? '', 'sport-scorebug-score sport-winner-mark' + (winner ? ' is-winner' : '')));
  };
  add(name, school, mark, true);
  if (runner) add(runner[0], runner[1], runner[2], false);
  return card;
}

// ‹ select › in one frame, under a visible label. Each arrow is named for where it goes ("Show 2025"); at an end it is
// marked unavailable (aria-disabled) rather than disabled, so the keyboard stays on it. choices are [value, text] in
// the select's order; back is the step the left arrow takes through them (+1 for older years, -1 for the previous
// weight).
function sportStepper({ id, label, choices, back, ends, name, pick }) {
  const field = sportNode('div', '', 'sport-step-field');
  const caption = sportNode('label', label);
  caption.htmlFor = id + '-pick';
  const box = sportNode('div', '', 'sport-stepper');
  const values = choices.map(([value]) => value);
  const select = sportNode('select');
  select.id = id + '-pick';
  for (const [value, text] of choices) select.append(new Option(text, value));
  const arrow = (glyph, suffix, step) => {
    const button = sportNode('button', '', 'sport-step');
    button.type = 'button';
    button.id = id + '-' + suffix;
    const mark = sportNode('span', glyph);
    mark.setAttribute('aria-hidden', 'true');
    button.append(mark);
    button.addEventListener('click', () => {
      const value = values[values.indexOf(select.value) + step];
      if (value !== undefined) pick(value);
    });
    return button;
  };
  const left = arrow('‹', 'back', back);
  const right = arrow('›', 'next', -back);
  select.addEventListener('change', () => pick(select.value));
  box.append(left, select, right);
  field.append(caption, box);
  function set(value) {
    select.value = value;
    for (const [button, step, end] of [[left, back, ends[0]], [right, -back, ends[1]]]) {
      const goes = values[values.indexOf(value) + step];
      if (goes === undefined) button.setAttribute('aria-disabled', 'true');
      else button.removeAttribute('aria-disabled');
      button.setAttribute('aria-label', goes === undefined ? end : 'Show ' + name(goes));
    }
  }
  return { field, select, left, right, set };
}

// The year view, in place of the champion banner and its buttons: the banner for the year in view joined to the Year
// bar, that year's buttons (bracket PDF, video, coverage), then its champions as cards. Stepping changes the parts in
// place, so the keyboard stays on the arrow or the select. go(change, options) changes the view (startSportPage).
function buildYearView(tournament, rows, view, go) {
  const years = sportIndividualYears(rows);
  const events = sportEventOrder(tournament, rows);
  const words = sportWords(tournament);
  const element = sportNode('div', '', 'sport-lead sport-years');
  element.id = 'sport-years';
  const card = sportNode('div', '', 'sport-years-card');
  const bar = sportNode('div', '', 'sport-years-bar');
  const stepper = sportStepper({ id: 'sport-years', label: 'Year', choices: years.map(year => [year, year]), back: 1,
    ends: ['Show older year', 'Show newer year'], name: year => year, pick: year => go({ year }, { announce: 'years' }) });
  const date = sportNode('p', '', 'sport-years-date');
  bar.append(stepper.field, date);
  const links = sportNode('div', '', 'sport-years-links');
  const winners = sportNode('section', '', 'sport-winners');
  winners.id = 'sport-winners';
  winners.setAttribute('aria-labelledby', 'sport-winners-title');
  const head = sportNode('div', '', 'sport-section-head');
  const titles = sportNode('div');
  const heading = sportNode('h2');
  heading.id = 'sport-winners-title';
  const meta = sportNode('p', '', 'doc-meta');
  titles.append(heading, meta);
  head.append(titles);
  const grid = sportNode('ol', '', 'sport-winner-grid');
  winners.append(head, grid);
  const status = sportNode('p', '', 'visually-hidden');
  status.setAttribute('role', 'status');
  status.id = 'sport-years-status';
  let banner = null;
  element.append(card, links, winners, status);

  function show(announce = false) {
    const year = view.year || years[0];
    const row = rows.find(item => String(item.season) === year && item.individuals?.length);
    const next = buildChampionBanner(tournament, rows, row);
    if (banner) banner.replaceWith(next);
    else card.append(next, bar);
    banner = next;
    stepper.set(year);
    date.textContent = row.date ? sportDate(row.date) : '';
    date.hidden = !row.date;
    const buttons = buildStageLinks({ season: row.season, links: row.links }, 'after', tournament.files);
    links.replaceChildren(...(buttons ? [buttons] : []));
    links.hidden = !buttons;
    heading.textContent = row.season + ' ' + sportHeading(words, row.individuals.length);
    meta.textContent = sportMostTitles(tournament, row.individuals);
    meta.hidden = !meta.textContent;
    const chosen = sportEventKey(view.event);
    grid.replaceChildren(...row.individuals.map(entry => {
      const event = events.find(item => sportEventKey(item) === sportEventKey(entry[0])) ?? entry[0];
      return sportWinnerCard(entry, { label: String(entry[0]), hidden: ' ' + words.people + ', every year',
        href: sportViewHref({ year: view.year, event }), data: ['viewEvent', event], id: 'sport-winner-' + sportEventId(event),
        current: Boolean(chosen) && sportEventKey(entry[0]) === chosen });
    }));
    if (announce) {
      const who = row.champion ? [row.champion, row.coChampion].filter(Boolean).map(sportSchoolName).join(' and ')
        : row.individuals.length + ' ' + sportHeading(words, row.individuals.length);
      status.textContent = row.season + ': ' + who + (who.endsWith('.') ? '' : '.');
    }
  }
  show();
  return { element, show, pick: stepper.select };
}

// Champions by weight (Winners by event), after Most titles: every weight at first (titles by school, and wrestlers
// with more than one title), or one weight's champions year by year as cards, the year in view marked navy.
function buildByEvent(tournament, rows, view, go) {
  const words = sportWords(tournament);
  const kind = sportEventWords(tournament);
  const years = sportIndividualYears(rows);
  const events = sportEventOrder(tournament, rows);
  // A tournament marked singleEvent (golf): no event picker, and the section is simply the individual champions
  // ("Individual champions"), always showing titles by school and repeat winners.
  const single = tournament.singleEvent === true;
  const section = sportNode('section', '', 'sport-events');
  section.id = 'sport-events';
  section.setAttribute('aria-labelledby', 'sport-events-title');
  const head = sportNode('div', '', 'sport-section-head');
  const titles = sportNode('div');
  const plural = words.headingMany ?? (/s$/.test(words.heading) ? words.heading : words.heading + 's');
  const heading = sportNode('h2', single ? plural : kind.heading);
  heading.id = 'sport-events-title';
  const meta = sportNode('p', '', 'doc-meta');
  titles.append(heading, meta);
  const stepper = sportStepper({ id: 'sport-events', label: kind.label, choices: [['', kind.all], ...events.map(event => [event, event])],
    back: -1, ends: ['Show previous ' + kind.one, 'Show next ' + kind.one], name: event => event || kind.all.toLowerCase(),
    pick: event => go({ event }, { announce: 'events' }) });
  head.append(titles, ...(single ? [] : [stepper.field]));
  const body = sportNode('div', '', 'sport-events-body');
  const status = sportNode('p', '', 'visually-hidden');
  status.setAttribute('role', 'status');
  status.id = 'sport-events-status';
  section.append(head, body, status);
  const range = list => list.length ? (list.at(-1) === list[0] ? list[0] : list.at(-1) + ' to ' + list[0]) : '';

  function show(announce = false) {
    stepper.set(view.event);
    if (!view.event || single) {
      const champions = rows.flatMap(row => (row.individuals ?? []).map(([event, name, school]) => ({ season: String(row.season), event, name, school })));
      meta.textContent = words.showCount === false ? years.length + (years.length === 1 ? ' tournament, ' : ' tournaments, ') + range(years) + '.'
        : champions.length + ' ' + words.titles + ' in ' + years.length + (years.length === 1 ? ' tournament, ' : ' tournaments, ') + range(years) + '.';
      body.replaceChildren(sportEventSummary(words, champions, single));
    } else {
      const champions = sportEventChampions(rows, view.event);
      const seasons = champions.map(({ row }) => String(row.season));
      const people = champions.length === 1 ? words.people.replace(/s$/, '') : words.people;
      meta.textContent = words.showCount === false ? 'Known ' + words.people + ', ' + range(seasons) + '.'
        : champions.length + ' ' + people + ', ' + range(seasons) + '.';
      const parts = [];
      const record = (tournament.records ?? []).find(item => sportEventKey(item.event) === sportEventKey(view.event));
      if (record) {
        const holder = String(record.holder ?? '').includes(',') ? '' : record.holder;
        parts.push(sportNode('p', 'Meet record: ' + [record.time, holder, sportSchoolName(record.school), String(record.date ?? '').slice(0, 4)]
          .filter(Boolean).join(', ') + '.', 'sport-events-record'));
      }
      const inView = view.year || years[0];
      const grid = sportNode('ol', '', 'sport-winner-grid');
      grid.append(...champions.map(({ row, entry }) => sportWinnerCard(entry, { label: String(row.season),
        hidden: ' ' + words.people + ', every ' + kind.one, href: sportViewHref({ year: String(row.season), event: view.event }),
        data: ['viewYear', String(row.season)], id: 'sport-winner-year-' + row.season, current: String(row.season) === inView })));
      parts.push(grid);
      body.replaceChildren(...parts);
    }
    if (announce) status.textContent = (single ? plural : view.event || kind.all) + ': ' + meta.textContent;
  }
  show();
  return { element: section, show, pick: stepper.select };
}

// Every weight at once: titles by school, and the people who won more than one title.
function sportEventSummary(words, champions, single = false) {
  const bySchool = new Map();
  for (const item of champions.filter(entry => entry.school)) bySchool.set(sportTeam(item.school).key, (bySchool.get(sportTeam(item.school).key) ?? 0) + 1);
  const schools = sportNode('ol', '', 'sport-count-list');
  for (const [key, count] of [...bySchool].sort((a, b) => b[1] - a[1] || sportKeyName(a[0]).localeCompare(sportKeyName(b[0])))) {
    const item = sportNode('li');
    item.append(sportNode('span', sportKeyName(key)), sportNode('strong', String(count)));
    schools.append(item);
  }
  const byPerson = new Map();
  // A relay with no names, or several names, counts for its school but is not one person's win.
  for (const item of champions.filter(entry => entry.name && !entry.name.includes(','))) {
    const key = item.name.toLowerCase();
    byPerson.set(key, [...(byPerson.get(key) ?? []), item]);
  }
  const repeat = [...byPerson.values()].filter(list => list.length > 1)
    .sort((a, b) => b.length - a.length || a[0].name.localeCompare(b[0].name));
  const people = sportNode('ul', '', 'sport-team');
  for (const list of repeat) {
    const item = sportNode('li');
    const who = sportNode('span');
    who.append(sportNode('strong', list[0].name), ' ' + [...new Set(list.map(entry => sportSchoolName(entry.school)))].join(' / '));
    item.append(who, sportNode('span', list.length + ' ' + words.titles + ': '
      + list.map(entry => single ? entry.season : entry.season + ' (' + entry.event + ')').sort().join(', ')));
    people.append(item);
  }
  const columns = sportNode('div', '', 'sport-individual-columns');
  const left = sportNode('div');
  left.append(sportNode('h3', words.bySchool), schools.children.length ? schools : sportNode('p', 'None yet.', 'doc-meta'));
  const right = sportNode('div');
  right.append(sportNode('h3', words.repeat), repeat.length ? people : sportNode('p', 'None yet.', 'doc-meta'));
  columns.append(left, right);
  return columns;
}
