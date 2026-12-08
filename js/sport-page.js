// Draws a sport page from data/sport-pages.js. Each tournament has its own page (sport.html?sport=…&tournament=…).
// The header band holds the switch between a sport's tournaments, the open tournament's title and sport, and the
// Live bracket and Game schedule buttons; then this season's box, schedule and bracket while a tournament is coming
// up or under way; then the latest champion in that school's colors (the winner, then the final as a scorebug, then
// its buttons), most titles and past champions. Every name is set as text, never as HTML.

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
const sportLinkLabels = { seeding: 'Seeding', bracket: 'Bracket', watch: 'Watch the final', coverage: 'Press coverage' };
// Which links each stage offers in the page, in order. A link shows only when it has an address. The bracket website
// (usually NJ.com) is the header band's Live bracket, so here the bracket is its PDF. Rules and regulations stay off
// the public pages (Greg, December 7); their PDFs remain in the Information archive.
const sportStageLinks = { before: ['bracket', 'seeding'], during: ['bracket', 'watch'], after: ['bracket', 'watch', 'coverage'] };
// A saved bracket file becomes the Bracket button.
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

// A directory school's name on these pages today: its short name when it has one (C.B.A., data/sport-pages.js),
// otherwise its directory name.
function sportTodayName(slug) {
  const short = typeof sportShortSchoolNames === 'undefined' ? null : sportShortSchoolNames[slug];
  return short ?? shoreSchools[slug]?.name ?? slug;
}

// The name as it appears in that result: an older name as printed, otherwise the school's name today.
function sportSchoolName(value) {
  const team = sportTeam(value);
  return team.slug && team.name === shoreSchools[team.slug].name ? sportTodayName(team.slug) : team.name;
}

// The name a title-count key goes by today.
function sportKeyName(key) {
  return shoreSchools[key] ? sportTodayName(key) : key;
}

// A school's logo. A school with no logo of its own (one not in the directory, such as Jackson Memorial) gets the
// Shore Conference logo, so every tile, scorebug row and banner has a mark; a directory school keeps its colors
// around it. A slot still to be decided gets nothing.
const sportConferenceLogo = 'assets/logos/shore-conference.svg';
function sportLogo(value, className = 'sport-logo') {
  const team = sportTeam(value);
  const school = sportSchool(team.slug);
  const name = team.name.trim();
  if (!school?.logo && (!name || /^(tbd|to be decided)$/i.test(name))) return null;
  const logo = sportNode('img', '', className + (school?.logo ? '' : ' is-conference'));
  logo.src = school?.logo || sportConferenceLogo;
  logo.alt = '';
  // School logos are square; the conference logo is wide (95 by 56).
  [logo.width, logo.height] = school?.logo ? [64, 64] : [95, 56];
  logo.loading = 'lazy';
  return logo;
}

// Big names with a line break allowed after each slash, so a co-op team ("Brick Township/Memorial") wraps at the
// slash on a phone instead of in the middle of a word.
function sportBreakable(text) {
  // No lookbehind in the pattern: Safari before 16.4 cannot read one, and the whole file would fail to load there.
  return String(text).split('/').flatMap((part, index, all) => index < all.length - 1 ? [part + '/', document.createElement('wbr')] : [part]);
}

// The printed name, linked to the school's page when it is in the directory, with today's name under an old one.
function sportSchoolLink(value) {
  const team = sportTeam(value);
  const wrap = sportNode('span', '', 'sport-name');
  if (!team.slug) {
    wrap.append(team.name);
    return wrap;
  }
  const link = sportNode('a', sportSchoolName(value));
  link.href = 'school.html?school=' + encodeURIComponent(team.slug);
  wrap.append(link);
  if (team.name !== shoreSchools[team.slug].name) wrap.append(sportNode('span', 'now ' + sportTodayName(team.slug), 'sport-now'));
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

// The years a school won the title, alone or shared, newest first.
function sportTitleYears(rows, key) {
  return rows.filter(row => [row.champion, row.coChampion].some(value => value && sportTeam(value).key === key))
    .map(row => String(row.season)).sort((a, b) => b.localeCompare(a));
}

// Keeps each Most titles line of years on one line: the newest years that fit, then "+9" for the rest. Runs once
// the tiles are on the page, and again when their width or the font changes.
function sportFitTitleYears(root) {
  for (const line of root.querySelectorAll('.sport-titles-line')) {
    const years = [...line.querySelectorAll('.sport-titles-year')];
    const more = line.querySelector('.sport-titles-more');
    for (const year of years) year.hidden = false;
    more.hidden = true;
    let shown = years.length;
    while (shown > 1 && line.scrollWidth > line.clientWidth) {
      shown -= 1;
      years[shown].hidden = true;
      more.textContent = '+' + (years.length - shown);
      more.hidden = false;
    }
  }
}

// One year's honors as a short line: the MVP's name, how many make the all-tournament team, or nothing.
function sportHonorsText(tournament, row) {
  if (tournament.honors === 'mvp' && row.mvp) return row.mvp;
  if (tournament.honors === 'team' && row.team?.length) return row.team.length + ' players';
  if (tournament.honors === 'individuals' && row.individuals?.length) return row.individuals.length + ' ' + sportWords(tournament).people;
  return '';
}

// The one plain line under a champion with no second team to put in a scorebug: its points, or where the team
// title was decided. A year with a runner-up or co-champion shows the scorebug instead.
function sportResultLine(tournament, row) {
  if (row.runnerUp || row.coChampion) return '';
  if (tournament.format === 'points') return row.score ? row.score + ' points' : '';
  return row.detail ? 'Team title at the ' + row.detail.toLowerCase() : '';
}

// The final as a TV scorebug: a status bar ("Final", "Final · 2OT", "Final · 5–4 PKs"), then one row per team with
// its logo on the school's color, seed, name and score, the champion in bold. Co-champions share both rows.
// Returns null when there is no second team to show (a points title alone, a title at an individual tournament).
// What a scorebug shows for a year: its status bar and each team's number (won and lost are undefined when the
// score is missing or not two numbers).
function sportScoreParts(tournament, row) {
  const shared = !row.runnerUp;
  const score = String(row.score ?? '').trim();
  // "2–1", "1–0 2OT", "0–0 (5–4 PKs)", "3–0 (25–23, 25–11, 25–15)", "4–4 tie": each team's number, then the rest.
  const [, won, lost, rest = ''] = score.match(/^(\d+)\s*[–-]\s*(\d+)\s*(.*)$/) ?? [];
  const extra = (won === undefined ? score : rest).trim().replace(/^\((.*)\)$/, '$1');
  const tie = /^tie$/i.test(extra);
  const head = tournament.format === 'points' ? (won === undefined ? 'Final standings' : 'Team points')
    : shared && !tie ? 'Co-champions' : 'Final';
  return { status: [head, tie ? 'Tie' : extra].filter(Boolean).join(' · '), won, lost, shared };
}

function sportScorebug(tournament, row) {
  const other = row.runnerUp ?? row.coChampion;
  if (!row.champion || !other) return null;
  const { status, won, lost, shared } = sportScoreParts(tournament, row);
  const bug = sportNode('div', '', 'sport-scorebug' + (won === undefined ? ' no-score' : ''));
  bug.setAttribute('role', 'group');
  bug.setAttribute('aria-label', 'Final score');
  bug.append(sportNode('p', status, 'sport-scorebug-status'));
  for (const [value, seed, points, first] of [[row.champion, row.championSeed, won, true],
    [other, shared ? null : row.runnerUpSeed, lost, false]]) {
    const winner = first || shared;
    // Only a directory school paints its square; any other team keeps a plain one (never the banner's color).
    const mark = sportNode('span', '', 'sport-scorebug-logo' + (sportTeam(value).slug ? ' is-school' : ''));
    paintSchool(mark, value);
    const logo = sportLogo(value, 'sport-logo');
    if (logo) mark.append(logo);
    const name = sportNode('span', '', 'sport-scorebug-team' + (winner ? ' is-winner' : ''));
    // The seed shows as a small number; a screen reader hears "No. 4 seed Manasquan", not a bare 4 beside the score.
    if (seed) {
      const number = sportNode('span', '', 'sport-scorebug-seed');
      number.append(sportNode('span', 'No. ', 'visually-hidden'), String(seed), sportNode('span', ' seed ', 'visually-hidden'));
      name.append(number);
    }
    name.append(sportSchoolName(value));
    bug.append(mark, name);
    if (won !== undefined) bug.append(sportNode('span', points, 'sport-scorebug-score' + (winner ? ' is-winner' : '')));
  }
  return bug;
}

// A year with a result: a team champion, or individual champions alone (a tournament with no team title).
function sportHasResult(row) {
  return Boolean(row.champion || row.individuals?.length);
}

// What a year's pop-up adds beyond the banner and the table: an honors list (all-tournament team, individual
// champions or event winners) or photos. A year without one has no pop-up; the general "Season details" pop-up only
// repeated the champion and the score (Greg, December 7).
function sportYearHasDetails(tournament, row) {
  return Boolean((tournament.honors === 'team' && row.team?.length)
    || (tournament.honors === 'individuals' && row.individuals?.length) || row.photos > 0);
}

// The button that opens a year's pop-up, named for what is in it; '' when the year has no pop-up.
function sportDetailsLabel(tournament, row) {
  if (!sportYearHasDetails(tournament, row)) return '';
  if (tournament.honors === 'team' && row.team?.length) return 'All-tournament team';
  if (tournament.honors === 'individuals' && row.individuals?.length) return sportWords(tournament).heading;
  return 'Photos';
}

// The buttons under the champion banner: the finished season's bracket PDF, watch and coverage links, then the
// latest year's honors list when it has one. Its bracket website is the header band's Live bracket.
function buildChampionLinks(tournament, rows, openYear, links) {
  const list = links ?? sportNode('ul', '', 'sport-links');
  list.classList.add('sport-champion-links');
  const latest = rows.find(row => row.champion) ?? rows.find(row => row.individuals?.length);
  const label = latest ? sportDetailsLabel(tournament, latest) : '';
  if (label) {
    const item = sportNode('li');
    const open = sportNode('button', label, 'button secondary');
    open.type = 'button';
    open.addEventListener('click', () => openYear(latest));
    item.append(open);
    list.append(item);
  }
  return list.children.length ? list : null;
}

// The winner as one unit: the logo beside the eyebrow and name, so the two always line up.
function sportChampionWho(logo, text) {
  const who = sportNode('div', '', 'sport-champion-who');
  if (logo) who.append(logo);
  who.append(text);
  return who;
}

// With no team title, the banner leads with the latest year's individual champions.
function buildIndividualsBanner(tournament, rows) {
  const latest = rows.find(row => row.individuals?.length);
  if (!latest) return null;
  const banner = sportNode('section', '', 'sport-champion');
  banner.setAttribute('aria-labelledby', 'sport-champion-name');
  const text = sportNode('div', '', 'sport-champion-text');
  const words = sportWords(tournament);
  text.append(sportNode('p', latest.season + ' ' + words.people, 'eyebrow'));
  const name = sportNode('h2', latest.individuals.length + ' ' + words.heading.toLowerCase());
  name.id = 'sport-champion-name';
  text.append(name);
  const counts = new Map();
  for (const [, , school] of latest.individuals) counts.set(sportTeam(school).key, (counts.get(sportTeam(school).key) ?? 0) + 1);
  const most = Math.max(...counts.values());
  const leaders = [...counts].filter(([, count]) => count === most).map(([key]) => sportKeyName(key));
  if (most > 1) text.append(sportNode('p', leaders.join(' and ') + ' won ' + most + ' ' + words.titles + (leaders.length > 1 ? ' each' : '')
    + ', the most of any school.', 'sport-champion-final'));
  banner.append(sportChampionWho(null, text));
  return banner;
}

// The latest champion in that school's colors: the winner first (logo, eyebrow, name), then the final as a
// scorebug. Its buttons sit under the banner (buildChampionLinks), not in it.
function buildChampionBanner(tournament, rows) {
  const latest = rows.find(row => row.champion);
  if (!latest) return buildIndividualsBanner(tournament, rows);
  const banner = sportNode('section', '', 'sport-champion');
  banner.setAttribute('aria-labelledby', 'sport-champion-name');
  paintSchool(banner, latest.champion);
  const logo = sportLogo(latest.champion, 'sport-champion-logo');
  const text = sportNode('div', '', 'sport-champion-text');
  const label = latest.season + (latest.coChampion ? ' co-champions' : ' champion');
  text.append(sportNode('p', label + (latest.championSeed ? ' · ' + sportSeed(latest.championSeed) : ''), 'eyebrow'));
  const name = sportNode('h2');
  name.append(...sportBreakable([latest.champion, latest.coChampion].filter(Boolean).map(sportSchoolName).join(' and ')));
  name.id = 'sport-champion-name';
  text.append(name);
  const team = sportTeam(latest.champion);
  if (team.slug && team.name !== shoreSchools[team.slug].name) text.append(sportNode('p', 'Now ' + sportTodayName(team.slug), 'sport-champion-honor'));
  // The final as a scorebug, beside the winner on a wide screen and under it on a narrow one; a year with no
  // second team keeps its one plain line.
  const bug = sportScorebug(tournament, latest);
  const line = bug ? '' : sportResultLine(tournament, latest);
  if (line) text.append(sportNode('p', line, 'sport-champion-final'));
  if (tournament.honors === 'mvp' && latest.mvp) text.append(sportNode('p', 'MVP: ' + latest.mvp, 'sport-champion-honor'));
  banner.append(...[sportChampionWho(logo, text), bug].filter(Boolean));
  return banner;
}

// A season's buttons in the page, all white: the header band's Live bracket is the page's main action. The bracket
// here is its PDF, which also comes from the tab's saved files for that season, so posting the PDF is enough.
function buildStageLinks(current, stage, files = []) {
  const list = sportNode('ul', '', 'sport-links');
  const sameSeason = file => String(file.version ?? file.year).slice(0, 4) === String(current.season).slice(0, 4);
  const savedBracket = () => files.find(file => sportFileIsBracket(file) && sameSeason(file))?.url;
  // A link to another website never takes over the window: js/outside-links.js shows it inside the site (an NJ.com
  // page, a YouTube video) or opens it in a new tab.
  const add = (label, href) => {
    // A button never opens a file that has been removed: an uploaded PDF must still be on the documents list.
    if (typeof uploadedDocumentExists === 'function' && !uploadedDocumentExists(href)) return;
    const item = sportNode('li');
    const link = sportNode('a', label, 'button secondary');
    link.href = href;
    item.append(link);
    list.append(item);
  };
  for (const key of sportStageLinks[stage]) {
    // The bracket can be a website (such as NJ.com), a PDF, or both. The website is in the header band.
    if (key === 'bracket') {
      for (const item of sportBracketButtons(current.links, savedBracket())) if (item.kind !== 'site') add(item.label, item.href);
      continue;
    }
    const href = current.links?.[key];
    if (href) add(sportLinkLabels[key], href);
  }
  return list.children.length ? list : null;
}

// The tournament's games on the conference calendar, which opens with its Tournament filter set to them:
// calendar.html?team=Boys+Soccer&tournament=Shore+Conference+Tournament&tournament=SCT (see js/calendar.js).
function sportCalendarHref(sport, tournament) {
  const query = new URLSearchParams({ team: sport.name });
  for (const name of new Set([tournament.name, tournament.short].filter(Boolean))) query.append('tournament', name);
  return 'calendar.html?' + query;
}

// The header band's buttons, under the sport: the season's bracket website as Live bracket, in maroon (NJ.com has
// the only live scores for now, and the page follows the winner), then the tournament's games on the calendar.
// links are the season in view's: the one entered (coming up, under way or just played), else the latest final's.
// An NJ.com bracket opens inside the site, over the page (js/outside-links.js); another website opens in a new tab.
function buildHeaderActions(sport, tournament, links) {
  const buttons = [];
  const site = sportBracketButtons(links ?? {}).find(item => item.kind === 'site');
  if (site) {
    const live = sportNode('a', site.label, 'button primary');
    live.id = 'sport-live-bracket';
    live.href = site.href;
    buttons.push(live);
  }
  // Game schedule only where the tournament plays bracket games: a meet or an individual tournament (swimming, track,
  // wrestling) has none on the calendar.
  if (tournament.format !== 'points' && tournament.honors !== 'individuals') {
    const games = sportNode('a', 'Game schedule', 'button secondary');
    games.id = 'sport-game-schedule';
    games.href = sportCalendarHref(sport, tournament);
    buttons.push(games);
  }
  return buttons;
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
  const head = sportNode('div', '', 'sport-section-head');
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

// This season's box, while the tournament is coming up or under way: dates, site, format and links, with the coach
// deadlines beside them on a wide screen. Once the final is played the champion banner's buttons take over.
function buildSeason(tournament, stage, current) {
  if (stage === 'after' || !current) return null;
  const section = sportNode('section', '', 'sport-season');
  section.setAttribute('aria-labelledby', 'sport-season-title');
  const head = sportNode('div', '', 'sport-season-head');
  const title = sportNode('h2', current.season + ' tournament');
  title.id = 'sport-season-title';
  head.append(title, sportNode('span', sportStageNames[stage], 'sport-status is-' + stage));
  section.append(head);

  const main = sportNode('div', '', 'sport-season-main');
  const facts = sportNode('dl', '', 'sport-facts');
  const fact = (term, value) => { if (value) facts.append(sportNode('dt', term), sportNode('dd', value)); };
  fact('Dates', sportDateRange(current.start, current.end));
  fact('Site', current.site);
  if (stage === 'before') fact('Seeds announced', sportDate(current.seedingDate));
  if (current.finalSite) fact('Final', current.finalSite + (current.end ? ', ' + sportDate(current.end, false) : ''));
  if (facts.children.length) main.append(facts);
  if (current.formatNote) main.append(sportNode('p', current.formatNote, 'sport-format-note'));

  const links = buildStageLinks(current, stage, tournament.files);
  if (links) main.append(links);
  section.append(main);

  // Deadlines for coaches and athletic directors, before the tournament starts.
  if (stage === 'before' && current?.keyDates?.length) {
    const box = sportNode('div', '', 'sport-key-dates');
    box.append(sportNode('h3', 'For coaches'));
    const list = sportNode('dl', '', 'sport-facts');
    for (const item of current.keyDates) {
      const value = sportNode('dd');
      value.append([sportDate(item.date), item.detail].filter(Boolean).join(', '));
      if (item.href) {
        // A form (such as a Google Form) opens inside the site or in a new tab (js/outside-links.js).
        const link = sportNode('a', item.linkText ?? 'Open');
        link.href = item.href;
        value.append(' ', link);
      }
      list.append(sportNode('dt', item.label), value);
    }
    box.append(list);
    section.append(box);
    section.classList.add('has-key-dates');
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
  const head = sportNode('div', '', 'sport-section-head');
  head.append(heading, sportNode('p', 'Since ' + first, 'doc-meta'));
  section.append(head);
  const list = sportNode('ol');
  for (const [key, titles] of counts) {
    const item = sportNode('li');
    // A quiet white tile, like a standings row: logo, name and the number of titles, then the years won, newest
    // first (Greg, December 7, 2026). The years stay on one line: those that fit, then "+9" for the rest
    // (sportFitTitleYears), so every tile keeps its size. The champion banner above is the one block in school
    // colors. A school with no logo of its own shows the conference logo.
    item.append(sportLogo(key) ?? sportNode('span', '', 'sport-logo'));
    item.append(sportNode('b', sportKeyName(key), 'sport-titles-name'));
    const number = sportNode('strong', String(titles), 'sport-titles-number');
    number.append(sportNode('span', titles === 1 ? ' title' : ' titles', 'visually-hidden'));
    item.append(number);
    const years = sportTitleYears(rows, key);
    const won = sportNode('span', '', 'sport-titles-years');
    // A screen reader hears every year; the line on screen is the shortened one.
    won.append(sportNode('span', 'Won in ' + (years.length > 1 ? years.slice(0, -1).join(', ') + ' and ' : '') + years.at(-1) + '.', 'visually-hidden'));
    const line = sportNode('span', '', 'sport-titles-line');
    line.setAttribute('aria-hidden', 'true');
    const more = sportNode('span', '', 'sport-titles-more');
    more.hidden = true;
    line.append(...years.map(year => sportNode('span', year, 'sport-titles-year')), more);
    won.append(line);
    item.append(won);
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

// The digits of a year search ("1998", or "199" for the 1990s), at most four.
function sportYearQuery(text) {
  return String(text ?? '').replace(/\D/g, '').slice(0, 4);
}

// The years a search covers, in words: "1998", or "the 1990s" for three digits. One or two digits search nothing yet.
function sportYearWords(year) {
  return year.length === 4 ? year : year.length === 3 ? 'the ' + year + '0s' : '';
}

// Past champions: sortable by season or champion, searchable by school and by year, cards on a phone. `state` keeps
// the search, sort and fold for the tournament, so a late redraw (uploaded files, published edits) does not wipe them.
function buildHistory(tournament, rows, openYear, state = {}) {
  const section = sportNode('section', '', 'sport-history');
  section.setAttribute('aria-labelledby', 'sport-history-title');
  const head = sportNode('div', '', 'sport-section-head');
  const heading = sportNode('h2', 'Past champions');
  heading.id = 'sport-history-title';
  const filters = sportNode('div', '', 'sport-filters');
  const filter = sportNode('label', '', 'sport-filter');
  filter.append(sportNode('span', 'School'));
  const select = sportNode('select');
  // Ids let the keyboard come back to the same box after a redraw (startSportPage).
  select.id = 'sport-history-school';
  select.append(new Option('All schools', ''));
  const schools = [...new Set(rows.flatMap(row => [row.champion, row.coChampion, row.runnerUp,
    ...(row.individuals ?? []).map(([, , value]) => value)]).filter(Boolean).map(value => sportTeam(value).key))]
    .sort((a, b) => sportKeyName(a).localeCompare(sportKeyName(b)));
  for (const key of schools) select.append(new Option(sportKeyName(key), key));
  if (schools.includes(state.school)) select.value = state.school;
  filter.append(select);
  // A year, or its first three digits for a decade ("199" is the 1990s). Only digits stay in the box.
  const yearFilter = sportNode('label', '', 'sport-filter sport-year-filter');
  yearFilter.append(sportNode('span', 'Year'));
  const yearInput = sportNode('input');
  yearInput.id = 'sport-history-year';
  yearInput.type = 'search';
  yearInput.inputMode = 'numeric';
  yearInput.maxLength = 4;
  yearInput.autocomplete = 'off';
  yearInput.placeholder = 'All years';
  yearInput.value = sportYearQuery(state.year);
  yearFilter.append(yearInput);
  filters.append(filter, yearFilter);
  head.append(heading, filters);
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
  let sort = columns.some(([key]) => key === state.sort?.key) ? state.sort : { key: 'season', down: true };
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
  const empty = sportNode('p', '', 'sport-empty');
  empty.hidden = true;
  // What a search found, for screen readers: always on the page, so each new message is announced.
  const status = sportNode('p', '', 'visually-hidden');
  status.setAttribute('role', 'status');
  // A long history shows its latest years first, with a button for the rest.
  const shortLength = 15;
  let expanded = Boolean(state.expanded);
  const more = sportNode('button', '', 'button secondary sport-more');
  more.type = 'button';
  more.addEventListener('click', () => { expanded = !expanded; draw(); });
  section.append(table, empty, more, status);

  function draw() {
    const school = select.value;
    const year = sportYearQuery(yearInput.value);
    Object.assign(state, { school, year, sort, expanded });
    const when = sportYearWords(year);
    const isSchool = value => Boolean(value) && sportTeam(value).key === school;
    const value = (row, key) => key === 'season' ? row.season : sportSchoolName(row[key] ?? '');
    const matching = rows.filter(row => !school || isSchool(row.champion) || isSchool(row.coChampion) || isSchool(row.runnerUp)
      || (row.individuals ?? []).some(([, , value]) => isSchool(value)))
      .filter(row => !when || String(row.season).startsWith(year))
      .sort((a, b) => (sort.down ? -1 : 1) * value(a, sort.key).localeCompare(value(b, sort.key)));
    // A search shows every year it finds; otherwise a long history folds to its latest years.
    const searching = Boolean(school || when);
    const shown = searching || expanded ? matching : matching.slice(0, shortLength);
    more.hidden = searching || matching.length <= shortLength;
    // "No finals for Howell in 2025." / "3 finals in the 1990s." A name that ends in a period (C.B.A.) ends the sentence.
    const scope = [school ? 'for ' + sportKeyName(school) : '', when ? 'in ' + when : ''].filter(Boolean).join(' ');
    const sentence = text => text.endsWith('.') ? text : text + '.';
    empty.textContent = sentence('No finals ' + (scope || 'yet'));
    status.textContent = !searching ? '' : matching.length
      ? sentence(matching.length + (matching.length === 1 ? ' final ' : ' finals ') + scope) : empty.textContent;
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
      // A year opens its pop-up only when the pop-up has a list the table does not show (individual champions,
      // event winners, an all-tournament team or photos).
      const label = sportHasResult(row) ? sportDetailsLabel(tournament, row) : '';
      if (label) {
        const open = sportNode('button', row.season, 'sport-year-button');
        open.type = 'button';
        open.setAttribute('aria-label', row.season + ' ' + label.toLowerCase());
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
  yearInput.addEventListener('input', () => {
    // A space, apostrophe or letter never takes the place of a digit ("'98", " 1998").
    const digits = sportYearQuery(yearInput.value);
    if (digits !== yearInput.value) yearInput.value = digits;
    draw();
  });
  draw();
  return section;
}

// A tournament with no results entered yet still gets a finished-looking page. Its name is already the page
// title, so the box only says what is missing, then offers the newest saved bracket as a button (white, like every
// button in the page; the header band holds the main ones).
function buildNotEntered(tournament) {
  const box = sportNode('section', '', 'sport-season sport-not-entered');
  box.setAttribute('aria-label', 'Past champions');
  box.append(sportNode('p', 'Past champions have not been entered yet.'));
  const file = (tournament.files ?? []).filter(sportFileIsBracket)
    .sort((a, b) => String(b.version ?? b.year).localeCompare(String(a.version ?? a.year)))[0];
  if (file && (typeof uploadedDocumentExists !== 'function' || uploadedDocumentExists(file.url))) {
    const list = sportNode('ul', '', 'sport-links');
    const item = sportNode('li');
    const link = sportNode('a', 'Bracket', 'button secondary');
    link.href = file.url;
    item.append(link);
    list.append(item);
    box.append(list);
  }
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
  const title = sportNode('h2');
  title.append(...sportBreakable(row.champion ? [row.champion, row.coChampion].filter(Boolean).map(sportSchoolName).join(' and ')
    : sportWords(tournament).heading));
  title.id = 'sport-year-title';
  if (row.champion) {
    text.append(title, sportNode('p', [row.coChampion ? 'Co-champions' : 'Champion', sportSeed(row.championSeed)].filter(Boolean).join(' · ')));
  } else text.append(title, sportNode('p', row.individuals.length + ' ' + sportWords(tournament).classes));
  head.append(text);

  const now = sportTeam(row.champion);
  if (now.slug && now.name !== shoreSchools[now.slug].name) text.append(sportNode('p', 'Now ' + sportTodayName(now.slug), 'doc-meta'));
  // The final as the same scorebug the banner uses; without a second team, the points stay a plain fact.
  const bug = sportScorebug(tournament, row);
  const facts = sportNode('dl', '', 'sport-facts');
  if (!bug && row.score) facts.append(sportNode('dt', tournament.format === 'points' ? 'Points' : 'Final score'), sportNode('dd', row.score));
  if (row.date) facts.append(sportNode('dt', 'Date'), sportNode('dd', sportDate(row.date)));
  if (row.detail) facts.append(sportNode('dt', 'Format'), sportNode('dd', row.detail));
  if (row.highlight) facts.append(sportNode('dt', 'Note'), sportNode('dd', row.highlight));
  if (tournament.honors === 'mvp' && row.mvp) facts.append(sportNode('dt', 'MVP'), sportNode('dd', row.mvp));
  const parts = [head, bug, facts.children.length ? facts : null].filter(Boolean);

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

  // Photos only when a year has some; an empty "No photos yet." section was noise.
  if (row.photos) {
    const grid = sportNode('ul', '', 'sport-photos');
    for (let index = 1; index <= row.photos; index++) {
      const item = sportNode('li', 'Photo ' + index);
      grid.append(item);
    }
    parts.push(sportNode('h3', 'Photos'), grid);
  }
  body.replaceChildren(...parts);
}

// The address of one tournament's page, keeping the rest of the address (the sport, the sample bar's settings).
function sportTournamentHref(key) {
  const url = new URL(location.href);
  url.searchParams.set('tournament', key);
  url.hash = '';
  return url.pathname.split('/').pop() + url.search;
}

// The switch in the header band: one equal link per tournament, each opening that tournament's own page; the open
// one is navy. Each link has an id, so a late redraw (files or staff edits arriving) puts the keyboard back on it.
function drawSportTabs(nav, sport, active) {
  nav.setAttribute('aria-label', sport.name + ' tournaments');
  nav.replaceChildren(...sport.tournaments.map(tournament => {
    const link = sportNode('a', tournament.name, 'sport-tab');
    link.href = sportTournamentHref(tournament.key);
    link.id = 'sport-tab-' + tournament.key;
    if (tournament === active) link.setAttribute('aria-current', 'page');
    return link;
  }));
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
  // The header band: the tournament switch first, then the open tournament's name, with the sport under it, when it
  // was first played (tournament.about) and its two buttons last (each tournament has its own history, bracket and
  // games).
  document.getElementById('sport-subtitle').textContent = sport.name;
  const about = document.getElementById('sport-about');

  // Visitors always see the live page. Staff add &preview=1 to the address for the sample bar, whose
  // Before, During and After buttons show each stage with any made-up sample season.
  const previewing = params.get('preview') === '1';
  let mode = previewing && sportStages.includes(params.get('stage')) ? params.get('stage') : 'live';
  const today = /^\d{4}-\d{2}-\d{2}$/.test(params.get('today') ?? '') ? params.get('today') : sportToday();
  const preview = document.getElementById('sport-preview');
  preview.hidden = !previewing;
  const dialog = document.getElementById('sport-year');
  const actions = document.getElementById('sport-actions');
  const tabs = document.getElementById('sport-tabs');
  // The switch shows only for a sport with two or more tournaments (sport.html starts it hidden).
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
  // The Past champions search, sort and fold, kept across redraws.
  const searches = new Map();

  function draw() {
    const live = mode === 'live';
    const current = live && active.current?.sample ? null : active.current ?? null;
    const stage = live ? sportLiveStage(current, today) : mode;
    for (const button of preview.querySelectorAll('[data-stage]')) {
      const on = button.dataset.stage === mode;
      button.className = 'button ' + (on ? 'dark' : 'secondary');
      button.setAttribute('aria-pressed', String(on));
    }
    document.getElementById('sport-title').textContent = active.name;
    about.textContent = active.about ?? '';
    about.hidden = !active.about;
    document.title = active.name + ' · ' + sport.name + ' | The Shore Conference';
    drawSportTabs(tabs, sport, active);
    document.getElementById('sport-preview-note').textContent = active.sampleNote ?? 'Nothing on this page is made up.';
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
    const latest = rows.find(sportHasResult);
    // The header band ends with Live bracket and Game schedule. The bracket is the entered season's (coming up,
    // under way or just played), else the latest final's.
    actions.replaceChildren(...buildHeaderActions(sport, active, current ? current.links : latest?.links));
    actions.hidden = !actions.children.length;
    // The page reads top to bottom. While a tournament is coming up or under way: this season's box, its schedule
    // and the bracket so far. Then the latest champion (the winner, then the final) with its buttons underneath,
    // leading into most titles and past champions. Once the final is played the champion comes first, and its
    // buttons are that season's bracket PDF and coverage.
    const finished = stage === 'after' ? (current?.result ? current : latest ? { season: latest.season, links: latest.links } : null) : null;
    const links = finished ? buildStageLinks(finished, 'after', active.files) : null;
    const season = buildSeason(active, stage, current);
    const lead = [buildChampionBanner(active, rows), buildChampionLinks(active, rows, open, links)].filter(Boolean);
    const champion = lead.length ? sportNode('div', '', 'sport-lead') : null;
    if (champion) champion.append(...lead);
    const bracket = stage === 'during' && active.format !== 'points' && current?.bracket ? buildMiniBracket(current) : null;
    if (!searches.has(active.key)) searches.set(active.key, {});
    const pastChampions = rows.length ? buildHistory(active, rows, open, searches.get(active.key)) : null;
    panel.replaceChildren(...[season, buildSchedule(current, stage), bracket, champion ?? (season ? null : buildNotEntered(active)),
      buildTitles(rows, active), buildRecords(active), buildIndividualStats(active, rows), pastChampions]
      .filter(Boolean));
    sportFitTitleYears(panel);
  }
  // The years under Most titles fit their tiles again when the page changes width or the site's font arrives.
  if (typeof ResizeObserver === 'function') {
    let width = 0;
    new ResizeObserver(([entry]) => {
      if (Math.round(entry.contentRect.width) === width) return;
      width = Math.round(entry.contentRect.width);
      sportFitTitleYears(panel);
    }).observe(panel);
  }
  document.fonts?.ready.then(() => sportFitTitleYears(panel));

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
  // Files uploaded by conference staff arrive after the page draws (js/document-archive.js); sort them onto their
  // tournaments and draw again, keeping the open one. The redraw replaces the switch and header buttons, so the
  // keyboard goes back to the one it was on.
  window.drawResourceLists = () => {
    const focused = document.activeElement?.id;
    // The caret too, so typing in the Year box carries on where it was.
    const caret = [document.activeElement?.selectionStart, document.activeElement?.selectionEnd];
    sport = sportPageFor(slug, shoreConferenceResources.divisionLists, shorePublicResources.tournaments, pages) ?? sport;
    // The tournament in the address can arrive late too (a Coaches Cup bracket file, a tournament staff just added).
    active = sport.tournaments.find(item => item.key === wanted) ?? sport.tournaments.find(item => item.key === active.key)
      ?? sport.tournaments[0];
    tabs.hidden = sport.tournaments.length < 2;
    draw();
    if (focused && document.activeElement === document.body) {
      const element = document.getElementById(focused);
      element?.focus();
      if (typeof caret[0] === 'number' && element?.setSelectionRange) element.setSelectionRange(...caret);
    }
  };
  draw();
  // Changes the conference office published replace the built-in history once they load.
  addEventListener('shore:sports-updated', () => window.drawResourceLists());
  if (typeof startPublicSportEdits === 'function') startPublicSportEdits();
}

if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', startSportPage);
