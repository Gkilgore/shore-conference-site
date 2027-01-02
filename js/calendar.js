// Configures the shared calendar and updates its events when filters change.

// The Scrimmage tag shown beside a scrimmage everywhere games are listed. Regular games get none.
function isScrimmage(game) {
  return (game?.game_type ?? game?.extendedProps?.game_type ?? game?.extendedProps?.game?.game_type) === 'Scrimmage';
}
// "@ Holmdel (with Marlboro & Wall)" becomes "@ Holmdel" and a small "with Marlboro & Wall" line below it.
function splitWithTeams(element) {
  const found = element.textContent.match(/^(.*\S) \(with (.+)\)$/);
  if (!found) return;
  const line = document.createElement('small');
  line.className = 'game-with';
  line.textContent = 'with ' + found[2];
  element.replaceChildren(found[1], line);
}
function createScrimmageTag() {
  const tag = document.createElement('span');
  tag.className = 'scrimmage-tag';
  tag.textContent = 'Scrimmage';
  return tag;
}
// The Divisional tag: a game posted from the conference's divisional schedule, in lists and the game pop-up.
function isDivisional(game) {
  return Boolean(game?.divisional ?? game?.extendedProps?.divisional ?? game?.extendedProps?.game?.divisional);
}
// What the tag means, for its hover text and the pop-up: these games count toward the division title.
const divisionalMeaning = 'Counts toward the division title';
function createDivisionalTag() {
  const tag = document.createElement('span');
  tag.className = 'divisional-tag';
  tag.textContent = 'Divisional';
  tag.title = 'Divisional game: ' + divisionalMeaning.toLowerCase();
  return tag;
}


// Phones (including landscape and "desktop site" mode) and small tablets start in the list view.
// Rotating or resizing across that size switches between the list and the month grid.
const listViewQuery = matchMedia('(max-width: 768px), (pointer: coarse) and (max-width: 1000px)');
// Wider than a phone: the conference List view's title is the year alone, since its date rows name the month.
const wideScreen = matchMedia('(min-width: 641px)');
const monthYearTitle = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const conferenceDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' });

function preferredCalendarView() {
  return listViewQuery.matches ? 'listMonth' : 'dayGridMonth';
}

function followPreferredView(calendar) {
  const update = () => calendar.changeView(preferredCalendarView());
  listViewQuery.addEventListener('change', update);
  return () => listViewQuery.removeEventListener('change', update);
}

// Squares and the game pop-up are narrow, so levels and genders are shortened: "(B) F Football", "(G) JV Soccer".
const shortLevel = level => ({ Varsity: 'V', Freshman: 'F' })[level] ?? level;
const shortGender = gender => ({ Boys: '(B)', Girls: '(G)', Coed: '(C)', 'Boys & Girls': '(B/G)' })[gender] ?? gender;
// A combined "Boys & Girls" entry belongs to both teams, so a Boys or a Girls filter keeps it.
const calendarGenderMatches = (game, gender) => !gender || game.gender === gender || Boolean(game.genders?.includes(gender));
// List rows, Next games and the pop-up name the team on one line ("Girls Frsh Soccer") and the matchup
// ("@ Colts Neck") on the next. Levels read Varsity, JV and Frsh.
const displaySport = ({ gender, sport } = {}) =>
  gender && sport?.toLowerCase().startsWith(gender.toLowerCase() + ' ')
    ? sport.slice(gender.length + 1) : sport;
const cardTeam = ({ gender, level, sport } = {}) =>
  [gender, ({ Freshman: 'Frsh' })[level] ?? level, displaySport({ gender, sport })].filter(Boolean).join(' ');
function matchupParts(text) {
  const format = text.match(/\s*\/\s*(VS\/JV\s+\d+\s+quarters?)\s*$/i);
  let matchup = (format ? text.slice(0, format.index) : text).trim();
  const away = matchup.match(/^(?:at|@)\s+/i);
  const home = matchup.match(/^vs\.?\s+/i);
  if (away) matchup = '@ ' + matchup.slice(away[0].length).replace(/^(?:at|@)\s+/i, '').trim();
  else if (home) matchup = 'vs. ' + matchup.slice(home[0].length).replace(/^vs\.?\s+/i, '').trim();
  return { matchup };
}
function splitTeamTitle(title, details = {}) {
  const team = [details.gender, details.level, details.sport].filter(Boolean).join(' ');
  const at = team ? title.indexOf(team) : -1;
  if (at < 0) return { team: '', matchup: title };
  return { team: (title.slice(0, at) + cardTeam(details)).trim(),
    matchup: matchupParts(title.slice(at + team.length).replace(/^\s*·?\s*/, '')).matchup };
}
// "Tuesday, December 8th, 2026" for a List day heading (month counts from 0, as FullCalendar passes it).
function listDayHeading(year, month, day) {
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(Date.UTC(year, month, day)).getUTCDay()];
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[day % 10] ?? 'th';
  return weekday + ', ' + months[month] + ' ' + day + suffix + ', ' + year;
}
function cardTeamLine(team) {
  const line = document.createElement('span');
  line.className = 'game-card-sport';
  line.textContent = team;
  return line;
}

// A school's own game, home or away (not a "moved" note).
function isHomeAway(event) {
  return ['Home', 'Away'].includes(event.extendedProps.home_away);
}

// The tournament a sport page's Game schedule button asks for, from the address:
// calendar.html?team=Boys+Soccer&tournament=Shore+Conference+Tournament&tournament=SCT (its name, then its short
// name). label names it in the Tournament filter; sentence in the note when none of its games are posted.
// The words show on the calendar, so only plain names are used: letters, digits, spaces and . & ' ( ) -, 60
// characters at most, and nothing that reads as a web address. Anything else is ignored.
function calendarTournamentRequest(search) {
  const params = new URLSearchParams(search);
  const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();
  const plain = text => /^[\p{L}\d .&'’()-]{1,60}$/u.test(text) && !/[\p{L}\d]\.\p{L}{2,}/u.test(text);
  const names = [...new Set(params.getAll('tournament').map(clean).filter(plain))].slice(0, 4);
  const team = clean(params.get('team'));
  if (!names.length || (team && !plain(team))) return null;
  const gender = team.match(/^(boys|girls|coed)\b/i)?.[1] ?? '';
  return { names, gender, sport: team.slice(gender.length).trim(),
    label: [team, names[0]].filter(Boolean).join(' · '), sentence: [team, names[0]].filter(Boolean).join(' ') };
}

// The sport page a Game schedule button came from (calendar.html?…&from=sport.html%3Fsport%3Dboys-soccer), for the
// hero's Back button. Only a sport page address is used, so the link can never lead off the site.
function calendarBackAddress(search) {
  const from = new URLSearchParams(search).get('from') ?? '';
  return /^sport\.html\?[\w%=&+.-]{1,200}$/.test(from) ? from : null;
}

// The hero's status line for a tournament: its next game, its last one once it is over, or none posted yet.
function calendarTournamentStatus(events, request, today) {
  const days = events.filter(game => calendarGameInTournament(game, request)).map(game => game.start.slice(0, 10)).sort();
  if (!days.length) return 'No games are posted yet.';
  const day = text => new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    .format(new Date(text + 'T12:00'));
  const next = days.find(date => date >= today);
  return next ? 'Next game: ' + day(next) + '.' : 'Last game: ' + day(days.at(-1)) + '.';
}

// Opened from a sport page, the calendar's hero is the tournament's: the team over the tournament's name, its status
// line, and a Back button to the sport page first among the buttons.
function showTournamentHero(events, request) {
  const hero = document.querySelector('.intro .wrap');
  if (!hero) return;
  const team = request.label.includes(' · ') ? request.label.split(' · ')[0] : '';
  const title = hero.querySelector('h1');
  title.textContent = request.names[0];
  if (team) {
    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow intro-eyebrow';
    eyebrow.textContent = team + ' · Game schedule';
    title.before(eyebrow);
  }
  document.title = [team, request.names[0], 'Game schedule'].filter(Boolean).join(' ') + ' | The Shore Conference';
  const status = document.createElement('p');
  status.className = 'intro-status';
  status.textContent = calendarTournamentStatus(events, request, conferenceDay.format(new Date()));
  title.after(status);
  const backAddress = calendarBackAddress(location.search);
  const actions = hero.querySelector('.actions');
  if (backAddress && actions) {
    const back = document.createElement('a');
    back.className = 'button secondary';
    back.id = 'calendar-back';
    back.href = backAddress;
    back.textContent = team ? 'Back to ' + team : 'Back to tournament';
    // On phones the buttons float; Subscribe and its close button share one pill, and Back is its own pill.
    const pill = document.createElement('div');
    pill.className = 'subscribe-pill';
    pill.append(...actions.children);
    actions.append(back, pill);
  }
}

// A game is in that tournament when it is a bracket game (it has a tournament_name) for the same sport and team, and
// its bracket's name holds the tournament's name or short name as whole words: "Boys Soccer SCT" is in the SCT.
function calendarGameInTournament(game, request) {
  const words = text => ' ' + String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const bracket = words(game.tournament_name);
  if (!request || !bracket.trim() || !request.names.some(name => bracket.includes(words(name)))) return false;
  // "Boys Soccer" and "Soccer" are the same sport, as js/public-calendar.js sportKey reads them.
  const sport = text => words(text).replace(/^ (boys|girls|coed) /, ' ');
  if (request.sport && sport(game.sport) !== sport(request.sport)) return false;
  const gender = game.gender || String(game.sport ?? '').match(/^(boys|girls|coed)\b/i)?.[1] || '';
  return !request.gender || gender.toLowerCase() === request.gender.toLowerCase();
}

// The day the calendar opens on for that tournament: its next game from today, or its last one once it is over.
function calendarTournamentStart(events, request, today) {
  const days = events.filter(game => calendarGameInTournament(game, request)).map(game => game.start.slice(0, 10)).sort();
  return days.find(day => day >= today) ?? days.at(-1);
}

// The Tournament filter's test for one pass over the games: every game passes while it is off. The conference
// page's upcoming list (js/conference.js) uses it too.
function calendarTournamentTest(fields) {
  const request = fields.tournament?.value ? calendarTournamentRequest(location.search) : null;
  return game => !request || calendarGameInTournament(game, request);
}

// Open a directory link on the team's next game in the chosen school year, or its last game that year.
function schoolCalendarOpening(events, selection, today) {
  if (!selection) return undefined;
  const july = selection.year + '-07-01', end = (selection.year + 1) + '-07-01';
  if (selection.sport) {
    const dates = events.filter(game => sportKey(game.sport) === sportKey(selection.sport) &&
      calendarGenderMatches(game, selection.gender)).map(game => game.start.slice(0, 10)).filter(date => date >= july && date < end).sort();
    if (dates.length) return dates.find(date => date >= today) ?? dates.at(-1);
    if (selection.season === 'Spring') return (selection.year + 1) + '-03-01';
    if (selection.season === 'Winter') return selection.year + '-12-01';
    if (selection.season === 'Fall') return selection.year + '-09-01';
  }
  return today >= july && today < end ? today : july;
}

// Conference List and Day rows: the visitors' logos on the left and the home school's on the right, in the same
// order as the matchup ("Wall @ Manasquan"), with the time, team, matchup and venue centered between them.
// Several visitors (a tri-meet) share the left side, and a meet shows the conference logo on both sides.
// Returns null when the schools can't be named.
// A school's slug from a name in a game title. Titles may shorten a name ("Rumson-Fair Haven" for Rumson-Fair Haven
// Regional), so after an exact match it compares the names without punctuation, "Regional", "High School" or "School District", and
// takes a match only when exactly one school fits.
function directorySlugByName(name, directory) {
  if (!name) return undefined;
  const exact = Object.keys(directory).find(slug => directory[slug]?.name === name);
  if (exact) return exact;
  const plain = text => String(text).toLowerCase().replace(/\bst\.?\s/g, 'saint ').replace(/&/g, ' and ')
    .replace(/\b(?:regional|high school|school district|hs)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const wanted = plain(name);
  const found = Object.keys(directory).filter(slug => plain(directory[slug]?.name ?? '') === wanted);
  return found.length === 1 ? found[0] : undefined;
}
function matchupSides(event) {
  const directory = typeof shoreSchools !== 'undefined' ? shoreSchools : sampleSchools;
  const { schools = [], schoolLogos = [], meet, tournament_id: tournament } = event.extendedProps;
  if (meet) return [[{ logo: 'assets/logos/shore-conference.svg' }], [{ logo: 'assets/logos/shore-conference.svg' }]];
  const school = (slug, name) => ({ slug, name: directory[slug]?.name ?? name,
    logo: (slug && schoolLogos[schools.indexOf(slug)]) || directory[slug]?.logo });
  // The pairing is the title's last part with "at" or "vs." in it: the visitors, then the home school.
  const pairing = event.title.split(' · ').reverse().map(part => part.match(/^(.+?) (?:at|vs\.) (.+)$/)).find(Boolean);
  if (!pairing) return schools.length > 1 ? [[school(schools[1])], [school(schools[0])]] : null;
  const slugFor = name => schools.find(slug => directory[slug]?.name === name);
  const visitors = pairing[1].split(/, | & /);
  // A conference game lists the home school first and its visitors after it, so they place a name the school list
  // spells differently. A tournament game lists its sides in bracket order, so only the names place them.
  const inOrder = !tournament && schools.length === visitors.length + 1;
  return [visitors.map((name, index) => school(slugFor(name) ?? (inOrder ? schools[index + 1] : undefined) ??
      directorySlugByName(name, directory), name)),
    [school(slugFor(pairing[2]) ?? (tournament ? undefined : schools[0]) ?? directorySlugByName(pairing[2], directory), pairing[2])]];
}
// One side of the row. Past four visitors it shows three and a "+" count. The names are spelled out in the
// middle, so the logos are hidden from screen readers. A school without a logo has no mark: its faded name behind
// (addMatchupGhost) stands alone.
function matchupSide(schools) {
  const side = document.createElement('span');
  side.className = 'matchup-side' + (schools.length > 1 ? ' is-several' : '');
  side.setAttribute('aria-hidden', 'true');
  for (const school of schools.length > 4 ? schools.slice(0, 3) : schools) {
    const mark = matchupMark(school);
    if (mark) side.append(mark);
  }
  if (schools.length > 4) side.append(Object.assign(document.createElement('span'),
    { className: 'matchup-logo is-initials', textContent: '+' + (schools.length - 3) }));
  return side;
}
// One school's mark: its logo (an uploaded one first), or nothing when it has none or the logo fails to load.
function matchupMark({ logo }) {
  if (!logo) return null;
  const image = Object.assign(document.createElement('img'), { className: 'matchup-logo', src: logo, alt: '',
    loading: 'lazy', decoding: 'async' });
  image.addEventListener('error', () => image.remove(), { once: true });
  return image;
}
// The big faded name behind a side's logo (see ghostFit), or in its place when the school has no logo.
function addMatchupGhost(side, name) {
  if (!name) return;
  const ghost = Object.assign(document.createElement('span'), { className: 'matchup-ghost', textContent: name });
  const { k, cap } = ghostFit(name);
  ghost.style.setProperty('--ghost-k', k.toFixed(4));
  ghost.style.setProperty('--ghost-cap', cap.toFixed(2) + 'rem');
  side.prepend(ghost);
}
// The big faded name behind a logo on wider screens fills its side of the row, in at most three lines that fit the
// row's height, so a long name such as Christian Brothers Academy gets smaller letters. site.css sizes the letters
// as a share of the side's width (--ghost-k) up to the height's limit (--ghost-cap). Jost's spaced capitals run
// about 0.9em wide; the lines are chosen for a typical 24rem side.
function ghostFit(name) {
  const words = name.toUpperCase().split(/\s+/).filter(Boolean);
  let best = null;
  const fit = lines => {
    const k = 1 / (Math.max(...lines.map(line => line.length)) * 0.9);
    const cap = Math.min(4.5, 7 / (lines.length * 0.85));
    const size = Math.min(cap, 24 * k);
    if (!best || size > best.size) best = { size, k, cap };
  };
  fit([words.join(' ')]);
  for (let i = 1; i < words.length; i++) {
    fit([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
    for (let j = i + 1; j < words.length; j++) {
      fit([words.slice(0, i).join(' '), words.slice(i, j).join(' '), words.slice(j).join(' ')]);
    }
  }
  return best;
}
// A conference List or Day row: each school's logo over its name in big faded letters and a big faded "@" between
// them, behind three lines: the team, the time, the place. Nothing is said twice. Phones show each name under its
// logo instead (see site.css). A meet has no pairing, so its name leads the middle lines in place of the "@"; a
// tournament's name and round follow the team.
function conferenceGameRow(event, sideData, [away, home], listParts, schoolPairing = null) {
  const { status, location, schools, moved_to: movedTo, moved_from: movedFrom, bus, earlyDismissal } = event.extendedProps;
  const parts = event.title.split(' · ');
  // A conference title's pairing is its last part with "at" or "vs." in it ("Wall at Manasquan"); a school page names
  // the part itself (see schoolMatchupSides).
  const pairingAt = schoolPairing ? schoolPairing.index : parts.findLastIndex((part, index) => index > 0 && / (?:at|vs\.) /.test(part));
  const pairing = schoolPairing ? schoolPairing.word : parts[pairingAt]?.match(/ (at|vs\.) /)[1];
  const label = parts.filter((part, index) => index > 0 && index !== pairingAt && part !== status && part !== 'Scrimmage' &&
    !part.startsWith('Moved to ')).join(' · ');
  const piece = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  const names = side => {
    const list = side.map(school => school.name).filter(Boolean);
    return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' & ' + list.at(-1);
  };
  for (const [side, className, schoolsOnSide] of [[away, 'is-away', sideData[0]], [home, 'is-home', sideData[1]]]) {
    side.classList.add(className);
    addMatchupGhost(side, names(schoolsOnSide));
  }
  // The names for screen readers on wider screens (phones show each under its logo); the "@" between them is drawn
  // big and faded behind the middle lines.
  const pairingLine = piece('span', 'matchup-names');
  pairingLine.append(piece('span', 'matchup-name is-away', names(sideData[0])), ' ',
    ...(pairing ? [piece('span', 'matchup-at', pairing === 'at' ? '@' : 'vs.'), ' '] : []),
    piece('span', 'matchup-name is-home', names(sideData[1])));
  const team = piece('span', 'matchup-sport', [listParts?.team || cardTeam(event.extendedProps), pairing && label]
    .filter(Boolean).join(' · '));
  if (isScrimmage(event)) team.append(' ', createScrimmageTag());
  if (isDivisional(event)) team.append(' ', createDivisionalTag());
  // The time, struck out with the status label after it when postponed or canceled, or with where a moved game went.
  const off = status === 'Postponed' || status === 'Canceled';
  const when = piece('span', 'matchup-when');
  when.append(piece(off || movedTo ? 's' : 'span', 'matchup-time',
    (event.allDay || !event.start ? 'TBD' : listTime.format(event.start)) + (movedFrom ? '*' : '')));
  if (off) when.append(' ', piece('span', 'game-status is-' + status.toLowerCase(), status));
  if (movedTo) when.append(' ', piece('span', 'matchup-moved', 'Moved to ' + movedTo.text));
  // The middle lines are one block, so it centers against each side's logo and name together.
  const middle = piece('div', 'matchup-middle');
  if (!pairing && label) middle.append(piece('span', 'matchup-event', label));
  middle.append(team, when);
  // A school's own calendar shows its bus and early dismissal times; conference rows carry none.
  if (bus || earlyDismissal) {
    middle.append(piece('span', 'matchup-bus', [bus, earlyDismissal && 'Early dismissal ' + earlyDismissal].filter(Boolean).join(' · ')));
  }
  if (location && !movedTo) {
    const place = piece('span', 'matchup-place', location);
    place.append(directionsPart(true, location, schools));
    middle.append(place);
  }
  const row = piece('div', 'matchup');
  row.title = 'View details: ' + event.title;
  row.append(away, pairingLine, home, middle);
  return row;
}
// A school calendar's row: the school against its opponents, read as "visitors @ home" like the conference rows. The
// title names the opponents after its last "vs." or "at" ("Girls Varsity Soccer vs. Colts Neck", "vs. Guest Academy",
// "at Holmdel (with Marlboro & Wall)": the school and those it travels with are the visitors). ownLogo is the school's
// uploaded logo, when it has one. Returns the two sides and where the pairing sits in the title, or null.
function schoolMatchupSides(event, schoolSlug, ownLogo = null) {
  const directory = typeof shoreSchools !== 'undefined' ? shoreSchools : sampleSchools;
  const { schools = [], meet } = event.extendedProps;
  if (meet) return { sides: [[{ logo: 'assets/logos/shore-conference.svg' }], [{ logo: 'assets/logos/shore-conference.svg' }]], pairing: null };
  const parts = event.title.split(' · ');
  const index = parts.findLastIndex(part => /(?:^| )(?:vs\.|at) ./.test(part));
  const found = parts[index]?.match(/(?:^| )(vs\.|at) (.+)$/);
  if (!found) return null;
  const [, word, rest] = found;
  const others = schools.filter(slug => slug !== schoolSlug);
  const school = name => {
    const slug = others.find(item => directory[item]?.name === name) ?? (others.length === 1 ? others[0] : undefined) ??
      directorySlugByName(name, directory);
    return { slug, name: directory[slug]?.name ?? name, logo: directory[slug]?.logo };
  };
  const own = { slug: schoolSlug, name: directory[schoolSlug]?.name, logo: ownLogo || directory[schoolSlug]?.logo };
  const traveling = rest.match(/^(.*\S) \(with (.+)\)$/);
  const sides = word === 'at'
    ? [[own, ...(traveling ? traveling[2].split(/, | & /).map(school) : [])], [school(traveling ? traveling[1] : rest)]]
    : [rest.split(/, | & /).map(school), [own]];
  // The visitors stand on the left, so a home game reads "@" too; "vs." stays for a tournament game, which may be on
  // neutral ground.
  return { sides, pairing: { word: word === 'vs.' && event.extendedProps.tournament_id ? 'vs.' : 'at', index } };
}
function schoolMatchupRow(event, listParts, schoolSlug, ownLogo = null) {
  const found = schoolMatchupSides(event, schoolSlug, ownLogo);
  if (!found?.sides.every(side => side.some(item => item.logo || item.name))) return null;
  const sides = found.sides.map(matchupSide);
  const row = conferenceGameRow(event, found.sides, sides, listParts, found.pairing);
  // Under the time: Home or Away for this school, since the visitors-left order alone doesn't say which side is ours.
  const homeAway = createHomeAwayBadge(event.extendedProps.home_away);
  if (homeAway) row.querySelector('.matchup-when').after(homeAway);
  return row;
}

// The button that opens a game's row, for keyboards and screen readers. It lies over the row unseen and lets the mouse
// through, so the row looks the same and its Directions link stays a separate link rather than one inside a button.
// site.css draws the focus ring on the row. opensDialog is false for a "moved" note, which jumps to another date.
function rowOpenButton(label, opensDialog = true) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'row-open';
  button.setAttribute('aria-label', label);
  if (opensDialog) button.setAttribute('aria-haspopup', 'dialog');
  return button;
}

// After a key press changes the calendar's view or date, the control that was pressed may be gone ("+4 more", a day
// number, a "moved" note), which would drop a keyboard or screen reader visitor back to the top of the page. This
// moves them to the calendar's title instead. Call the returned function after each change.
function calendarFocusKeeper(target) {
  let byKeyboard = false;
  document.addEventListener?.('keydown', () => { byKeyboard = true; }, true);
  document.addEventListener?.('pointerdown', () => { byKeyboard = false; }, true);
  return () => {
    const lost = !document.activeElement || document.activeElement === document.body;
    const title = target.querySelector('.fc-toolbar-title');
    if (!byKeyboard || !lost || !title) return;
    title.tabIndex = -1;
    title.focus();
  };
}

// A conference row for a game, or null when its schools can't be named. The calendar's List and Day views draw each
// game with it, and the calendar page's games list under the calendar (renderUpcoming in js/site.js) does too.
function conferenceMatchupRow(event, listParts) {
  const sideData = matchupSides(event);
  return sideData?.every(side => side.some(item => item.logo || item.name))
    ? conferenceGameRow(event, sideData, sideData.map(matchupSide), listParts) : null;
}

// The conference List's dates: "Thu" over "Dec 24" in a phone row's block, "Thursday · Dec 24" in a date row on wider
// screens; and its game times.
const listDayName = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });
const listDayMonth = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const listWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const listMonth = new Intl.DateTimeFormat('en-US', { month: 'short' });
const listDayNumber = new Intl.DateTimeFormat('en-US', { day: 'numeric' });
const listTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

// Filter changes redraw at once, except typing in Search: that waits for a short pause, so a long schedule is not
// redrawn for every letter.
function afterTyping(run, pause = 200) {
  let timer;
  return event => {
    clearTimeout(timer);
    if (event?.target?.name === 'search') timer = setTimeout(run, pause);
    else run();
  };
}

// Keep posted schedules usable when the external calendar library is unavailable.
function showCalendarList(target, filters, matchingGames, announceView, initialDate, school, schoolLogo) {
  const details = createGameDetails(target, { schoolColors: Boolean(school), school, schoolLogo });
  const month = document.createElement('select');
  const label = document.createElement('label');
  label.append('Month', month);
  const controls = document.createElement('div');
  controls.className = 'filters';
  controls.append(label);
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const list = document.createElement('ul');
  list.className = 'calendar-basic-list';
  target.replaceChildren(controls, status, list);
  target.dataset.view = 'listMonth';
  filters.classList.add('is-open');
  filters.querySelector('.calendar-show-games').hidden = true;
  const dateLabel = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const timeLabel = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  let preferred = (initialDate || conferenceDay.format(new Date())).slice(0, 7);

  function draw() {
    const games = matchingGames().sort((a, b) => a.start.localeCompare(b.start));
    const months = [...new Set(games.map(game => game.start.slice(0, 7)))];
    const selected = months.find(value => value >= preferred) ?? months.at(-1);
    month.replaceChildren(...months.map(value => new Option(monthYearTitle.format(new Date(value + '-01T12:00:00Z')), value)));
    controls.hidden = !selected;
    if (selected) month.value = selected;
    const rows = games.filter(game => game.start.startsWith(selected + '-'));
    status.textContent = rows.length ? rows.length + (rows.length === 1 ? ' listing' : ' listings') + ' this month.' : 'No games match these filters.';
    list.replaceChildren(...rows.map(game => {
      const allDay = !game.start.includes('T');
      const start = new Date(game.start + (allDay ? 'T12:00:00' : ''));
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button secondary';
      button.dataset.game = game.id ?? '';
      const when = document.createElement('strong');
      when.textContent = dateLabel.format(start) + ' · ' + (allDay ? 'Time TBD' : timeLabel.format(start));
      const title = document.createElement('span');
      const statusLabel = game.status !== 'Scheduled' && !game.title.includes(game.status) ? game.status : '';
      title.textContent = [game.title, statusLabel, game.location].filter(Boolean).join(' · ');
      button.append(when, title);
      button.onclick = () => {
        if (game.moved_to) {
          preferred = game.moved_to.start.slice(0, 7);
          draw();
          const destination = [...list.querySelectorAll('button')].find(item => item.dataset.game === game.id?.replace(/-moved$/, ''));
          (destination ?? month).focus();
        } else details({ title: game.title, start, startStr: game.start, allDay, extendedProps: game });
      };
      const item = document.createElement('li');
      item.append(button);
      return item;
    }));
    announceView((selected || preferred) + '-01');
  }
  month.addEventListener('change', () => { preferred = month.value; draw(); });
  filters.addEventListener('input', afterTyping(draw));
  filters.addEventListener('reset', () => setTimeout(draw, 0));
  filters.addEventListener('submit', event => event.preventDefault());
  window.addEventListener('shore:season-selected', ({ detail }) => {
    if (detail?.date) { preferred = detail.date.slice(0, 7); draw(); }
  });
  draw();
}

function renderCalendar(events, { schoolSlug = null, schoolSelection = null, schoolLogo = null } = {}) {
  const target = document.getElementById('calendar');
  const filters = document.getElementById('calendar-filters');
  if (!target || !filters) {
    if (filters) filters.hidden = true;
    if (target) target.textContent = 'The calendar could not load. Check your connection and refresh.';
    return;
  }

  const fields = filters.elements;
  let singleTeam = false;
  // Month, week and day squares on a school calendar stay short: the team's name, or the opponent
  // once a sport is chosen. Clicking a game opens the full details. The conference
  // calendar keeps both schools in the square.
  function squareLabel(event) {
    const { sport, gender, level, status } = event.extendedProps;
    // The conference square shows a status as its own label, so the title drops it.
    if (fields.school) return status && event.title.endsWith(' · ' + status) ? event.title.slice(0, -status.length - 3) : event.title;
    const team = [gender, level, sport].filter(Boolean).join(' ');
    if (!team || !event.title.startsWith(team)) return event.title;
    if (!fields.sport?.value) return [shortGender(gender), shortLevel(level), displaySport({ gender, sport })]
      .filter(Boolean).join(' ');
    let rest = event.title.slice(team.length).replace(/^\s*·?\s*/, '');
    if (status && rest.endsWith(' · ' + status)) rest = rest.slice(0, -status.length - 3);
    return matchupParts(rest).matchup || team;
  }
  // Conference calendar: a scheduled game takes the home school's main color (saved by the school when the page
  // loaded it, otherwise the site's school list). Postponed, canceled and moved games keep their status colors.
  function conferenceHomeColor(event) {
    if (!fields.school) return null;
    const { status, homeColor, moved_to: movedTo, schools: involved = [] } = event.extendedProps;
    if (movedTo || (status && status !== 'Scheduled')) return null;
    const directory = typeof shoreSchools !== 'undefined' ? shoreSchools : sampleSchools;
    const color = homeColor || directory[involved[0]]?.color;
    return /^#[0-9a-f]{6}$/i.test(color ?? '') ? color : null;
  }
  // Conference calendar squares keep the conference colors (navy, yellow for postponed, red for
  // canceled). Each has three lines: the school's name (the picked school's when the School filter is
  // set, otherwise the home school), the time, then the team and opponent.
  function conferenceSquare(event) {
    if (!fields.school) return null;
    const involved = event.extendedProps.schools ?? [];
    const slug = involved.includes(fields.school.value) ? fields.school.value : involved[0];
    const directory = typeof shoreSchools !== 'undefined' ? shoreSchools : sampleSchools;
    const home = slug === involved[0];
    if (!directory[slug]) return null;
    const other = directory[involved[home ? 1 : 0]]?.name;
    const { sport, gender, level } = event.extendedProps;
    return { school: directory[slug].name, homeAway: home ? 'Home' : 'Away',
      matchup: [shortGender(gender), shortLevel(level), displaySport({ gender, sport })].filter(Boolean).join(' ') +
        (other ? (home ? ' vs. ' : ' @ ') + other : '') };
  }
  // School calendars: a home game is filled with the school's main color; an away game is light grey with a
  // frame in that color, so home and away tell apart at a glance whatever the school's second color is.
  function schoolCalendarSquare(event) {
    if (fields.school || !schoolSlug) return null;
    // Handle both direct property (sample data) and extendedProps (real FullCalendar events)
    const homeAway = event.home_away ?? event.extendedProps?.home_away;
    if (!homeAway) return null;
    const isHome = homeAway === 'Home';
    // Store the CSS variable name so we can apply it, and also store the computed color value
    return { 
      color: isHome ? 'var(--school-color)' : 'var(--paper)',
      colorVariable: isHome ? '--school-color' : '--paper',
      homeAway: homeAway,
      useSchoolColor: true  // Flag to indicate this uses school colors, not conference display
    };
  }
  // "vs. Colts Neck" or "at Colts Neck": the event title without its team name and status.
  function opponentText(event) {
    const { sport, gender, level, status } = event.extendedProps;
    const team = [gender, level, sport].filter(Boolean).join(' ');
    let rest = team && event.title.startsWith(team) ? event.title.slice(team.length).replace(/^\s*·?\s*/, '') : event.title;
    if (status && rest.endsWith(' · ' + status)) rest = rest.slice(0, -status.length - 3);
    return matchupParts(rest || event.title).matchup;
  }
  // With one sport on screen, a short label such as "Girls JV" beside the time tells its teams apart.
  function teamTag(event) {
    if (fields.school || !fields.sport?.value || singleTeam) return null;
    const { gender, level } = event.extendedProps;
    const text = [shortGender(gender), shortLevel(level)].filter(Boolean).join(' ');
    if (!text) return null;
    const tag = document.createElement('span');
    tag.className = 'game-team-tag';
    tag.textContent = text;
    tag.title = [gender, level].filter(Boolean).join(' ');
    return tag;
  }
  if (fields.school) {
    const schools = typeof shoreSchools !== 'undefined' ? shoreSchools : sampleSchools;
    for (const [slug, school] of Object.entries(schools).sort(([, first], [, second]) => first.name.localeCompare(second.name))) {
      fields.school.add(new Option(school.name, slug));
    }
  }
  const levels = [...new Set(events.map(game => game.level))].sort();
  // The conference page lists its levels itself, with Varsity chosen; only levels it doesn't list are added.
  if (fields.level) for (const level of levels) {
    if (![...fields.level.options].some(option => option.value === level)) fields.level.add(new Option(level, level));
  }
  // No season filter on public calendars: the month view covers it, and sports are grouped by season.
  fillSportOptions(null, fields.sport, events);
  // Directory teams can have coverage before they post their first game.
  if (schoolSelection?.sport) {
    if (![...fields.sport.options].some(option => option.value === schoolSelection.sport)) {
      fields.sport.add(new Option(schoolSelection.sport, schoolSelection.sport));
    }
    fields.sport.value = schoolSelection.sport;
    fields.gender.value = schoolSelection.gender;
  }
  // A sport page's Game schedule button turns on the Tournament filter, set to that tournament (Clear filters turns it
  // off), and the calendar opens on the tournament's next game, or its last one once it is over.
  const requested = fields.tournament ? calendarTournamentRequest(location.search) : null;
  let initialDate = schoolCalendarOpening(events, schoolSelection, conferenceDay.format(new Date()));
  if (requested) {
    fields.tournament.add(new Option(requested.label, requested.label));
    fields.tournament.value = requested.label;
    fields.tournament.closest('label').hidden = false;
    initialDate = calendarTournamentStart(events, requested, conferenceDay.format(new Date()));
  }
  if (requested) showTournamentHero(events, requested);

  function matchingGames() {
    const query = (fields.search?.value ?? '').trim().toLowerCase();
    const inTournament = calendarTournamentTest(fields);
    return events.filter(game => inTournament(game) &&
      (!fields.school?.value || (game.schools ?? []).includes(fields.school.value)) &&
      (!fields.sport?.value || game.sport === fields.sport.value ||
        (schoolSelection?.sport === fields.sport.value && sportKey(game.sport) === sportKey(fields.sport.value))) &&
      calendarGenderMatches(game, fields.gender?.value) &&
      (!fields.level?.value || game.level === fields.level.value) &&
      (game.title + ' ' + (game.location ?? '')).toLowerCase().includes(query));
  }
  function announceView(date) {
    window.dispatchEvent(new CustomEvent('shore:calendar-view', { detail: {
      sport: fields.sport?.value, gender: fields.gender?.value ?? '', level: fields.level?.value, date,
    } }));
  }
  if (!window.FullCalendar) {
    showCalendarList(target, filters, matchingGames, announceView, initialDate, schoolSlug, schoolLogo);
    return;
  }

  // Shown between the filters and the calendar when nothing matches: says why and offers the way out.
  const empty = document.createElement('div');
  const emptyText = document.createElement('p');
  const emptyAction = document.createElement('button');
  const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  // The conference calendar (not a school page). Both calendars draw their List rows with logos (site.css styles
  // them under .matchup-calendar).
  const conferencePage = Boolean(fields.school) && !schoolSlug;
  target.classList?.toggle('conference-calendar', conferencePage);
  target.classList?.add('matchup-calendar');
  empty.className = 'calendar-empty';
  empty.hidden = true;
  emptyText.setAttribute('role', 'status');
  emptyAction.type = 'button';
  emptyAction.className = 'button secondary';
  empty.append(emptyText, emptyAction);
  filters.after(empty);

  function showEmpty(results, matches, afterLastDay, firstDay) {
    empty.hidden = results.length > 0;
    if (results.length) return;
    const others = ['school', 'sport', 'gender', 'level', 'search'].some(name => fields[name]?.value);
    const varsityOnly = conferencePage && fields.level?.value === 'Varsity' &&
      !['school', 'sport', 'gender', 'search', 'tournament'].some(name => fields[name]?.value);
    const filtered = others || Boolean(fields.tournament?.value);
    // Only the Tournament filter is on: that tournament's games are not on the calendar yet.
    const tournamentOnly = Boolean(requested && fields.tournament?.value) && !others;
    // The hero already says that tournament has no games posted.
    if (tournamentOnly && !matches.length) { empty.hidden = true; return; }
    const next = matches.map(game => game.start).filter(start => start.slice(0, 10) >= afterLastDay).sort()[0];
    // The List title can be the year alone, so its empty month says which month it is. Only the List
    // view shows exactly one month, from the 1st to the next 1st (the Month grid starts and ends on whole weeks).
    const wholeMonth = firstDay.endsWith('-01') && afterLastDay.endsWith('-01');
    const inView = wholeMonth
      ? 'No games in ' + new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date(firstDay + 'T12:00')) + '.'
      : 'No games in this view.';
    emptyAction.hidden = false;
    if (varsityOnly && events.some(game => game.level !== 'Varsity' &&
      game.start.slice(0, 10) >= firstDay && game.start.slice(0, 10) < afterLastDay)) {
      emptyText.textContent = 'No varsity games in this view. Other levels have games.';
      emptyAction.textContent = 'Show all levels';
      emptyAction.onclick = () => {
        fields.level.value = '';
        fields.level.dispatchEvent(new Event('input', { bubbles: true }));
      };
    } else if (next) {
      const day = monthDay.format(new Date(next.slice(0, 10) + 'T12:00'));
      emptyText.textContent = inView + ' Next game: ' + day + '.';
      emptyAction.textContent = 'Go to ' + day;
      emptyAction.onclick = () => calendar.gotoDate(next.slice(0, 10));
    } else {
      emptyText.textContent = matches.length ? inView
        : filtered ? 'No games match these filters.' : 'No games are posted yet.';
      emptyAction.textContent = 'Clear filters';
      emptyAction.onclick = () => filters.reset();
      emptyAction.hidden = !filtered || varsityOnly;
    }
  }

  const keepFocus = calendarFocusKeeper(target);
  const showGameDetails = createGameDetails(target, { schoolColors: Boolean(schoolSlug), school: schoolSlug, schoolLogo });
  // Phones fold the filters behind a Filters button in the calendar header; it shows how many are set.
  // A school page's heading names the filtered team: "Full schedule", "Football schedule", "Girls JV Lacrosse schedule".
  const heading = document.getElementById('calendar-title');
  function syncHeading() {
    if (!heading) return;
    const team = cardTeam({ gender: fields.gender?.value, level: fields.level?.value, sport: fields.sport?.value });
    heading.textContent = team ? team + ' schedule' : 'Full schedule';
  }
  function syncFiltersButton() {
    syncHeading();
    const button = target.querySelector('.fc-filtersToggle-button');
    if (!button) return;
    const active = [...fields].filter(field => field.name && field.value.trim()).length;
    button.textContent = 'Filters' + (active ? ' · ' + active : '');
    button.setAttribute('aria-expanded', String(filters.classList.contains('is-open')));
    button.setAttribute('aria-controls', 'calendar-filters');
    // FullCalendar marks it as a pressed-or-not button, which contradicts "expanded" when the filters are open.
    button.removeAttribute('aria-pressed');
  }
  function closeFilters() {
    filters.classList.remove('is-open');
    syncFiltersButton();
    target.querySelector('.fc-filtersToggle-button')?.focus();
  }
  filters.querySelector?.('.calendar-show-games')?.addEventListener('click', closeFilters);
  filters.addEventListener('keydown', event => {
    if (event.key === 'Escape' && filters.classList.contains('is-open') &&
      window.matchMedia('(max-width: 640px)').matches) {
      event.preventDefault();
      closeFilters();
    }
  });
  // The arrow icons are announced as nameless pictures; their buttons already say "Previous month" and "Next month".
  function hideArrowIcons() {
    for (const icon of target.querySelectorAll?.('.fc-button .fc-icon') ?? []) icon.setAttribute('aria-hidden', 'true');
  }
  const calendar = new FullCalendar.Calendar(target, {
    initialView: preferredCalendarView(),
    now: () => conferenceDay.format(new Date()),
    ...(initialDate ? { initialDate } : {}),
    headerToolbar: {
      start: 'title',
      // Month, List and Day; Week was dropped from the public calendars (Alexa, December 13, 2026).
      center: 'dayGridMonth,listMonth,listDay filtersToggle',
      end: 'today prev,next',
    },
    buttonText: { today: 'Today' },
    customButtons: {
      filtersToggle: { text: 'Filters', click: () => {
        const opened = filters.classList.toggle('is-open');
        syncFiltersButton();
        if (opened) filters.querySelector('label:not([hidden]) select, label:not([hidden]) input')?.focus();
      } },
    },
    // The page can tell which view is showing (the calendar page hides its games list in the List and Day views).
    datesSet: ({ view }) => {
      if (target.dataset) target.dataset.view = view.type;
      showEarlier = false;
      syncFiltersButton();
      hideArrowIcons();
      setTimeout(tuckEarlierDays);
      setTimeout(keepFocus);
    },
    eventsSet: events => {
      setTimeout(tuckEarlierDays);
      setTimeout(() => showDayCounts(events));
    },
    views: {
      dayGridMonth: { buttonText: 'Month', dayMaxEvents: 2 },
      // List on wider screens: the year alone, since each date row names its month. Phones keep "December 2026".
      listMonth: { buttonText: 'List',
        titleFormat: ({ date }) => wideScreen.matches ? String(date.year) : monthYearTitle.format(date.marker) },
      listDay: { buttonText: 'Day' },
    },
    // List day headings read as one line, weekday first: "Tuesday, December 8th, 2026".
    listDayFormat: ({ date }) => listDayName.format(date.marker) + ' · ' + listDayMonth.format(date.marker),
    listDaySideFormat: false,
    moreLinkClick: 'listDay',
    moreLinkText: count => '+' + count + ' more',
    // It says it is collapsed (aria-expanded), which only a button may say.
    moreLinkDidMount: ({ el }) => el.setAttribute('role', 'button'),
    navLinks: true,
    navLinkDayClick: 'listDay',
    eventOrder: 'start,title',
    eventInteractive: true,
    eventClick({ event, el }) {
      // A mouse click on a List row focuses its button too, so closing the pop-up comes back to that row.
      el?.querySelector?.('.row-open')?.focus({ preventScroll: true });
      // A "moved" note on the old date jumps to the game's new date instead of opening details.
      const movedTo = event.extendedProps.moved_to;
      if (movedTo) calendar.gotoDate(movedTo.start.slice(0, 10));
      else showGameDetails(event);
    },
    eventDidMount({ el, event, view }) {
      // A postponed or canceled list row strikes out the old time and puts the status label under it.
      const status = event.extendedProps.status;
      const timeCell = el.querySelector?.('.fc-list-event-time');
      // List and Day rows drawn with logos (see conferenceGameRow for the rest of the row): the game fills the row. On phones
      // a List row shows its date in a block on the left, as in Upcoming games, in place of the date rows (wider
      // screens keep a thin date row over each day). The Day view needs neither, since its heading names the day.
      const conferenceRow = Boolean(timeCell && el.querySelector('.matchup'));
      if (conferenceRow) {
        el.classList.add('matchup-row');
        el.querySelector('.fc-list-event-title').colSpan = 3;
        if (view.type !== 'listDay') {
          const piece = (className, text) => Object.assign(document.createElement('span'), { className, textContent: text });
          const date = document.createElement('time');
          date.className = 'list-date';
          date.dateTime = event.startStr.slice(0, 10);
          date.append(piece('list-date-weekday', listWeekday.format(event.start)),
            piece('list-date-month', listMonth.format(event.start)), ' ', piece('list-date-day', listDayNumber.format(event.start)));
          timeCell.replaceChildren(date);
          el.classList.add('has-date-block');
        }
      } else if (timeCell && schoolSlug && !event.extendedProps.moved_to && isHomeAway(event)) {
        // School pages: the block on the left is what parents scan, the game time with Home or Away under it.
        const off = status === 'Postponed' || status === 'Canceled';
        const time = document.createElement(off ? 's' : 'span');
        time.className = 'list-time';
        time.textContent = (event.allDay || !event.start ? 'TBD'
          : new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(event.start)) +
          (event.extendedProps.moved_from ? '*' : '');
        const word = document.createElement('span');
        word.className = 'list-home-away';
        word.textContent = event.extendedProps.home_away;
        timeCell.replaceChildren(time, word);
        if (status === 'Postponed' || status === 'Canceled') {
          const label = document.createElement('span');
          label.className = 'game-status is-' + status.toLowerCase();
          label.textContent = status;
          timeCell.append(label);
        }
      } else if (timeCell && (status === 'Postponed' || status === 'Canceled')) {
        const oldTime = document.createElement('s');
        oldTime.textContent = timeCell.textContent;
        const label = document.createElement('span');
        label.className = 'game-status is-' + status.toLowerCase();
        label.textContent = status;
        timeCell.replaceChildren(oldTime, label);
      }
      const homeColor = conferenceHomeColor(event);
      if (homeColor) {
        const ink = readableInk(homeColor);
        if (timeCell) {
          if (!conferenceRow) timeCell.style.cssText += ';background:' + homeColor + ';color:' + ink;
        } else {
          for (const [name, value] of [['--fc-event-bg-color', homeColor], ['--fc-event-border-color', homeColor],
            ['--fc-event-text-color', ink], ['background', homeColor], ['color', ink]]) el.style.setProperty(name, value);
        }
      }
      // A List or Day row is a table row, so its button goes inside the title cell; the click reaches the row.
      const rowTitle = el.querySelector?.('.fc-list-event-title');
      if (rowTitle) {
        const moved = Boolean(event.extendedProps.moved_to);
        rowTitle.prepend(rowOpenButton((moved ? 'Go to the new date: ' : 'View details: ') + event.title, !moved));
        el.classList.add('is-openable');
        return;
      }
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-haspopup', 'dialog');
      el.addEventListener('keydown', key => {
        if (key.key !== 'Enter' && key.key !== ' ') return;
        key.preventDefault();
        key.stopPropagation();
        el.click();
      });
    },
    lazyFetching: false,
    height: 'auto',
    noEventsText: 'No games in this view.',
    events(range, showEvents) {
      const firstDay = range.startStr.slice(0, 10);
      const afterLastDay = range.endStr.slice(0, 10);
      const matches = matchingGames();
      const results = matches.filter(game =>
        game.start.slice(0, 10) >= firstDay && game.start.slice(0, 10) < afterLastDay);
      // Read aloud by screen readers when filters change; not shown on screen.
      document.getElementById('filter-count').textContent = results.length
        ? results.length + (results.length === 1 ? ' game shown.' : ' games shown.') : '';
      showEmpty(results, matches, afterLastDay, firstDay);
      // With one team on screen the squares need no team tag.
      singleTeam = Boolean(fields.sport?.value) &&
        new Set(matches.map(game => [game.sport, game.gender, game.level].join('|'))).size === 1;
      // Tells the page which team and which part of the year are on screen.
      announceView(new Date((range.start.getTime() + range.end.getTime()) / 2).toISOString().slice(0, 10));
      // School-page squares carry a class so the status fills (yellow, red) step aside for the school's color.
      // The conference calendar keeps its own colors.
      // A "moved" note keeps its plain white look on school pages too.
      // is-home and is-away color the List view's time cell like the squares.
      showEvents(schoolSlug ? results.map(game => game.moved_to ? game : ({ ...game,
        classNames: [...(game.classNames ?? []), 'school-colored', game.home_away === 'Away' ? 'is-away' : 'is-home'] })) : results);
    },
    eventContent({ event, timeText, view }) {
      const content = document.createElement('div');
      const inList = view.type.startsWith('list');
      content.className = 'game';
      const title = document.createElement('span');
      title.className = 'game-title';
      // Moved games: the old date keeps a note saying where the game went, and the game at its new date
      // gets an asterisk after its time.
      const { moved_to: movedTo, moved_from: movedFrom } = event.extendedProps;
      const square = inList ? null : (conferenceSquare(event) || (movedTo ? null : schoolCalendarSquare(event)));
      // For school calendars (useSchoolColor), don't try to show matchup
      // Calendar views write an away game as "@ Colts Neck" to save space.
      const listParts = inList ? splitTeamTitle(event.title, event.extendedProps) : null;
      // Conference List and Day rows: both schools' logos and names around the game (see conferenceGameRow). A row
      // whose schools can't be named keeps the plain layout below, with the time leading the team line.
      const conferenceList = inList && Boolean(fields.school) && !schoolSlug;
      const matchupRow = !inList ? null
        : schoolSlug ? schoolMatchupRow(event, listParts, schoolSlug, schoolLogo) : conferenceMatchupRow(event, listParts);
      if (matchupRow) return { domNodes: [matchupRow] };
      title.textContent = (inList ? listParts.matchup : (square?.useSchoolColor ? squareLabel(event) : (square?.matchup ?? squareLabel(event))))
        .replace(/(^| )at (?=\S)/, '$1@ ');
      // Time and Home/Away share the first line so the square stays short.
      const head = document.createElement('span');
      head.className = 'game-head';
      const displayedTime = movedTo ? '' : (event.allDay ? 'TBD' : timeText) + (movedFrom ? '*' : '');
      if (inList && movedFrom && !(schoolSlug && isHomeAway(event))) title.textContent = '* ' + title.textContent;
      // List rows: a Postponed or Canceled label goes under the struck-out time (see eventDidMount).
      const listStatus = event.extendedProps.status;
      if (inList && listStatus && title.textContent.endsWith(' · ' + listStatus)) {
        title.textContent = title.textContent.slice(0, -listStatus.length - 3);
      }
      // School pages: the block on the left holds the time and Home or Away (see eventDidMount); the bus and venue
      // are on the details line below.
      // An away meet with more teams ("@ Holmdel (with Marlboro & Wall)"): the host on the matchup line, then a small
      // "with Marlboro & Wall" line, instead of one long line that wraps mid-name.
      if (inList) splitWithTeams(title);
      if (listParts?.team) title.prepend(cardTeamLine(listParts.team));
      // Conference List and Day rows: the time leads the team line, since the left block holds the date. A postponed
      // or canceled game strikes it out and puts its status label after it.
      if (conferenceList) {
        const off = listStatus === 'Postponed' || listStatus === 'Canceled';
        const lead = [Object.assign(document.createElement(off ? 's' : 'span'), { className: 'list-row-time',
          textContent: event.allDay || !event.start ? 'TBD'
            : new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(event.start) })];
        if (off) lead.push(Object.assign(document.createElement('span'),
          { className: 'game-status list-row-status is-' + listStatus.toLowerCase(), textContent: listStatus }));
        (title.querySelector('.game-card-sport') ?? title).prepend(...lead);
      }
      if (displayedTime && (!inList || (event.allDay && !conferenceList))) {
        const time = document.createElement('span');
        time.className = 'game-time';
        time.textContent = displayedTime;
        head.append(time);
      }
      const tag = inList ? null : teamTag(event);
      if (tag) head.append(tag);
      // Only show home/away badge on school calendars, not conference calendars (color already conveys this)
      if (square?.useSchoolColor) {
        const homeAway = createHomeAwayBadge(square?.homeAway ?? event.extendedProps.game?.home_away ?? event.extendedProps.home_away ?? event.home_away);
        if (homeAway) head.append(homeAway);
      }
      // Only show the top section (school name + status) for conference square, not school calendar
      if (square && !square.useSchoolColor) {
        const top = document.createElement('span');
        top.className = 'game-head';
        const school = document.createElement('span');
        school.className = 'game-school';
        school.textContent = square.school;
        if (school.textContent) top.append(school);
        // Top right: the time, or the status word in its place for a postponed or canceled game. The yellow
        // or red fill shows the status too; the word is for anyone who can't tell the colors apart.
        const status = event.extendedProps.status || event.status;
        if (status && status !== 'Scheduled') {
          const label = document.createElement('span');
          label.className = 'game-status on-fill';
          label.textContent = status;
          top.append(label);
        } else if (displayedTime) {
          const time = document.createElement('span');
          time.className = 'game-time';
          time.textContent = displayedTime;
          top.append(time);
        }
        head.replaceChildren();
        if (top.childNodes.length) content.append(top);
      } else if (square && square.useSchoolColor) {
        // For school calendars, apply the color styling
        content.classList.add('has-school-color');
        // Use setProperty for CSS variables to work in inline styles
        content.style.setProperty('background', square.color);
        content.style.setProperty('color', square.homeAway === 'Home' ? 'var(--school-ink)' : 'var(--ink)');
        if (square.homeAway !== 'Home') content.classList.add('is-away-square');
        // Two lines: the team on the left with the time on the right (a Postponed or Canceled label takes
        // the time's place), then the opponent. "vs." or "at" says home or away, so no badge is needed.
        const { sport, gender, level } = event.extendedProps;
        const status = event.extendedProps.status || event.status;
        const top = document.createElement('span');
        top.className = 'game-head';
        const team = document.createElement('span');
        team.className = 'game-school';
        team.textContent = [shortGender(gender), shortLevel(level), sport].filter(Boolean).join(' ');
        top.append(team);
        if (status && status !== 'Scheduled') {
          // The square turns grey so a gold or yellow school color is never mistaken for Postponed;
          // the yellow or red label says which.
          content.style.setProperty('background', 'var(--steel)');
          content.style.setProperty('color', 'var(--ink)');
          const label = document.createElement('span');
          label.className = 'game-status is-' + status.toLowerCase();
          label.textContent = status;
          top.append(label);
        } else if (displayedTime) {
          const time = document.createElement('span');
          time.className = 'game-time';
          time.textContent = displayedTime;
          top.append(time);
        }
        head.replaceChildren();
        content.append(top);
        title.textContent = opponentText(event);
      }
      if (movedTo && !inList && !square) {
        const label = document.createElement('span');
        label.className = 'game-status on-fill';
        label.textContent = 'Moved';
        head.append(label);
      }
      if (head.childNodes.length) content.append(head);
      // A scrimmage carries its tag after the matchup, in every view.
      if (isScrimmage(event)) {
        title.append(' ', createScrimmageTag());
        // Month squares can cut the tag off, so a scrimmage's square also gets a dashed inner border.
        content.classList.add('is-scrimmage-square');
      }
      if (inList && isDivisional(event)) title.append(' ', createDivisionalTag());
      content.append(title);
      if (movedTo && !inList) {
        const line = document.createElement('span');
        line.className = 'game-moved';
        line.textContent = 'To ' + movedTo.text;
        content.append(line);
      }
      // The details line: the bus time first and in bold (families plan around it), then early dismissal and the venue.
      const { bus, earlyDismissal, location } = event.extendedProps;
      const details = [bus, earlyDismissal && 'Early dismissal ' + earlyDismissal, location].filter(Boolean);
      content.title = 'View details: ' + event.title;
      // School pages: the row is laid out in columns across the full width (game, bus, venue, Directions), so the
      // bus times and venues line up from row to row. Phones stack the same cells (see site.css).
      if (inList && schoolSlug && !movedTo && isHomeAway(event)) {
        content.classList.add('list-columns');
        const busCell = document.createElement('span');
        busCell.className = 'list-bus';
        if (bus) busCell.append(Object.assign(document.createElement('strong'), { className: 'game-list-bus', textContent: bus }));
        if (earlyDismissal) busCell.append(Object.assign(document.createElement('small'), { textContent: 'Early dismissal ' + earlyDismissal }));
        const venueCell = Object.assign(document.createElement('span'), { className: 'list-venue', textContent: location ?? '' });
        const directions = document.createElement('span');
        directions.className = 'list-directions';
        if (location) directions.append(createDirectionsLink(location, event.extendedProps.schools));
        content.append(busCell, venueCell, directions);
        return { domNodes: [content] };
      }
      if (inList && (details.length || (location && !movedTo))) {
        const line = document.createElement('small');
        line.className = 'game-list-details';
        if (bus) line.append(Object.assign(document.createElement('strong'), { className: 'game-list-bus', textContent: bus }),
          details.length > 1 ? ' · ' : '');
        line.append(details.slice(bus ? 1 : 0).join(' · '));
        // List rows get a Directions link when the game has a venue.
        if (event.extendedProps.location && !movedTo) {
          line.append(directionsPart(details.length, event.extendedProps.location, event.extendedProps.schools));
        }
        content.append(line);
      }
      return { domNodes: [content] };
    },
  });
  filters.addEventListener('submit', event => event.preventDefault());
  filters.addEventListener('input', afterTyping(() => { calendar.refetchEvents(); syncFiltersButton(); }));
  filters.addEventListener('reset', () => setTimeout(() => { calendar.refetchEvents(); syncFiltersButton(); }, 0));
  // A "schedules are now posted" link opens the calendar on that season's first month with games.
  window.addEventListener('shore:season-selected', ({ detail }) => {
    if (!detail) return;
    calendar.gotoDate(detail.date);
    calendar.refetchEvents();
  });
  // List view of this month starts at today: earlier days are hidden behind a button at the top, so the
  // games that matter now are first. The arrows still go back a month.
  let showEarlier = false;
  // The Month view on phones: each day shows how many games it has instead of the games, which are too small to read
  // there; tapping the count opens that day's list. site.css shows the counts only on phones.
  const countDate = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  function showDayCounts(events) {
    const counts = new Map();
    for (const event of events) {
      if (event.extendedProps.moved_to || !event.start) continue;
      const day = event.startStr.slice(0, 10);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    for (const cell of target.querySelectorAll?.('.fc-daygrid-day[data-date]') ?? []) {
      cell.querySelector('.day-count')?.remove();
      const count = counts.get(cell.dataset.date);
      if (!count) continue;
      const words = count === 1 ? 'game' : 'games';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'day-count';
      button.setAttribute('aria-label', count + ' ' + words + ' on ' + countDate.format(new Date(cell.dataset.date + 'T12:00')));
      button.append(Object.assign(document.createElement('strong'), { textContent: count }),
        Object.assign(document.createElement('span'), { textContent: words }));
      button.addEventListener('click', () => calendar.changeView('listDay', cell.dataset.date));
      cell.querySelector('.fc-daygrid-day-frame')?.append(button);
    }
  }
  function tuckEarlierDays() {
    target.querySelector('.list-earlier')?.remove();
    const view = calendar.view;
    const table = target.querySelector('.fc-list-table');
    if (view.type !== 'listMonth' || !table) return;
    const todayKey = conferenceDay.format(new Date());
    const today = new Date(todayKey + 'T12:00:00');
    const inMonth = view.activeStart <= today && today < view.activeEnd;
    let past = false;
    let hidden = 0;
    for (const row of table.querySelectorAll('tbody tr')) {
      if (row.classList.contains('fc-list-day')) past = inMonth && !showEarlier && row.dataset.date < todayKey;
      row.hidden = past;
      if (past && row.classList.contains('fc-list-event')) hidden++;
    }
    if (!hidden) return;
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'button secondary list-earlier';
    more.textContent = 'Show ' + hidden + ' earlier ' + (hidden === 1 ? 'game' : 'games') + ' this month';
    more.onclick = click => {
      showEarlier = true;
      tuckEarlierDays();
      // This button is gone now, so a key press moves on to the first game it brought back.
      if (click?.detail === 0) table.querySelector('.row-open')?.focus();
    };
    table.before(more);
  }
  calendar.render();
  followPreferredView(calendar);
  // Crossing the phone width switches the List title between "2026" and "December 2026". Setting any option makes
  // FullCalendar redraw the titles; this one, the range dash, is set to its usual value, since an option set here
  // would override every view's own (so it can't be titleFormat itself).
  wideScreen.addEventListener('change', () => calendar.setOption('titleRangeSeparator', ' \u2013 '));
}

// Venue addresses come from the schools' saved venue lists, which anyone may read. Loaded once, on first use,
// as a map of "school|venue name" to address.
let venueAddressList = null;
function loadVenueAddresses() {
  return venueAddressList ??= (async () => {
    if (typeof shoreSupabase === 'undefined') return new Map();
    try {
      const url = new URL('/rest/v1/school_venues', shoreSupabase.url);
      url.searchParams.set('select', 'school_id,name,address');
      const response = await fetch(url, { signal: AbortSignal.timeout(8000),
        headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey } });
      if (!response.ok) return new Map();
      const rows = await response.json();
      return new Map(rows.filter(row => row.address).map(row => [row.school_id + '|' + row.name.trim().toLowerCase(), row.address]));
    } catch { return new Map(); }
  })();
}
// The venue's address: first a venue of a school in this game, then any school's venue with that name.
function findVenueAddress(map, location, schools = []) {
  const name = location.trim().toLowerCase();
  for (const school of schools) if (map.has(school + '|' + name)) return map.get(school + '|' + name);
  const addresses = new Set();
  for (const [key, address] of map) if (key.endsWith('|' + name)) addresses.add(address);
  return addresses.size === 1 ? [...addresses][0] : '';
}
const directionsUrl = place => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place);
// The Directions link with the dot before it, in one piece so phones can hide both (the pop-up has Directions).
function directionsPart(afterText, location, schools) {
  const part = document.createElement('span');
  part.className = 'game-directions-part';
  part.append(afterText ? ' · ' : '', createDirectionsLink(location, schools));
  return part;
}
// A small "Directions" link for game rows. It searches the venue name, then the saved address once loaded.
// Its clicks stay inside it, so a row that opens the game pop-up does not open as well.
function createDirectionsLink(location, schools) {
  const link = document.createElement('a');
  link.className = 'game-directions';
  link.textContent = 'Directions';
  link.target = '_blank';
  link.rel = 'noopener';
  link.href = directionsUrl(location);
  link.setAttribute('aria-label', 'Directions to ' + location + ' (opens in a new tab)');
  for (const type of ['click', 'keydown']) link.addEventListener(type, event => event.stopPropagation());
  loadVenueAddresses().then(map => {
    const address = findVenueAddress(map, location, schools);
    if (address) link.href = directionsUrl(location + ', ' + address);
  });
  return link;
}

// Live stream pages, which schools save in School settings and anyone may read. Loaded once, on first use, as a map
// of school to its checked link (liveStreamLink in js/live-stream-links.js, where the page loads it).
let liveStreamList = null;
function loadLiveStreams() {
  return liveStreamList ??= (async () => {
    if (typeof shoreSupabase === 'undefined') return new Map();
    try {
      const url = new URL('/rest/v1/school_live_streams', shoreSupabase.url);
      url.searchParams.set('select', 'school_id,url');
      const response = await fetch(url, { signal: AbortSignal.timeout(8000),
        headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey } });
      if (!response.ok) return new Map();
      const checked = url => typeof liveStreamLink === 'function' ? liveStreamLink(url).url : (/^https:\/\/\S+$/.test(url ?? '') ? url : '');
      return new Map((await response.json()).map(row => [row.school_id, checked(row.url)]).filter(([, url]) => url));
    } catch { return new Map(); }
  })();
}

// The game pop-up, in the viewer's frame (docs/design-guide.md), saying each thing once:
// - a bar in the game's color with the team (and Home or Away on a school page) over the date and time, and a square
//   Close. The bar is navy on conference pages; on a school page it is the school's color for a home game and paper
//   for an away game; steel when the game is postponed or canceled.
// - both schools' logos, visitors on the left, with their names faded behind them as in the List rows (or the
//   matchup in words when the logos can't be shown), then the venue and its address, the bus and early dismissal
//   times, and any notes, as plain centered lines;
// - Directions, centered, with the home school's live stream beside it when it has one, and any staff actions.
// school is a school page's slug (or a function returning the school in view, on staff pages), so the logos read from
// its side; schoolLogo is its uploaded logo, when it has one. Staff pages pass onEdit to add an Edit game button (canEdit hides it from read-only viewers), and onDelete and
// canDelete for the conference office's Delete game.
let gameDialogCount = 0;
function createGameDetails(calendar, { schoolColors = false, school = null, schoolLogo = null, onEdit = null,
  canEdit = () => true, onDelete = null, canDelete = () => false } = {}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'game-details game-card';
  const label = 'game-details-' + ++gameDialogCount;
  dialog.setAttribute('aria-labelledby', label + '-versus ' + label + '-title');
  dialog.innerHTML = `
    <div class="game-card-band">
      <div class="game-card-heading">
        <p class="game-card-team"></p>
        <h2 id="${label}-title"></h2>
      </div>
      <form method="dialog"><button class="button secondary game-card-close" aria-label="Close" title="Close" autofocus><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4.5 4.5l11 11M15.5 4.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"/></svg></button></form>
    </div>
    <div class="game-card-matchup">
      <div class="game-card-logos" aria-hidden="true" hidden></div>
      <p class="game-card-versus" id="${label}-versus"></p>
      <div class="game-card-info"></div>
    </div>
    <div class="game-card-actions">
      <a class="button primary" data-directions target="_blank" rel="noopener">Directions<span class="visually-hidden"> (opens in a new tab)</span></a>
      <a class="button dark" data-live-stream target="_blank" rel="noopener" hidden>Live stream<span class="visually-hidden"> (opens in a new tab)</span></a>
      <a class="button secondary" data-tournament-bracket hidden>View tournament bracket</a>
      <button class="button dark" type="button" data-edit hidden>Edit game</button>
      <button class="button secondary" type="button" data-delete hidden>Delete game</button>
    </div>
  `;
  calendar.after(dialog);
  // A click on the dimmed backdrop closes the pop-up.
  dialog.addEventListener?.('click', event => { if (event.target === dialog) dialog.close(); });

  let shown = 0;
  const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  const clock = value => value ? timeFormat.format(new Date('2000-01-01T' + value)) : '';
  const piece = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  return event => {
    const editButton = dialog.querySelector('[data-edit]');
    editButton.hidden = !onEdit || !canEdit();
    editButton.onclick = () => {
      dialog.close();
      onEdit(event);
    };
    // Staff pages only: the conference office can remove a divisional game it can't otherwise edit.
    const deleteButton = dialog.querySelector('[data-delete]');
    deleteButton.hidden = !onDelete || !canDelete(event);
    deleteButton.onclick = () => {
      dialog.close();
      onDelete(event);
    };
    const details = event.extendedProps;
    const game = details.game ?? {};
    const teams = game.teams ?? {};
    const sport = details.sport ?? teams.sport, gender = details.gender ?? teams.gender, level = details.level ?? teams.level;
    const status = details.status ?? game.status ?? 'Scheduled';
    const homeAway = details.home_away ?? game.home_away;
    const off = status === 'Postponed' || status === 'Canceled';

    // The bar: "Girls Varsity Soccer" (with Home or Away, the status and any tags) over "Tue, Nov 3 · 3:45 PM". Every
    // calendar page already says times are Eastern.
    const team = [gender, level, sport].filter(Boolean).join(' ');
    let rest = event.title.replace(new RegExp(' · (' + status + '|TBD)$'), '').replace(/ · TBD$/, '');
    if (team && rest.startsWith(team)) rest = rest.slice(team.length).replace(/^\s*·?\s*/, '');
    const teamLine = dialog.querySelector('.game-card-team');
    teamLine.textContent = rest ? cardTeam({ gender, level, sport }) : '';
    const badge = schoolColors && typeof createHomeAwayBadge === 'function' ? createHomeAwayBadge(homeAway) : null;
    if (badge) teamLine.append(' ', badge);
    if (status !== 'Scheduled') teamLine.append(' ', piece('span', 'game-status is-' + status.toLowerCase(), status));
    if (isScrimmage(event)) teamLine.append(' ', createScrimmageTag());
    if (isDivisional(event)) teamLine.append(' ', createDivisionalTag());
    dialog.querySelector('h2').textContent = event.start
      ? dayFormat.format(event.start) + ' · ' + (event.allDay ? 'Time TBD' : timeFormat.format(event.start))
      : 'Date to be announced';
    dialog.className = 'game-details game-card is-' + status.toLowerCase() +
      (schoolColors ? ' uses-school-colors is-' + (homeAway === 'Away' ? 'away' : 'home') : '');

    // The logos, when both sides can be named and at least one has a logo. A meet has no pairing, so it has none.
    // Every calendar page loads the school list; without it there are no logos to show. The matchup in words
    // ("@ Marlboro") stands in for the logos, and is kept for screen readers when they show.
    const logos = dialog.querySelector('.game-card-logos');
    const directory = typeof shoreSchools !== 'undefined' || typeof sampleSchools !== 'undefined';
    const inView = typeof school === 'function' ? school() : school;
    const sideData = details.meet || !directory ? null : inView ? schoolMatchupSides(event, inView, schoolLogo)?.sides : matchupSides(event);
    const showLogos = Boolean(sideData?.every(side => side.some(item => item.logo || item.name)) &&
      sideData.flat().some(item => item.logo));
    logos.hidden = !showLogos;
    if (showLogos) {
      const [away, home] = sideData.map(matchupSide);
      for (const [side, className, schoolsOnSide] of [[away, 'is-away', sideData[0]], [home, 'is-home', sideData[1]]]) {
        side.classList.add(className);
        addMatchupGhost(side, schoolsOnSide.map(item => item.name).filter(Boolean).join(' & '));
      }
      const at = piece('span', 'matchup-at', details.tournament_id && /(?:^| )vs\. /.test(event.title) ? 'vs.' : '@');
      logos.replaceChildren(away, at, home);
    }
    const versus = dialog.querySelector('.game-card-versus');
    versus.textContent = matchupParts(rest || event.title).matchup;
    splitWithTeams(versus);
    versus.className = 'game-card-versus' + (showLogos ? ' visually-hidden' : '');

    // The venue, then the times that matter to the school's own families, then notes: each a plain line.
    const place = piece('p', 'game-card-place', details.location || 'Location to be announced');
    const bus = details.bus || (game.transportation?.bus_departure ? 'Bus ' + clock(game.transportation.bus_departure) : '');
    const times = [details.pickup && 'Pickup ' + details.pickup, bus, details.earlyDismissal && 'Early dismissal ' + details.earlyDismissal]
      .filter(Boolean).join(' · ');
    const notes = (details.notes ?? game.notes ?? '')
      .replace(/(?:^|\s*·\s*)VS\/JV\s+\d+\s+quarters?\s*$/i, '').trim();
    dialog.querySelector('.game-card-info').replaceChildren(...[
      place,
      details.moved_from && piece('p', 'game-card-note', 'Originally ' + details.moved_from.text),
      times && piece('p', 'game-card-times', times),
      // A game from the conference's divisional schedule says what that means.
      isDivisional(event) && piece('p', 'game-card-note', divisionalMeaning),
      // Posted by the other school, against a school that doesn't use the calendar.
      details.not_confirmed_by && piece('p', 'game-card-note', 'Not confirmed by ' + details.not_confirmed_by),
      notes && piece('p', 'game-card-notes', notes),
    ].filter(Boolean));

    const directions = dialog.querySelector('[data-directions]');
    directions.hidden = !details.location;
    if (details.location) directions.href = directionsUrl(details.location);
    // Fill in the address and the live stream once they have loaded, unless another game was opened meanwhile.
    const opened = ++shown;
    const schools = details.schools ?? [game.school_id, game.opponent_school_id].filter(Boolean);
    if (details.location) loadVenueAddresses().then(map => {
      const address = findVenueAddress(map, details.location, schools);
      if (!address || opened !== shown) return;
      place.append(piece('span', 'game-card-address', address));
      directions.href = directionsUrl(details.location + ', ' + address);
    });
    // The home school's live stream page, for a game that is still on.
    const stream = dialog.querySelector('[data-live-stream]');
    stream.hidden = true;
    const host = sideData?.[1]?.length === 1 ? sideData[1][0].slug : (schoolColors && homeAway === 'Home' ? inView : null);
    if (host && !off && !details.moved_to) loadLiveStreams().then(map => {
      if (opened !== shown || !map.get(host)) return;
      stream.href = map.get(host);
      stream.hidden = false;
    });
    const bracket = dialog.querySelector('[data-tournament-bracket]');
    // The bracket page is switched off for now. Use "!details.tournament_id" here to bring the link back.
    bracket.hidden = true;
    if (details.tournament_id) bracket.href = 'tournament.html?id=' + encodeURIComponent(details.tournament_id) +
      (details.match_id ? '#match-' + encodeURIComponent(details.match_id) : '');
    dialog.showModal();
  };
}
