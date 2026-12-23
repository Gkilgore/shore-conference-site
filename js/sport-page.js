// Draws a sport page from data/sport-pages.js. Each tournament has its own page (sport.html?sport=…&tournament=…).
// The header band holds the switch between a sport's tournaments, the open tournament's title and sport, and its
// buttons: Live bracket, this season's pop-up while a tournament is coming up or under way (js/sport-season.js) and
// Game schedule. The page under it is the same in every stage: the latest champion in that school's colors (the
// winner, then the final as a scorebug, then its buttons), most titles and past champions. A tournament with
// individual champions steps through them year by year and by weight or event (js/sport-years.js). Every name is set
// as text, never as HTML.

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
// event winners (tournament.individualWords overrides any of these, and may add headingMany, the plural heading; showCount: false drops the number from links).
function sportWords(tournament) {
  return { heading: 'Individual champions', people: 'champions', title: 'title', titles: 'titles', bySchool: 'Titles by school',
    repeat: 'More than one title', classes: 'weight classes', ...tournament.individualWords };
}

// The heading for a year's honors, plural when the year has more than one and the words give a plural (golf's
// co-champions: "2026 individual champions").
function sportHeading(words, count) {
  return (count > 1 && words.headingMany ? words.headingMany : words.heading).toLowerCase();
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
    for (const [value, won] of [[row.champion, 1], [row.coChampion, 1], [row.runnerUp, 0], [row.coRunnerUp, 0]]) {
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
  // A team's points, or for golf its strokes (tournament.scoreUnit).
  if (tournament.format === 'points') return row.score ? row.score + ' ' + (tournament.scoreUnit ?? 'points') : '';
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
  const head = tournament.format === 'points' ? (won === undefined ? 'Final standings' : tournament.scoreLabel ?? 'Team points')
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
  // Two schools tied for second (golf's 2026) each get a row with the same number.
  for (const [value, seed, points, first] of [[row.champion, row.championSeed, won, true],
    [other, shared ? null : row.runnerUpSeed, lost, false], ...(row.runnerUp && row.coRunnerUp ? [[row.coRunnerUp, null, lost, false]] : [])]) {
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

// What a year's pop-up adds beyond the banner and the table: the all-tournament team, or photos. A year without one
// has no pop-up; the general "Season details" pop-up only repeated the champion and the score (Greg, December 7).
// Individual champions and event winners are on the page itself, year by year (js/sport-years.js).
function sportYearHasDetails(tournament, row) {
  return Boolean((tournament.honors === 'team' && row.team?.length) || row.photos > 0);
}

// The button that opens a year's pop-up, named for what is in it; '' when the year has no pop-up.
function sportDetailsLabel(tournament, row) {
  if (!sportYearHasDetails(tournament, row)) return '';
  if (tournament.honors === 'team' && row.team?.length) return 'All-tournament team';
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

// With no team title, the banner leads with that year's individual champions: its year, then how many.
function buildIndividualsBanner(tournament, latest) {
  if (!latest?.individuals?.length) return null;
  const banner = sportNode('section', '', 'sport-champion');
  banner.setAttribute('aria-labelledby', 'sport-champion-name');
  const text = sportNode('div', '', 'sport-champion-text');
  const words = sportWords(tournament);
  text.append(sportNode('p', String(latest.season), 'eyebrow'));
  const name = sportNode('h2', latest.individuals.length + ' ' + sportHeading(words, latest.individuals.length));
  name.id = 'sport-champion-name';
  text.append(name);
  // The school with the most titles is named under the year's champions (js/sport-years.js).
  banner.append(sportChampionWho(null, text));
  return banner;
}

// The latest champion in that school's colors: the winner first (logo, eyebrow, name), then the final as a
// scorebug. Its buttons sit under the banner (buildChampionLinks), not in it. chosen is the year in view on a page
// that steps through the years (js/sport-years.js); a year with no team title leads with its individual champions.
function buildChampionBanner(tournament, rows, chosen = null) {
  const latest = chosen ?? rows.find(row => row.champion);
  if (!latest?.champion) return buildIndividualsBanner(tournament, chosen ?? rows.find(row => row.individuals?.length));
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
// from is the sport page's own address, so the calendar can offer a Back button to it.
function sportCalendarHref(sport, tournament, from = '') {
  const query = new URLSearchParams({ team: sport.name });
  for (const name of new Set([tournament.name, tournament.short].filter(Boolean))) query.append('tournament', name);
  if (from) query.set('from', from);
  return 'calendar.html?' + query;
}

// The header band's buttons, under the sport: the season's bracket website as Live bracket, in maroon (NJ.com has
// the only live scores for now, and the page follows the winner); while a season is coming up or under way, a white
// "2027 tournament" button that opens its pop-up (js/sport-season.js); then the tournament's games on the calendar.
// links are the season in view's: the one entered (coming up, under way or just played), else the latest final's.
// An NJ.com bracket opens inside the site, over the page (js/outside-links.js); another website opens in a new tab.
// season is { label, open } while the pop-up is offered.
function buildHeaderActions(sport, tournament, links, season = null) {
  const buttons = [];
  const site = sportBracketButtons(links ?? {}).find(item => item.kind === 'site');
  if (site) {
    const live = sportNode('a', site.label, 'button primary');
    live.id = 'sport-live-bracket';
    live.href = site.href;
    buttons.push(live);
  }
  if (season) {
    const open = sportNode('button', season.label, 'button secondary');
    open.type = 'button';
    open.id = 'sport-season-open';
    open.setAttribute('aria-haspopup', 'dialog');
    open.setAttribute('aria-controls', 'sport-season');
    open.addEventListener('click', season.open);
    buttons.push(open);
  }
  // Game schedule only where the tournament plays bracket games: a meet or an individual tournament (swimming, track,
  // wrestling) has none on the calendar.
  if (tournament.format !== 'points' && tournament.honors !== 'individuals') {
    const games = sportNode('a', 'Game schedule', 'button secondary');
    games.id = 'sport-game-schedule';
    games.href = sportCalendarHref(sport, tournament, typeof location === 'undefined' ? '' : 'sport.html' + location.search);
    buttons.push(games);
  }
  return buttons;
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
  // A swimming record is a time; a gymnastics record is a score (tournament.recordMark).
  const mark = tournament.recordMark ?? 'Time';
  for (const label of ['Event', mark, 'Record holder', 'School', 'Set']) {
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
    const cells = [[mark, record.time], ['Record holder', record.holder || 'Relay team'], ['School', sportSchoolName(record.school)],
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
// yearHref(season) is the address of a year on a page that shows its individual champions (js/sport-years.js): those
// years link there instead of opening a pop-up.
function buildHistory(tournament, rows, openYear, state = {}, yearHref = null) {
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
  const schools = [...new Set(rows.flatMap(row => [row.champion, row.coChampion, row.runnerUp, row.coRunnerUp,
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
  // Golf's team total is strokes, so it names its own column (tournament.scoreLabel).
  const scoreLabel = tournament.scoreLabel ?? (tournament.format === 'points' ? 'Points' : 'Score');
  // Runner-up and score columns show once at least one year has them (a list of champions alone has neither).
  const hasChampion = rows.some(row => row.champion);
  const hasRunnerUp = rows.some(row => row.runnerUp);
  const hasScore = rows.some(row => row.score);
  const columns = [['season', 'Season'], ...(hasChampion ? [['champion', 'Champion']] : []), ...(hasRunnerUp ? [['runnerUp', 'Runner-up']] : []),
    ...(hasScore ? [['score', scoreLabel]] : [])];
  if (honorsLabel) columns.push(['honors', honorsLabel]);
  // Where each year was played (golf's course), once a year has one (tournament.siteLabel names the column).
  const siteLabel = tournament.siteLabel ?? 'Site';
  const hasSite = rows.some(row => row.site);
  if (hasSite) columns.push(['site', siteLabel]);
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
    const matching = rows.filter(row => !school || isSchool(row.champion) || isSchool(row.coChampion) || isSchool(row.runnerUp) || isSchool(row.coRunnerUp)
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
      // A year with individual champions links to that year on the page. Otherwise a year opens its pop-up only when
      // the pop-up has a list the table does not show (an all-tournament team or photos).
      const toYear = yearHref && row.individuals?.length ? yearHref(String(row.season)) : '';
      const toYearLink = (text, id) => {
        const link = sportNode('a', text, id.includes('-see-') ? 'sport-link-button' : 'sport-year-button');
        link.href = toYear;
        link.id = id;
        link.dataset.viewYear = String(row.season);
        return link;
      };
      const label = sportHasResult(row) ? sportDetailsLabel(tournament, row) : '';
      if (toYear) {
        const open = toYearLink(row.season, 'sport-history-year-' + row.season);
        open.setAttribute('aria-label', row.season + ' ' + sportWords(tournament).heading.toLowerCase());
        seasonCell.append(open);
      } else if (label) {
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
        // Two schools tied for second: the other follows, and both are marked tied.
        if (key === 'runnerUp' && row.coRunnerUp) {
          if (school && isSchool(row.coRunnerUp)) cell.classList.add('is-match');
          const second = sportNode('span', '', 'sport-co');
          second.append('and ', sportSchoolLink(row.coRunnerUp), sportNode('span', 'Tied', 'sport-now'));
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
        if (toYear) {
          // One winner that year (cross country's individual race): the link is their name, then the mark.
          const only = row.individuals?.length === 1 ? row.individuals[0] : null;
          box.append(toYearLink(only ? [only[1], only[3]].filter(Boolean).join(', ')
            : 'See the ' + (sportWords(tournament).showCount === false ? '' : count + ' ') + sportWords(tournament).people,
            'sport-history-see-' + row.season));
        } else if (tournament.honors === 'team' && row.team?.length) {
          const open = sportNode('button', 'See the team', 'sport-link-button');
          open.type = 'button';
          open.addEventListener('click', () => openYear(row));
          box.append(open);
        } else if (!hasFormat) honors.textContent = sportHonorsText(tournament, row) || '—';
        else if (!row.detail) honors.textContent = '—';
        tr.append(honors);
      }
      if (hasSite) {
        // The day it was played leads, when known ("May 21, 2026 · Georgian Court University").
        const site = sportNode('td', [row.date ? sportDate(row.date) : '', row.site].filter(Boolean).join(' · ') || '—');
        site.dataset.label = siteLabel;
        tr.append(site);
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

// One year in a pop-up: the final, the all-tournament team, and photos when there are any.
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
  } else text.append(title, sportNode('p', (row.individuals?.length ?? 0) + ' ' + sportWords(tournament).classes));
  head.append(text);

  const now = sportTeam(row.champion);
  if (now.slug && now.name !== shoreSchools[now.slug].name) text.append(sportNode('p', 'Now ' + sportTodayName(now.slug), 'doc-meta'));
  // The final as the same scorebug the banner uses; without a second team, the points stay a plain fact.
  const bug = sportScorebug(tournament, row);
  const facts = sportNode('dl', '', 'sport-facts');
  if (!bug && row.score) facts.append(sportNode('dt', tournament.scoreLabel ?? (tournament.format === 'points' ? 'Points' : 'Final score')), sportNode('dd', row.score));
  if (row.date) facts.append(sportNode('dt', 'Date'), sportNode('dd', sportDate(row.date)));
  if (row.site) facts.append(sportNode('dt', tournament.siteLabel ?? 'Site'), sportNode('dd', row.site));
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

// The address of one tournament's page, keeping the rest of the address (the sport, the sample bar's settings). The
// year and weight in view belong to the open tournament, so they are left off.
function sportTournamentHref(key) {
  const url = new URL(location.href);
  url.searchParams.set('tournament', key);
  url.searchParams.delete('year');
  url.searchParams.delete('event');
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

// The one address search engines should list for a view: the sport, its tournament unless it is the first, and an older
// year of individual champions, which has its own list. The latest year and one weight or event are the same page.
function sportPageAddress(sport, tournament, year = '', years = []) {
  const params = new URLSearchParams({ sport: sport.slug });
  if (tournament.key !== sport.tournaments[0].key) params.set('tournament', tournament.key);
  if (year && year !== years[0]) params.set('year', year);
  return 'sport.html?' + params;
}

// "Shore Conference Tournament, Boys Soccer: past champions and results from 1984 to 2026." for search engines, from
// the years that have a winner entered; a year in view names that year instead.
function sportPageDescription(sport, tournament, year = '') {
  const years = tournament.history.filter(row => row.champion || row.individuals?.some(([, name, school]) => name || school))
    .map(row => String(row.season)).sort();
  const span = year || (years[0] === years.at(-1) ? years[0] : years[0] + ' to ' + years.at(-1));
  const about = year ? ': ' + year + ' champions and results' : years.length ? ': past champions and results' + (years.length > 1 ? ' from ' : ', ') + span : '';
  return tournament.name + ', ' + sport.name + about + '. Shore Conference high school sports in New Jersey.';
}

function startSportPage() {
  const params = new URLSearchParams(location.search);
  const slug = params.get('sport') || 'boys-basketball';
  const pages = typeof shoreSportPages === 'undefined' ? {} : shoreSportPages;
  let sport = sportPageFor(slug, shoreConferenceResources.divisionLists, shorePublicResources.tournaments, pages);
  const panel = document.getElementById('sport-tournament');
  if (!sport) {
    globalThis.hidePageFromSearch?.();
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
  // On a page with individual champions (js/sport-years.js): the year and the weight or event in view, per tournament,
  // kept across redraws. The opening tournament's come from the address (&year=2019&event=106).
  const views = new Map([[active.key, { year: params.get('year') ?? '', event: params.get('event') ?? '' }]]);
  const viewOf = tournament => {
    if (!views.has(tournament.key)) views.set(tournament.key, { year: '', event: '' });
    return views.get(tournament.key);
  };
  let yearView = null;
  let eventsView = null;
  let viewChoices = { years: [], events: [] };
  const pageTitle = () => (viewOf(active).year ? viewOf(active).year + ' · ' : '') + active.name + ' · ' + sport.name + ' | The Shore Conference';
  // The browser tab's title and what search engines read, kept in step with the tournament and year in view.
  const showPageTags = () => {
    // The preview can show a made-up season.
    if (previewing) globalThis.hidePageFromSearch?.();
    else globalThis.setPageAddress?.(sportPageAddress(sport, active, viewOf(active).year, viewChoices.years));
    document.title = pageTitle();
    globalThis.setPageDescription?.(sportPageDescription(sport, active, viewOf(active).year));
  };
  // The season shown: the one entered (a made-up sample only in the preview), at the stage the date or the preview
  // button puts it.
  const seasonNow = () => {
    const live = mode === 'live';
    const current = live && active.current?.sample ? null : active.current ?? null;
    return { current, stage: live ? sportLiveStage(current, today) : mode };
  };

  // This season's pop-up (js/sport-season.js), filled each time it opens, so a late redraw never moves the keyboard
  // inside it. Closing gives the keyboard back to its button, or to the button's replacement when the header band was
  // drawn again meanwhile. Both pop-ups close on a click outside them, as Close does.
  const seasonDialog = document.getElementById('sport-season');
  let seasonOpener = null;
  function openSeason(event) {
    const { current, stage } = seasonNow();
    if (!sportSeasonShown(stage, current)) return;
    const season = buildSeasonParts(sport, active, stage, current);
    document.getElementById('sport-season-title').textContent = season.title;
    document.getElementById('sport-season-of').textContent = season.of;
    const status = document.getElementById('sport-season-status');
    status.textContent = season.status;
    status.className = 'sport-status is-' + season.stage;
    document.getElementById('sport-season-body').replaceChildren(...season.parts);
    seasonOpener = event?.currentTarget ?? null;
    seasonDialog.showModal();
  }
  seasonDialog.addEventListener('close', () => {
    if (seasonOpener && !seasonOpener.isConnected) document.getElementById('sport-season-open')?.focus();
  });
  sportCloseOnOutsideClick(seasonDialog);
  sportCloseOnOutsideClick(dialog);

  // Changes the year or weight in view. A step (an arrow or a select) replaces the address, so Back still leaves the
  // page; a jump (a card's weight or year, a year in Past champions) adds one, so Back returns to the link, which
  // gets the keyboard back (popstate below).
  function go(change, { push = false, announce = '', from = '' } = {}) {
    const view = viewOf(active);
    Object.assign(view, change);
    if (push) {
      window.history.replaceState({ ...(window.history.state ?? {}), sportFocus: from }, '', location.href);
      window.history.pushState({}, '', sportViewHref(view));
    } else window.history.replaceState(window.history.state, '', sportViewHref(view));
    showPageTags();
    yearView?.show(announce === 'years');
    eventsView?.show(announce === 'events');
    if (push) {
      const target = 'year' in change ? yearView : eventsView;
      target?.element.scrollIntoView({ block: 'start' });
      target?.pick.focus({ preventScroll: true });
    }
  }

  function draw() {
    const { current, stage } = seasonNow();
    for (const button of preview.querySelectorAll('[data-stage]')) {
      const on = button.dataset.stage === mode;
      button.className = 'button ' + (on ? 'dark' : 'secondary');
      button.setAttribute('aria-pressed', String(on));
    }
    document.getElementById('sport-title').textContent = active.name;
    about.textContent = active.about ?? '';
    about.hidden = !active.about;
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
    // The header band ends with Live bracket, the season pop-up's button (while a season is coming up or under way)
    // and Game schedule. The bracket is the entered season's (coming up, under way or just played), else the latest
    // final's.
    const season = sportSeasonShown(stage, current) ? { label: current.season + ' tournament', open: openSeason } : null;
    actions.replaceChildren(...buildHeaderActions(sport, active, current ? current.links : latest?.links, season));
    actions.hidden = !actions.children.length;

    // The page reads top to bottom, the same in every stage: the latest champion (the winner, then the final) with its
    // buttons underneath, then most titles and past champions. Once a final is played its buttons are that season's
    // bracket PDF and coverage. A page with individual champions steps through the years instead: the banner joined
    // to its Year bar, that year's champions, and after most titles, champions by weight or event.
    const view = viewOf(active);
    const individual = sportShowsYears(active, rows);
    viewChoices = individual ? { years: sportIndividualYears(rows), events: sportEventOrder(active, rows) } : { years: [], events: [] };
    Object.assign(view, sportReadView(view, viewChoices.years, viewChoices.events));
    // An address asking for a year or weight this page does not have is put right.
    const asked = new URLSearchParams(location.search);
    if ((asked.get('year') ?? '') !== view.year || (asked.get('event') ?? '') !== view.event) {
      window.history.replaceState(window.history.state, '', sportViewHref(view));
    }
    showPageTags();
    yearView = individual ? buildYearView(active, rows, view, go) : null;
    eventsView = individual ? buildByEvent(active, rows, view, go) : null;
    let lead = yearView?.element ?? null;
    if (!yearView) {
      const finished = stage === 'after' ? (current?.result ? current : latest ? { season: latest.season, links: latest.links } : null) : null;
      const links = finished ? buildStageLinks(finished, 'after', active.files) : null;
      const parts = [buildChampionBanner(active, rows), buildChampionLinks(active, rows, open, links)].filter(Boolean);
      if (parts.length) {
        lead = sportNode('div', '', 'sport-lead');
        lead.append(...parts);
      }
    }
    if (!searches.has(active.key)) searches.set(active.key, {});
    const yearHref = individual ? year => sportViewHref({ ...view, year }) : null;
    const pastChampions = rows.length ? buildHistory(active, rows, open, searches.get(active.key), yearHref) : null;
    panel.replaceChildren(...[lead ?? buildNotEntered(active), buildTitles(rows, active), buildRecords(active), eventsView?.element,
      pastChampions].filter(Boolean));
    sportFitTitleYears(panel);
  }
  // A weight's or year's link on the page (a card's label, a year in Past champions) changes the view in place;
  // Ctrl-, Cmd- or middle-click still opens that address in a new tab.
  panel.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[data-view-year], a[data-view-event]');
    if (!link || !yearView) return;
    event.preventDefault();
    go('viewYear' in link.dataset ? { year: link.dataset.viewYear } : { event: link.dataset.viewEvent }, { push: true, from: link.id });
  });
  // Back and Forward between views: the view follows the address, and the keyboard returns to the link that left it.
  addEventListener('popstate', event => {
    if (!yearView) return;
    const asked = new URLSearchParams(location.search);
    Object.assign(viewOf(active), sportReadView({ year: asked.get('year'), event: asked.get('event') }, viewChoices.years, viewChoices.events));
    showPageTags();
    yearView.show();
    eventsView.show();
    const from = event.state?.sportFocus;
    if (from) document.getElementById(from)?.focus({ preventScroll: true });
  });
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
  // An address naming a weight (a shared link) opens on it.
  if (eventsView && viewOf(active).event && performance?.getEntriesByType?.('navigation')[0]?.type === 'navigate') {
    eventsView.element.scrollIntoView({ block: 'start' });
  }
  // Changes the conference office published replace the built-in history once they load.
  addEventListener('shore:sports-updated', () => window.drawResourceLists());
  addEventListener('shore:divisions-updated', () => window.drawResourceLists());
  if (typeof startPublicDivisionEdits === 'function') startPublicDivisionEdits();
  if (typeof startPublicSportEdits === 'function') startPublicSportEdits();
}

if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', startSportPage);
