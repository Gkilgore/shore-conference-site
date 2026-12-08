// Draws a sport page from data/sport-pages.js: one page per tournament (big tabs link between them), each with the latest champion in that
// school's colors, this season (before, during or after the tournament), most titles and past champions.
// Every name is set as text, never as HTML.

const sportStages = ['before', 'during', 'after'];
const sportStageNames = { before: 'Coming up', during: 'Under way', after: 'Final played' };

// "February 6, 2027" from 2027-02-06, read as a calendar day (no time zone shift); a bare year stays a year.
function sportDate(iso, withYear = true) {
  if (!iso) return '';
  if (/^\d{4}$/.test(iso)) return iso; // Only the year is known.
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US',
    withYear ? { month: 'long', day: 'numeric', year: 'numeric' } : { month: 'long', day: 'numeric' });
}

function sportDateRange(start, end) {
  if (!start) return '';
  return end ? sportDate(start, start.slice(0, 4) !== end.slice(0, 4)) + ' to ' + sportDate(end) : sportDate(start);
}

// Where a tournament is today. Until the office enters next season (current), it stays on "after" with the
// latest final. With a season entered: before its first day, during it, and after once the final is in or the
// last day has passed. Made-up sample seasons never count here.
function sportLiveStage(current, today) {
  if (!current || current.sample || !current.start) return 'after';
  if (current.result) return 'after';
  if (today < current.start) return 'before';
  if (today <= (current.end ?? current.start)) return 'during';
  return 'after';
}

function sportToday() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}
const sportLinkLabels = { regulations: 'Rules and Regulations', seeding: 'Seeding', bracket: 'Bracket', watch: 'Watch the final',
  coverage: 'Press coverage' };
// Which links each stage offers, in order. A link shows only when it has an address. A tournament's files are opened by
// these buttons only; there is no separate list of brackets and rules.
const sportStageLinks = { before: ['regulations', 'seeding', 'bracket'], during: ['bracket', 'watch', 'regulations'],
  after: ['bracket', 'watch', 'coverage', 'regulations'] };
// A saved file's category as a button: rules files (Regulations, or Tournament regulations when uploaded) and brackets.
const sportFileIsRules = file => /regulations/i.test(file?.category ?? '');
const sportFileIsBracket = file => /^bracket$/i.test(file?.category ?? '');

// Tournament names a saved file's label (file.competition) may use, for sports with no tournaments entered yet.
const sportCompetitions = [['sct', 'Shore Conference Tournament', 'SCT'], ['coaches-cup', 'Coaches Cup', 'Coaches Cup'],
  ['kim-cole-cup', 'Kim Cole Cup', 'Kim Cole Cup']];
// Sports that crown a team champion on points rather than in a final with a score.
const sportPointsSports = /wrestling|swimming|track|cross country|golf|gymnastics/i;

// Everything one sport page shows: the entered history (data/sport-pages.js) plus the sport's saved brackets and
// rules, sorted onto their tournament's tab. Every sport in the division lists has a page, even before anything
// is entered. Returns null for a sport the conference does not list.
function sportPageFor(slug, lists, records, pages) {
  const tile = tournamentTileGroups(lists, records, pages).flatMap(group => group.tiles.map(item => ({ ...item, group: group.label })))
    .find(item => item.slug === slug);
  const entered = pages[slug];
  if (!tile && !entered) return null;
  const name = entered?.name ?? tile.label;
  const format = sportPointsSports.test(name) ? 'points' : 'final';
  const main = typeof sportDefaultTournament !== 'undefined' ? sportDefaultTournament : { key: 'sct', name: 'Shore Conference Tournament', short: 'SCT' };
  // The office's tournaments in its own order; a sport with none entered starts from the conference's main one.
  const tournaments = (entered?.tournaments ?? []).map(tournament => ({ format, ...tournament, files: [] }));
  if (!tournaments.length) tournaments.push({ ...main, format, history: [], files: [] });
  const lower = text => String(text ?? '').toLowerCase();
  // A file goes on its tournament's tab: first by its own tournament label (file.competition) matching a tab's name or
  // short name; then, for a sport with no tournaments entered, a label naming another tournament opens a tab for it
  // (a Coaches Cup bracket before any Coaches Cup results); then by the most specific tab name its title or
  // description mentions; otherwise the first tab.
  const matches = (label, words) => new RegExp('(^|[^a-z0-9])' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])').test(words);
  const labelsOf = item => [item.name, item.short].filter(Boolean).map(lower);
  // A file shared by several tournaments (competition: ['SCT', 'Coaches Cup']) goes on each of their tabs.
  const place = (file, label) => {
    const own = lower(label);
    let tab = own ? tournaments.find(item => labelsOf(item).includes(own)) : null;
    if (!tab && own && !entered && own !== lower(main.short) && own !== lower(main.name)) {
      const known = sportCompetitions.find(([, full, short]) => lower(short) === own || lower(full) === own);
      tournaments.push(tab = { key: known?.[0] ?? own.replace(/[^a-z0-9]+/g, '-'), name: known?.[1] ?? label,
        short: known?.[2] ?? label, format, history: [], files: [] });
    }
    if (!tab && !Array.isArray(file.competition)) {
      const words = lower([file.title, file.description].join(' '));
      tab = tournaments.flatMap(item => labelsOf(item).map(name => [item, name])).filter(([, name]) => matches(name, words))
        .sort((x, y) => y[1].length - x[1].length)[0]?.[0];
    }
    tab ??= tournaments[0];
    if (!tab.files.includes(file)) tab.files.push(file);
  };
  for (const file of tile?.files ?? []) {
    for (const label of Array.isArray(file.competition) ? file.competition : [file.competition]) place(file, label);
  }
  return { slug, name, season: entered?.season ?? tile.group.split(' ')[0], tournaments };
}

function sportNode(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function sportSchool(slug) {
  const school = shoreSchools[slug];
  return school ? { slug, name: school.name, color: school.color, accent: school.accent, logo: school.logo } : null;
}

// A school as written in a result: a directory slug, a printed name for a school not in the directory, or
// { school, name } for a directory school that won under an older name. key is what title counts group by.
function sportTeam(value) {
  if (value && typeof value === 'object') {
    const slug = shoreSchools[value.school] ? value.school : null;
    return { slug, name: value.name ?? sportSchool(slug)?.name ?? '', key: value.key ?? slug ?? value.name };
  }
  const slug = shoreSchools[value] ? value : null;
  return { slug, name: slug ? shoreSchools[slug].name : String(value ?? ''), key: value };
}

// What a tournament calls its individual honors. Wrestling crowns champions by weight class; swimming names
// event winners (tournament.individualWords overrides any of these; showCount: false drops the number from links).
function sportWords(tournament) {
  return { heading: 'Individual champions', people: 'champions', title: 'title', titles: 'titles', bySchool: 'Titles by school',
    repeat: 'More than one title', classes: 'weight classes', ...tournament.individualWords };
}

// "No. 3 seed" when a result records the seed, else nothing.
function sportSeed(seed) {
  return seed ? 'No. ' + seed + ' seed' : '';
}

// The name as it appears in that result.
function sportSchoolName(value) {
  return sportTeam(value).name;
}

// The name a title-count key goes by today.
function sportKeyName(key) {
  return shoreSchools[key]?.name ?? key;
}

// A school's logo, or nothing for a slot still to be decided or a school not in the directory.
function sportLogo(value, className = 'sport-logo') {
  const school = sportSchool(sportTeam(value).slug);
  if (!school?.logo) return null;
  const logo = sportNode('img', '', className);
  logo.src = school.logo;
  logo.alt = '';
  logo.width = 64;
  logo.height = 64;
  logo.loading = 'lazy';
  return logo;
}

// The printed name, linked to the school's page when it is in the directory, with today's name under an old one.
function sportSchoolLink(value) {
  const team = sportTeam(value);
  const wrap = sportNode('span', '', 'sport-name');
  if (!team.slug) {
    wrap.append(team.name);
    return wrap;
  }
  const link = sportNode('a', team.name);
  link.href = 'school.html?school=' + encodeURIComponent(team.slug);
  wrap.append(link);
  if (team.name !== shoreSchools[team.slug].name) wrap.append(sportNode('span', 'now ' + shoreSchools[team.slug].name, 'sport-now'));
  return wrap;
}

// Paints an element in a school's colors with readable text, for things that belong to that school.
function paintSchool(element, value) {
  const school = sportSchool(sportTeam(value).slug);
  if (!school) return;
  element.style.setProperty('--school-color', school.color);
  element.style.setProperty('--school-ink', readableInk(school.color));
}

// Past champions, newest first. Once this season's final is played it joins the list.
function sportHistory(tournament, stage, current) {
  const rows = tournament.history.slice();
  if (stage === 'after' && current?.result) {
    rows.unshift({ season: current.season, ...current.result, links: current.links, current: true });
  }
  return rows;
}

// Titles and finals per school, most titles first: [key, titles, finals].
function sportTitleCounts(rows) {
  const counts = new Map();
  for (const row of rows) {
    if (!row.champion) continue;
    // Co-champions (row.coChampion) each get a title.
    for (const [value, won] of [[row.champion, 1], [row.coChampion, 1], [row.runnerUp, 0]]) {
      if (!value) continue;
      const key = sportTeam(value).key;
      const [titles, finals] = counts.get(key) ?? [0, 0];
      counts.set(key, [titles + won, finals + 1]);
    }
  }
  return [...counts].map(([key, [titles, finals]]) => [key, titles, finals]).filter(([, titles]) => titles)
    .sort((a, b) => b[1] - a[1] || b[2] - a[2] || sportKeyName(a[0]).localeCompare(sportKeyName(b[0])));
}

// One year's honors as a short line: the MVP's name, how many make the all-tournament team, or nothing.
function sportHonorsText(tournament, row) {
  if (tournament.honors === 'mvp' && row.mvp) return row.mvp;
  if (tournament.honors === 'team' && row.team?.length) return row.team.length + ' players';
  if (tournament.honors === 'individuals' && row.individuals?.length) return row.individuals.length + ' ' + sportWords(tournament).people;
  return '';
}

// How a year's result reads: a final with a score, or a team title on points (the points may be missing).
function sportResultLine(tournament, row) {
  const runnerUp = (row.runnerUpSeed ? 'No. ' + row.runnerUpSeed + ' ' : '') + sportSchoolName(row.runnerUp);
  if (tournament.format === 'points') {
    if (!row.runnerUp) return row.score ? row.score + ' points' : '';
    return 'Ahead of ' + runnerUp + (row.score ? ', ' + row.score + ' points' : '');
  }
  if (!row.runnerUp) return row.detail ? 'Team title at the ' + row.detail.toLowerCase() : '';
  return 'Beat ' + runnerUp + (row.score ? ' ' + row.score : '') + ' in the ' + (row.current ? '' : row.season + ' ') + 'final';
}

// A year with a result: a team champion, or individual champions alone (a tournament with no team title).
function sportHasResult(row) {
  return Boolean(row.champion || row.individuals?.length);
}

// With no team title, the banner leads with the latest year's individual champions.
function buildIndividualsBanner(tournament, rows, openYear) {
  const latest = rows.find(row => row.individuals?.length);
  if (!latest) return null;
  const banner = sportNode('section', '', 'sport-champion');
  banner.setAttribute('aria-labelledby', 'sport-champion-name');
  const text = sportNode('div', '', 'sport-champion-text');
  const words = sportWords(tournament);
  text.append(sportNode('p', latest.season + ' ' + tournament.short + ' ' + words.people, 'eyebrow'));
  const name = sportNode('h2', latest.individuals.length + ' ' + words.heading.toLowerCase());
  name.id = 'sport-champion-name';
  text.append(name);
  const counts = new Map();
  for (const [, , school] of latest.individuals) counts.set(sportTeam(school).key, (counts.get(sportTeam(school).key) ?? 0) + 1);
  const most = Math.max(...counts.values());
  const leaders = [...counts].filter(([, count]) => count === most).map(([key]) => sportKeyName(key));
  if (most > 1) text.append(sportNode('p', leaders.join(' and ') + ' won ' + most + ' ' + words.titles + (leaders.length > 1 ? ' each' : '')
    + ', the most of any school.', 'sport-champion-final'));
  const actions = sportNode('div', '', 'actions');
  const details = sportNode('button', 'See the champions', 'button secondary');
  details.type = 'button';
  details.addEventListener('click', () => openYear(latest));
  actions.append(details);
  text.append(actions);
  banner.append(text);
  return banner;
}

function buildChampionBanner(tournament, rows, openYear) {
  const latest = rows.find(row => row.champion);
  if (!latest) return buildIndividualsBanner(tournament, rows, openYear);
  const banner = sportNode('section', '', 'sport-champion');
  banner.setAttribute('aria-labelledby', 'sport-champion-name');
  paintSchool(banner, latest.champion);
  const logo = sportLogo(latest.champion, 'sport-champion-logo');
  const text = sportNode('div', '', 'sport-champion-text');
  const label = latest.season + ' ' + tournament.short + ' champion';
  text.append(sportNode('p', label + (latest.championSeed ? ' · ' + sportSeed(latest.championSeed) : ''), 'eyebrow'));
  const name = sportNode('h2', [latest.champion, latest.coChampion].filter(Boolean).map(sportSchoolName).join(' and '));
  name.id = 'sport-champion-name';
  text.append(name);
  const team = sportTeam(latest.champion);
  if (team.slug && team.name !== shoreSchools[team.slug].name) text.append(sportNode('p', 'Now ' + shoreSchools[team.slug].name, 'sport-champion-honor'));
  const line = sportResultLine(tournament, latest);
  if (line) text.append(sportNode('p', line, 'sport-champion-final'));
  if (tournament.honors === 'mvp' && latest.mvp) text.append(sportNode('p', 'MVP: ' + latest.mvp, 'sport-champion-honor'));
  const actions = sportNode('div', '', 'actions');
  const details = sportNode('button', tournament.honors === 'team' && latest.team?.length ? 'All-tournament team'
    : tournament.honors === 'individuals' && latest.individuals?.length ? sportWords(tournament).heading : 'Season details',
    'button secondary');
  details.type = 'button';
  details.addEventListener('click', () => openYear(latest));
  actions.append(details);
  text.append(actions);
  if (logo) banner.append(logo);
  banner.append(text);
  return banner;
}

// A season's links. Regulations and Bracket also come from the tab's saved files for that season, so posting the
// PDF is enough to make its button appear.
function buildStageLinks(current, stage, files = []) {
  const list = sportNode('ul', '', 'sport-links');
  const sameSeason = file => String(file.version ?? file.year).slice(0, 4) === String(current.season).slice(0, 4);
  const saved = category => files.find(file => (category === 'Regulations' ? sportFileIsRules(file) : sportFileIsBracket(file)) && sameSeason(file))?.url;
  const add = (label, href, external) => {
    // A button never opens a file that has been removed: an uploaded PDF must still be on the documents list.
    if (typeof uploadedDocumentExists === 'function' && !uploadedDocumentExists(href)) return;
    const item = sportNode('li');
    const link = sportNode('a', label, 'button ' + (list.children.length ? 'secondary' : 'dark'));
    link.href = href;
    if (external) {
      link.target = '_blank';
      link.rel = 'noopener';
      link.append(sportNode('span', ' (opens in a new tab)', 'visually-hidden'));
    }
    item.append(link);
    list.append(item);
  };
  for (const key of sportStageLinks[stage]) {
    // The bracket can be a website (such as TrackWrestling), a PDF, or both, each with its own button.
    if (key === 'bracket') {
      for (const item of sportBracketButtons(current.links, saved('Bracket'))) add(item.label, item.href, item.external);
      continue;
    }
    const href = current.links?.[key] ?? (key === 'regulations' ? saved('Regulations') : null);
    if (href) add(sportLinkLabels[key], href, /^https?:/i.test(href));
  }
  return list.children.length ? list : null;
}

// A short bracket while games are under way, in the same framed boxes as the full bracket page.
function buildMiniBracket(current) {
  const rounds = current.bracket;
  const section = sportNode('section', '', 'sport-bracket-section');
  section.setAttribute('aria-labelledby', 'sport-bracket-title');
  const heading = sportNode('h2', 'Bracket so far');
  heading.id = 'sport-bracket-title';
  const full = sportNode('a', 'Full bracket');
  full.href = current.links?.bracket ?? 'tournament.html';
  const head = sportNode('div', '', 'sport-history-head');
  head.append(heading, full);
  section.append(head);
  const bracket = sportNode('div', '', 'tournament-bracket sport-bracket');
  for (const round of rounds) {
    const column = sportNode('section', '', 'tournament-round');
    column.append(sportNode('h3', round.round));
    const list = sportNode('ol');
    for (const game of round.games) {
      const match = sportNode('li', '', 'tournament-match');
      const played = game.top[2] !== undefined;
      for (const [slug, seed, score] of [game.top, game.bottom]) {
        const slot = sportNode('p', '', 'tournament-slot');
        const who = sportNode('span');
        who.append(seed ? seed + ' ' + sportSchoolName(slug) : 'To be decided');
        slot.append(who);
        if (played) {
          const other = slug === game.top[0] ? game.bottom[2] : game.top[2];
          const points = sportNode('span', String(score), score > other ? 'tournament-score' : '');
          slot.append(points);
        }
        match.append(slot);
      }
      if (game.when) match.append(sportNode('p', game.when, 'doc-meta'));
      list.append(match);
    }
    column.append(list);
    bracket.append(column);
  }
  section.append(bracket);
  return section;
}

// This season's box. With no next season entered, it shows the latest final and that year's links.
function buildSeason(tournament, stage, current, rows) {
  const latest = rows.find(sportHasResult);
  const season = current ?? (stage === 'after' && latest ? { season: latest.season, links: latest.links } : null);
  if (!season) return null;
  const finalRow = stage === 'after' ? (current?.result ? rows.find(row => row.current) : current ? null : latest) : null;
  const section = sportNode('section', '', 'sport-season');
  section.setAttribute('aria-labelledby', 'sport-season-title');
  const head = sportNode('div', '', 'sport-season-head');
  const title = sportNode('h2', season.season + ' ' + tournament.short);
  title.id = 'sport-season-title';
  head.append(title, sportNode('span', stage === 'after' && tournament.format === 'points' ? 'Complete' : sportStageNames[stage],
    'sport-status is-' + stage));
  section.append(head);
  // While a season with its own format note is coming up or under way, that note stands in for the general one.
  if (tournament.about && !(stage !== 'after' && current?.formatNote)) section.append(sportNode('p', tournament.about, 'sport-about'));

  const facts = sportNode('dl', '', 'sport-facts');
  const fact = (term, value) => { if (value) facts.append(sportNode('dt', term), sportNode('dd', value)); };
  if (finalRow && !finalRow.champion) {
    fact(sportWords(tournament).heading, finalRow.individuals.length + ' ' + sportWords(tournament).classes);
  } else if (finalRow && tournament.format === 'points') {
    fact('Champion', sportSchoolName(finalRow.champion));
    fact('Runner-up', finalRow.runnerUp ? sportSchoolName(finalRow.runnerUp) : '');
    fact('Points', finalRow.score);
  } else if (finalRow && !finalRow.runnerUp) {
    fact('Champion', sportSchoolName(finalRow.champion));
    fact('Format', finalRow.detail);
  } else if (finalRow && !finalRow.score) {
    fact('Final', sportSchoolName(finalRow.champion) + ' over ' + sportSchoolName(finalRow.runnerUp));
  } else if (finalRow) {
    // "2–1", "1–0 OT" or "0–0 (5–4 PKs)": each team's goals, then whatever follows (overtime, a shootout).
    const [, won, lost, rest] = finalRow.score.match(/^(\d+)–(\d+)(.*)$/) ?? [];
    fact('Final', won === undefined ? sportSchoolName(finalRow.champion) + ' over ' + sportSchoolName(finalRow.runnerUp) + ', ' + finalRow.score
      : sportSchoolName(finalRow.champion) + ' ' + won + ', ' + sportSchoolName(finalRow.runnerUp) + ' ' + lost + rest);
  }
  fact('Dates', sportDateRange(current?.start, current?.end));
  if (stage !== 'after') fact('Site', current?.site);
  if (stage === 'before') fact('Seeds announced', sportDate(current?.seedingDate));
  if (stage !== 'after' && current?.finalSite) fact('Final', current.finalSite + (current.end ? ', ' + sportDate(current.end, false) : ''));
  if (facts.children.length) section.append(facts);
  if (stage !== 'after' && current?.formatNote) section.append(sportNode('p', current.formatNote, 'sport-format-note'));

  const links = buildStageLinks(season, stage, tournament.files);
  if (links) section.append(links);

  // Deadlines for coaches and athletic directors, before the tournament starts.
  if (stage === 'before' && current?.keyDates?.length) {
    const box = sportNode('div', '', 'sport-key-dates');
    box.append(sportNode('h3', 'For coaches'));
    const list = sportNode('dl', '', 'sport-facts');
    for (const item of current.keyDates) {
      const value = sportNode('dd');
      value.append([sportDate(item.date), item.detail].filter(Boolean).join(', '));
      if (item.href) {
        const link = sportNode('a', item.linkText ?? 'Open');
        link.href = item.href;
        link.target = '_blank';
        link.rel = 'noopener';
        value.append(' ', link);
      }
      list.append(sportNode('dt', item.label), value);
    }
    box.append(list);
    section.append(box);
  }
  return section;
}

// The tournament's day-by-day schedule and its weather plan, from the regulations, until it ends.
function buildSchedule(current, stage) {
  if (stage === 'after' || !current?.schedule?.length) return null;
  const section = sportNode('section', '', 'sport-schedule');
  section.setAttribute('aria-labelledby', 'sport-schedule-title');
  const heading = sportNode('h2', 'Schedule');
  heading.id = 'sport-schedule-title';
  section.append(heading);
  const days = sportNode('div', '', 'sport-schedule-days');
  for (const day of current.schedule) {
    const box = sportNode('section', '', 'sport-schedule-day');
    box.append(sportNode('h3', day.day));
    const list = sportNode('ol');
    for (const [time, what] of day.items) {
      const item = sportNode('li');
      item.append(sportNode('strong', time), sportNode('span', what));
      list.append(item);
    }
    box.append(list);
    days.append(box);
  }
  section.append(days);
  if (current.weatherNote) section.append(sportNode('p', current.weatherNote, 'doc-meta sport-weather'));
  return section;
}

function buildTitles(rows, tournament) {
  const counts = sportTitleCounts(rows).slice(0, 5);
  if (!counts.length) return null;
  const section = sportNode('section', '', 'sport-titles');
  section.setAttribute('aria-labelledby', 'sport-titles-title');
  const heading = sportNode('h2', 'Most titles');
  heading.id = 'sport-titles-title';
  const first = rows.filter(row => row.champion).map(row => row.season.slice(0, 4)).sort()[0];
  section.append(heading, sportNode('p', 'Since ' + first, 'doc-meta'));
  const list = sportNode('ol');
  for (const [key, titles, finals] of counts) {
    const item = sportNode('li');
    paintSchool(item, key);
    const logo = sportLogo(key);
    if (logo) item.append(logo);
    const words = sportNode('span');
    words.append(sportNode('b', sportKeyName(key)));
    // Finals played only mean something once runner-ups are entered.
    if (tournament.format !== 'points' && rows.some(row => row.runnerUp)) {
      words.append(sportNode('small', finals + (finals === 1 ? ' final' : ' finals')));
    }
    item.append(sportNode('strong', String(titles)), words);
    list.append(item);
  }
  section.append(list);
  return section;
}

// All-time meet records (tournament.records): event, time, holder or relay, school, date set.
function buildRecords(tournament) {
  if (!tournament.records?.length) return null;
  const section = sportNode('section', '', 'sport-records');
  section.setAttribute('aria-labelledby', 'sport-records-title');
  const heading = sportNode('h2', 'Meet records');
  heading.id = 'sport-records-title';
  section.append(heading);
  if (tournament.recordsNote) section.append(sportNode('p', tournament.recordsNote, 'doc-meta'));
  const table = sportNode('table', '', 'sport-table sport-records-table');
  const head = sportNode('tr');
  for (const label of ['Event', 'Time', 'Record holder', 'School', 'Set']) {
    const cell = sportNode('th', label);
    cell.scope = 'col';
    head.append(cell);
  }
  const thead = sportNode('thead');
  thead.append(head);
  const tbody = sportNode('tbody');
  for (const record of tournament.records) {
    const row = sportNode('tr');
    const event = sportNode('th', record.event);
    event.scope = 'row';
    event.dataset.label = 'Event';
    const cells = [['Time', record.time], ['Record holder', record.holder || 'Relay team'], ['School', sportSchoolName(record.school)],
      ['Set', sportDate(record.date)]].map(([label, value]) => {
      const cell = sportNode('td', value);
      cell.dataset.label = label;
      return cell;
    });
    cells[0].className = 'sport-time';
    row.append(event, ...cells);
    tbody.append(row);
  }
  table.append(thead, tbody);
  section.append(table);
  return section;
}

// Individual champions across the years: titles by school, and wrestlers who won more than once.
function buildIndividualStats(tournament, rows) {
  const champions = rows.flatMap(row => (row.individuals ?? []).map(([weight, name, school]) => ({ season: row.season, weight, name, school })));
  if (!champions.length) return null;
  const section = sportNode('section', '', 'sport-individuals');
  section.setAttribute('aria-labelledby', 'sport-individuals-title');
  const words = sportWords(tournament);
  const heading = sportNode('h2', words.heading);
  heading.id = 'sport-individuals-title';
  const years = [...new Set(champions.map(item => item.season))].sort();
  section.append(heading, sportNode('p', champions.length + ' ' + words.titles + ' in ' + years.length
    + (years.length === 1 ? ' tournament, ' : ' tournaments, ') + years[0] + ' to ' + years.at(-1) + '. Each year’s '
    + words.people + ' are in its pop-up below.', 'doc-meta'));

  const bySchool = new Map();
  for (const item of champions) {
    const key = sportTeam(item.school).key;
    bySchool.set(key, (bySchool.get(key) ?? 0) + 1);
  }
  const schools = sportNode('ol', '', 'sport-count-list');
  for (const [key, count] of [...bySchool].sort((a, b) => b[1] - a[1] || sportKeyName(a[0]).localeCompare(sportKeyName(b[0])))) {
    const item = sportNode('li');
    item.append(sportNode('span', sportKeyName(key)), sportNode('strong', String(count)));
    schools.append(item);
  }

  const byWrestler = new Map();
  // A relay with no names, or several names, counts for its school but is not one person's win.
  for (const item of champions.filter(entry => entry.name && !entry.name.includes(','))) {
    const key = item.name.toLowerCase();
    byWrestler.set(key, [...(byWrestler.get(key) ?? []), item]);
  }
  const repeat = [...byWrestler.values()].filter(list => list.length > 1)
    .sort((a, b) => b.length - a.length || a[0].name.localeCompare(b[0].name));
  const wrestlers = sportNode('ul', '', 'sport-team');
  for (const list of repeat) {
    const item = sportNode('li');
    const who = sportNode('span');
    who.append(sportNode('strong', list[0].name), ' ' + [...new Set(list.map(entry => sportSchoolName(entry.school)))].join(' / '));
    item.append(who, sportNode('span', list.length + ' ' + words.titles + ': '
      + list.map(entry => entry.season + ' (' + entry.weight + ')').sort().join(', ')));
    wrestlers.append(item);
  }

  const columns = sportNode('div', '', 'sport-individual-columns');
  const left = sportNode('div');
  left.append(sportNode('h3', words.bySchool), schools);
  const right = sportNode('div');
  right.append(sportNode('h3', words.repeat), repeat.length ? wrestlers : sportNode('p', 'None yet.', 'doc-meta'));
  columns.append(left, right);
  section.append(columns);
  return section;
}

// Past champions: sortable by season or champion, filtered to one school, cards on a phone.
function buildHistory(tournament, rows, openYear) {
  const section = sportNode('section', '', 'sport-history');
  section.setAttribute('aria-labelledby', 'sport-history-title');
  const head = sportNode('div', '', 'sport-history-head');
  const heading = sportNode('h2', 'Past champions');
  heading.id = 'sport-history-title';
  const filter = sportNode('label', '', 'sport-filter');
  filter.append(sportNode('span', 'School'));
  const select = sportNode('select');
  select.append(new Option('All schools', ''));
  const schools = [...new Set(rows.flatMap(row => [row.champion, row.coChampion, row.runnerUp,
    ...(row.individuals ?? []).map(([, , value]) => value)]).filter(Boolean).map(value => sportTeam(value).key))]
    .sort((a, b) => sportKeyName(a).localeCompare(sportKeyName(b)));
  for (const key of schools) select.append(new Option(sportKeyName(key), key));
  filter.append(select);
  head.append(heading, filter);
  section.append(head);

  // The honors column shows once at least one year has an MVP or a team.
  const hasHonors = rows.some(row => sportHonorsText(tournament, row));
  // When years differ in format (row.detail), one Format column names each year's format and holds its honors
  // link, so years from before the honors were kept read as a different format, not a gap.
  const hasFormat = rows.some(row => row.detail);
  const honorsLabel = hasFormat ? 'Format'
    : hasHonors ? { mvp: 'MVP', team: 'All-tournament team', individuals: sportWords(tournament).heading }[tournament.honors] : null;
  const table = sportNode('table', '', 'sport-table');
  const scoreLabel = tournament.format === 'points' ? 'Points' : 'Score';
  // Runner-up and score columns show once at least one year has them (a list of champions alone has neither).
  const hasChampion = rows.some(row => row.champion);
  const hasRunnerUp = rows.some(row => row.runnerUp);
  const hasScore = rows.some(row => row.score);
  const columns = [['season', 'Season'], ...(hasChampion ? [['champion', 'Champion']] : []), ...(hasRunnerUp ? [['runnerUp', 'Runner-up']] : []),
    ...(hasScore ? [['score', scoreLabel]] : [])];
  if (honorsLabel) columns.push(['honors', honorsLabel]);
  const headRow = sportNode('tr');
  let sort = { key: 'season', down: true };
  const sortButtons = {};
  for (const [key, label] of columns) {
    const cell = sportNode('th');
    cell.scope = 'col';
    if (['season', 'champion', 'runnerUp'].includes(key)) {
      const button = sportNode('button', label, 'sport-sort');
      button.type = 'button';
      button.addEventListener('click', () => {
        sort = { key, down: sort.key === key ? !sort.down : key === 'season' };
        draw();
      });
      sortButtons[key] = { cell, button };
      cell.append(button);
    } else cell.textContent = label;
    headRow.append(cell);
  }
  const thead = sportNode('thead');
  thead.append(headRow);
  const tbody = sportNode('tbody');
  table.append(thead, tbody);
  const empty = sportNode('p', 'No finals for this school yet.', 'sport-empty');
  empty.hidden = true;
  // A long history shows its latest years first, with a button for the rest.
  const shortLength = 15;
  let expanded = false;
  const more = sportNode('button', '', 'button secondary sport-more');
  more.type = 'button';
  more.addEventListener('click', () => { expanded = !expanded; draw(); });
  section.append(table, empty, more);

  function draw() {
    const school = select.value;
    const isSchool = value => Boolean(value) && sportTeam(value).key === school;
    const value = (row, key) => key === 'season' ? row.season : sportSchoolName(row[key] ?? '');
    const matching = rows.filter(row => !school || isSchool(row.champion) || isSchool(row.coChampion) || isSchool(row.runnerUp)
      || (row.individuals ?? []).some(([, , value]) => isSchool(value)))
      .sort((a, b) => (sort.down ? -1 : 1) * value(a, sort.key).localeCompare(value(b, sort.key)));
    const shown = school || expanded ? matching : matching.slice(0, shortLength);
    more.hidden = Boolean(school) || matching.length <= shortLength;
    more.textContent = expanded ? 'Show fewer' : 'Show the full history, back to ' + matching.map(row => row.season.slice(0, 4)).sort()[0];
    for (const [key, { cell, button }] of Object.entries(sortButtons)) {
      if (key === sort.key) cell.setAttribute('aria-sort', sort.down ? 'descending' : 'ascending');
      else cell.removeAttribute('aria-sort');
      button.dataset.sorted = key === sort.key ? (sort.down ? 'down' : 'up') : '';
    }
    tbody.replaceChildren(...shown.map(row => {
      const tr = sportNode('tr');
      if (row.current) tr.className = 'is-current';
      const seasonCell = sportNode('th');
      seasonCell.scope = 'row';
      seasonCell.dataset.label = 'Season';
      if (sportHasResult(row)) {
        const open = sportNode('button', row.season, 'sport-year-button');
        open.type = 'button';
        open.setAttribute('aria-label', row.season + ' details');
        open.addEventListener('click', () => openYear(row));
        seasonCell.append(open);
      } else seasonCell.textContent = row.season;
      tr.append(seasonCell);
      if (!sportHasResult(row)) {
        const note = sportNode('td', row.note ?? 'Not held', 'sport-not-held');
        note.dataset.label = 'Result';
        note.colSpan = columns.length - 1;
        tr.append(note);
        return tr;
      }
      for (const key of [...(hasChampion ? ['champion'] : []), ...(hasRunnerUp ? ['runnerUp'] : [])]) {
        const cell = sportNode('td', '', key === 'champion' ? 'sport-school is-champion' : 'sport-school');
        cell.dataset.label = key === 'champion' ? 'Champion' : 'Runner-up';
        if (!row[key]) {
          cell.textContent = '—';
          tr.append(cell);
          continue;
        }
        if (school && isSchool(row[key])) cell.classList.add('is-match');
        const logo = key === 'champion' ? sportLogo(row[key]) : null;
        if (logo) cell.append(logo);
        const name = sportSchoolLink(row[key]);
        const seed = sportSeed(row[key + 'Seed']);
        if (seed) name.append(sportNode('span', seed, 'sport-now'));
        cell.append(name);
        // A shared title: the second school follows, and both are marked co-champions.
        if (key === 'champion' && row.coChampion) {
          if (school && isSchool(row.coChampion)) cell.classList.add('is-match');
          const second = sportNode('span', '', 'sport-co');
          second.append('and ', sportSchoolLink(row.coChampion), sportNode('span', 'Co-champions', 'sport-now'));
          cell.append(second);
        }
        // A short note on the year ("First title in program history"), under the champion.
        if (key === 'champion' && row.highlight) cell.append(sportNode('span', row.highlight, 'sport-now sport-highlight'));
        tr.append(cell);
      }
      if (hasScore) {
        const score = sportNode('td', row.score || '—');
        score.dataset.label = scoreLabel;
        tr.append(score);
      }
      if (honorsLabel) {
        const honors = sportNode('td', '', hasFormat ? 'sport-format' : '');
        honors.dataset.label = honorsLabel;
        // One box for the format and its link, so they stay together in the phone card's value column.
        const box = hasFormat ? sportNode('div') : honors;
        if (hasFormat) honors.append(box);
        if (hasFormat && row.detail) box.append(sportNode('span', row.detail));
        const count = row.team?.length || row.individuals?.length;
        if ((tournament.honors === 'team' && row.team?.length) || (tournament.honors === 'individuals' && row.individuals?.length)) {
          const open = sportNode('button', tournament.honors === 'team' ? 'See the team'
            : 'See the ' + (sportWords(tournament).showCount === false ? '' : count + ' ') + sportWords(tournament).people, 'sport-link-button');
          open.type = 'button';
          open.addEventListener('click', () => openYear(row));
          box.append(open);
        } else if (!hasFormat) honors.textContent = sportHonorsText(tournament, row) || '—';
        else if (!row.detail) honors.textContent = '—';
        tr.append(honors);
      }
      return tr;
    }));
    table.hidden = !shown.length;
    empty.hidden = Boolean(shown.length);
  }
  select.addEventListener('change', draw);
  draw();
  return section;
}

// This tab's saved brackets and rules, newest first.
// A tournament with no results entered yet still gets a finished-looking page.
// Its saved rules and brackets are buttons here, as in the season box: the newest of each kind.
function buildNotEntered(tournament) {
  const box = sportNode('section', '', 'sport-season sport-not-entered');
  box.append(sportNode('h2', tournament.name), sportNode('p', 'Past champions have not been entered yet.'));
  const newest = test => (tournament.files ?? []).filter(test).sort((a, b) => String(b.version ?? b.year).localeCompare(String(a.version ?? a.year)))[0];
  const list = sportNode('ul', '', 'sport-links');
  for (const [file, label] of [[newest(sportFileIsBracket), 'Bracket'], [newest(sportFileIsRules), 'Rules and Regulations']]) {
    if (!file || (typeof uploadedDocumentExists === 'function' && !uploadedDocumentExists(file.url))) continue;
    const item = sportNode('li');
    const link = sportNode('a', label, 'button ' + (list.children.length ? 'secondary' : 'dark'));
    link.href = file.url;
    item.append(link);
    list.append(item);
  }
  if (list.children.length) box.append(list);
  return box;
}

// One year in a pop-up: the final, the honors, and photos when there are any.
function fillYear(body, tournament, row) {
  const head = sportNode('div', '', 'sport-year-head');
  paintSchool(head, row.champion);
  const logo = sportLogo(row.champion, 'sport-year-logo');
  if (logo) head.append(logo);
  const text = sportNode('div');
  text.append(sportNode('p', row.season + ' ' + tournament.name, 'eyebrow'));
  const title = sportNode('h2', row.champion ? [row.champion, row.coChampion].filter(Boolean).map(sportSchoolName).join(' and ')
    : sportWords(tournament).heading);
  title.id = 'sport-year-title';
  if (row.champion) {
    text.append(title, sportNode('p', [row.coChampion ? 'Co-champions' : 'Champion', sportSeed(row.championSeed)].filter(Boolean).join(' · ')));
  } else text.append(title, sportNode('p', row.individuals.length + ' ' + sportWords(tournament).classes));
  head.append(text);

  const now = sportTeam(row.champion);
  if (now.slug && now.name !== shoreSchools[now.slug].name) text.append(sportNode('p', 'Now ' + shoreSchools[now.slug].name, 'doc-meta'));
  const facts = sportNode('dl', '', 'sport-facts');
  if (row.runnerUp) facts.append(sportNode('dt', 'Runner-up'), sportNode('dd', sportSchoolName(row.runnerUp)
    + (row.runnerUpSeed ? ' (' + sportSeed(row.runnerUpSeed) + ')' : '')));
  if (row.score) facts.append(sportNode('dt', tournament.format === 'points' ? 'Points' : 'Final score'), sportNode('dd', row.score));
  if (row.date) facts.append(sportNode('dt', 'Date'), sportNode('dd', sportDate(row.date)));
  if (row.detail) facts.append(sportNode('dt', 'Format'), sportNode('dd', row.detail));
  if (row.highlight) facts.append(sportNode('dt', 'Note'), sportNode('dd', row.highlight));
  if (tournament.honors === 'mvp' && row.mvp) facts.append(sportNode('dt', 'MVP'), sportNode('dd', row.mvp));
  const parts = [head, facts];

  if (tournament.honors === 'team' && row.team?.length) {
    parts.push(sportNode('h3', 'All-tournament team'));
    const list = sportNode('ul', '', 'sport-team');
    for (const [player, slug] of row.team) {
      const item = sportNode('li');
      item.append(sportNode('strong', player), sportNode('span', sportSchoolName(slug)));
      list.append(item);
    }
    parts.push(list);
  }

  if (tournament.honors === 'individuals' && row.individuals?.length) {
    if (row.champion) parts.push(sportNode('h3', sportWords(tournament).heading));
    const list = sportNode('ul', '', 'sport-team');
    // [event or weight, name, school], plus a time and a note such as "Meet record" where kept.
    for (const [event, player, slug, time, note] of row.individuals) {
      const item = sportNode('li');
      const who = sportNode('span');
      who.append(sportNode('strong', player ? event + ': ' + player : event));
      const where = sportNode('span', [sportSchoolName(slug), time].filter(Boolean).join(' · '));
      if (note) where.append(' ', sportNode('mark', note, 'sport-record'));
      item.append(who, where);
      list.append(item);
    }
    parts.push(list);
  }

  parts.push(sportNode('h3', 'Photos'));
  if (row.photos) {
    const grid = sportNode('ul', '', 'sport-photos');
    for (let index = 1; index <= row.photos; index++) {
      const item = sportNode('li', 'Photo ' + index);
      grid.append(item);
    }
    parts.push(grid);
  } else parts.push(sportNode('p', 'No photos yet.', 'doc-meta'));
  body.replaceChildren(...parts);
}

// The address of one tournament's page, keeping the rest of the address (the sport, the sample bar's settings).
function sportTournamentHref(key) {
  const url = new URL(location.href);
  url.searchParams.set('tournament', key);
  url.hash = '';
  return url.pathname.split('/').pop() + url.search;
}

// One big link per tournament, so visitors see at a glance that the sport has separate tournaments. Each opens
// that tournament's own page; the open one is navy. Under each name: its latest champion, or when it began.
function drawSportTabs(nav, sport, active) {
  nav.setAttribute('aria-label', sport.name + ' tournaments');
  const label = sportNode('p', sport.tournaments.length + ' tournaments', 'sport-tabs-label');
  const list = sportNode('ul', '', 'sport-tab-list');
  for (const tournament of sport.tournaments) {
    const item = sportNode('li');
    const link = sportNode('a', '', 'sport-tab');
    link.href = sportTournamentHref(tournament.key);
    if (tournament === active) link.setAttribute('aria-current', 'page');
    link.append(sportNode('span', tournament.name, 'sport-tab-name'));
    const latest = tournament.history.find(sportHasResult);
    const first = tournament.history.filter(row => row.champion).map(row => row.season.slice(0, 4)).sort()[0];
    const note = latest?.champion ? latest.season.slice(0, 4) + ' champion: ' + sportSchoolName(latest.champion)
      : first ? 'Since ' + first : tournament.short !== tournament.name ? tournament.short : '';
    if (note) link.append(sportNode('span', note, 'sport-tab-note'));
    item.append(link);
    list.append(item);
  }
  nav.replaceChildren(label, list);
}

function startSportPage() {
  const params = new URLSearchParams(location.search);
  const slug = params.get('sport') || 'boys-basketball';
  const pages = typeof shoreSportPages === 'undefined' ? {} : shoreSportPages;
  let sport = sportPageFor(slug, shoreConferenceResources.divisionLists, shorePublicResources.tournaments, pages);
  const panel = document.getElementById('sport-tournament');
  if (!sport) {
    const note = sportNode('p', 'That sport does not have a page. ');
    const back = sportNode('a', 'See all tournaments');
    back.href = 'tournaments.html';
    note.append(back);
    panel.replaceChildren(note);
    return;
  }
  document.title = sport.name + ' | The Shore Conference';
  document.getElementById('sport-title').textContent = sport.name;
  document.getElementById('sport-season-label').textContent = sport.season + ' tournaments';
  document.getElementById('sport-subtitle').textContent = sport.tournaments.map(item => item.name).join(' and ')
    + ': this season and past champions.';

  // Visitors always see the live page. Staff add &preview=1 to the address for the sample bar, whose
  // Before, During and After buttons show each stage with any made-up sample season.
  const previewing = params.get('preview') === '1';
  let mode = previewing && sportStages.includes(params.get('stage')) ? params.get('stage') : 'live';
  const today = /^\d{4}-\d{2}-\d{2}$/.test(params.get('today') ?? '') ? params.get('today') : sportToday();
  const preview = document.getElementById('sport-preview');
  preview.hidden = !previewing;
  const dialog = document.getElementById('sport-year');
  const tabs = document.getElementById('sport-tabs');
  tabs.hidden = sport.tournaments.length < 2;
  // Each tournament is its own page: sport.html?sport=boys-soccer&tournament=coaches-cup. Older links ended in
  // #coaches-cup; they open the same page and the address is rewritten to the new form.
  const wanted = params.get('tournament') ?? location.hash.slice(1);
  let active = sport.tournaments.find(item => item.key === wanted) ?? sport.tournaments[0];
  if (!params.has('tournament') && location.hash && active.key === wanted) {
    window.history.replaceState(null, '', sportTournamentHref(active.key));
  }

  const openYear = tournament => row => {
    fillYear(document.getElementById('sport-year-body'), tournament, row);
    dialog.showModal();
  };

  function draw() {
    const live = mode === 'live';
    const current = live && active.current?.sample ? null : active.current ?? null;
    const stage = live ? sportLiveStage(current, today) : mode;
    for (const button of preview.querySelectorAll('[data-stage]')) {
      const on = button.dataset.stage === mode;
      button.className = 'button ' + (on ? 'dark' : 'secondary');
      button.setAttribute('aria-pressed', String(on));
    }
    document.title = (sport.tournaments.length > 1 ? active.name + ' · ' : '') + sport.name + ' | The Shore Conference';
    drawSportTabs(tabs, sport, active);
    document.getElementById('sport-preview-note').textContent = active.sampleNote ?? 'Nothing on this tab is made up.';
    // What visitors see today, whichever preview button is on.
    const liveNote = document.getElementById('sport-live-note');
    const liveCurrent = active.current?.sample ? null : active.current ?? null;
    const latestSeason = Number(active.history.find(row => row.champion)?.season.slice(0, 4));
    liveNote.textContent = 'Visitors see today: ' + sportStageNames[sportLiveStage(liveCurrent, today)].toLowerCase()
      + (liveCurrent ? ', from the ' + liveCurrent.season + ' dates entered.'
        : latestSeason ? ', the ' + latestSeason + ' result. The ' + (latestSeason + 1) + ' tournament has not been entered yet.'
          : '. No results or dates have been entered.');

    const rows = sportHistory(active, stage, current);
    const open = openYear(active);
    const columns = sportNode('div', '', 'sport-top');
    for (const part of [buildChampionBanner(active, rows, open), buildSeason(active, stage, current, rows)]) if (part) columns.append(part);
    const top = columns.children.length ? columns : buildNotEntered(active);
    const bracket = stage === 'during' && active.format !== 'points' && current?.bracket ? buildMiniBracket(current) : null;
    const pastChampions = rows.length ? buildHistory(active, rows, open) : null;
    panel.replaceChildren(...[top, buildSchedule(current, stage), bracket, buildTitles(rows, active), buildRecords(active),
      buildIndividualStats(active, rows), pastChampions]
      .filter(Boolean));
  }

  preview.addEventListener('click', event => {
    const button = event.target.closest('[data-stage]');
    if (!button) return;
    mode = button.dataset.stage;
    const url = new URL(location.href);
    if (mode === 'live') url.searchParams.delete('stage');
    else url.searchParams.set('stage', mode);
    window.history.replaceState(null, '', url);
    draw();
  });
  // Files uploaded by conference staff arrive after the page draws (js/document-archive.js); sort them onto
  // their tabs and draw again, keeping the open tab.
  window.drawResourceLists = () => {
    sport = sportPageFor(slug, shoreConferenceResources.divisionLists, shorePublicResources.tournaments, pages) ?? sport;
    active = sport.tournaments.find(item => item.key === active.key) ?? sport.tournaments[0];
    draw();
  };
  draw();
  // Changes the conference office published replace the built-in history once they load.
  addEventListener('shore:sports-updated', () => window.drawResourceLists());
  if (typeof startPublicSportEdits === 'function') startPublicSportEdits();
}

if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', startSportPage);
