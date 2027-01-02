// Builds school directories, logo backdrops and upcoming-game previews.
const scheduleRetry = document.getElementById('schedule-retry');
if (scheduleRetry) scheduleRetry.onclick = () => location.reload();
// Sport names are normalized here so public pages share one small icon set.
const sportIconNames = new Set(['football', 'basketball', 'baseball', 'soccer', 'lacrosse', 'wrestling', 'track', 'swimming', 'volleyball', 'tennis', 'hockey', 'golf', 'fieldhockey', 'gymnastics', 'bowling', 'cheer', 'fencing']);
function sportIconName(sport) {
  const name = String(sport || '').toLowerCase();
  if (name.includes('field hockey')) return 'fieldhockey';
  if (name.includes('ice hockey')) return 'hockey';
  if (name.includes('cross country') || name.includes('track')) return 'track';
  if (name.includes('softball')) return 'baseball';
  if (name.includes('cheer')) return 'cheer';
  for (const icon of sportIconNames) if (name.includes(icon)) return icon;
  return null;
}
function createSportIcon(sport) {
  const name = sportIconName(sport);
  if (!name) return null;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  svg.classList.add('sport-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  use.setAttribute('href', 'assets/icons/sports.svg#' + name);
  svg.append(use);
  return svg;
}

function teamLabel(game) {
  return [game.gender, game.level, game.sport].join(' ');
}

function createHomeAwayBadge(homeAway) {
  if (homeAway !== 'Home' && homeAway !== 'Away') return null;
  const badge = document.createElement('span');
  badge.className = 'home-away-badge is-' + homeAway.toLowerCase();
  badge.textContent = homeAway;
  return badge;
}

// A school's initials for the conference face-off block: the saved list (data/school-directory.js) first, then
// built from the name for a school outside it ("Freehold Township" → "FT", "Lakewood" → "LAK").
function schoolInitials(slug, name) {
  const saved = typeof shoreSchoolInitials !== 'undefined' ? shoreSchoolInitials[slug] : '';
  if (saved) return saved;
  const words = String(name ?? '').replace(/\b(High School|HS)\b/gi, '').split(/[\s-]+/).filter(word => /^\p{L}/u.test(word));
  if (!words.length) return '';
  return (words.length === 1 ? words[0].slice(0, 3) : words.slice(0, 4).map(word => word[0]).join('')).toUpperCase();
}

// Picks black or white text so it stays readable on a school's chosen color.
function readableInk(hex) {
  const value = parseInt(hex.slice(1), 16);
  const [red, green, blue] = [value >> 16, (value >> 8) & 255, value & 255].map(channel => {
    channel /= 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? '#000000' : '#ffffff';
}

// Fills a hero with a faint, staggered repeat of a logo, like a signing-day backdrop.
function buildLogoWall(host, src, rows = 9, perRow = 26, logoBackground = 'transparent') {
  host.querySelector('.logo-wall')?.remove();
  const wall = document.createElement('div');
  wall.className = 'logo-wall';
  wall.dataset.logoBackground = logoBackground;
  wall.setAttribute('aria-hidden', 'true');
  for (let row = 0; row < rows; row++) {
    const line = document.createElement('div');
    line.className = 'logo-wall-row';
    for (let index = 0; index < perRow; index++) {
      const logo = document.createElement('img');
      logo.src = src;
      logo.alt = '';
      line.append(logo);
    }
    wall.append(line);
  }
  host.classList.add('has-logo-wall');
  host.prepend(wall);
}

for (const host of document.querySelectorAll('[data-logo-wall]')) {
  buildLogoWall(host, host.dataset.logoWall);
}

// showChanged keeps postponed and canceled games in the list, each with a status label before the matchup.
// Next games use the calendar's colors. The date block on a school page is the school color for a home
// game and its accent for an away game; on conference pages it is navy. A postponed or canceled game's
// block turns grey on a school page, or yellow or red on a conference page, with its label before the title.
// Each row opens the same game pop-up as the calendar, and has a Directions link when it has a venue.
// Phones float a page's Subscribe link in the bottom right corner (css/site.css). Its close button hides it until the
// page is opened again.
document.querySelector?.('.subscribe-close')?.addEventListener('click', event => { event.currentTarget.parentElement.hidden = true; });

let upcomingDetails = null;
// A games list in the calendars' List layout: on wider screens a steel date row over each day's games, on phones a
// date block on each row (css/site.css). Each row is the calendar's own (js/calendar.js), from the school's side on a
// school page, and opens the same pop-up.
function renderMatchupList(list, games, school = null, schoolLogo = null) {
  const dayName = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
  const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
  const month = new Intl.DateTimeFormat('en-US', { month: 'short' });
  const piece = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  const items = [];
  let shownDay = '';
  for (const game of games) {
    const date = game.start.slice(0, 10);
    const noon = new Date(date + 'T12:00');
    if (date !== shownDay) {
      shownDay = date;
      items.push(piece('li', 'matchup-day', dayName.format(noon) + ' · ' + monthDay.format(noon)));
    }
    // The pop-up and the row read a calendar event; a list game carries the same fields.
    const event = { title: game.title, allDay: !game.start.includes('T'), startStr: game.start,
      start: new Date(game.start.includes('T') ? game.start : game.start + 'T12:00'), extendedProps: game };
    // A school page colors each date block by home or away, as its calendar does.
    const item = piece('li', 'matchup-item' + (school ? (game.home_away === 'Away' ? ' is-away' : ' is-home') : '') +
      (game.status && game.status !== 'Scheduled' ? ' is-' + game.status.toLowerCase() : ''));
    const block = piece('time', 'list-date');
    block.dateTime = date;
    block.append(piece('span', 'list-date-weekday', weekday.format(noon)), piece('span', 'list-date-month', month.format(noon)), ' ',
      piece('span', 'list-date-day', String(noon.getDate())));
    const parts = splitTeamTitle(game.title, game);
    const row = school ? schoolMatchupRow(event, parts, school, schoolLogo) : conferenceMatchupRow(event, parts);
    item.append(block, row ?? piece('div', 'matchup-plain', game.title));
    if (upcomingDetails) {
      // The row's button is for keyboards and screen readers (rowOpenButton in js/calendar.js). Its click reaches the
      // row, which opens the pop-up for a click anywhere except the Directions link.
      item.prepend(rowOpenButton('View details: ' + game.title));
      item.classList.add('is-openable');
      item.addEventListener('click', click => {
        if (click.target.closest('a')) return;
        // Focus the button on a mouse click too, so closing the pop-up comes back to this row.
        item.querySelector('.row-open').focus({ preventScroll: true });
        upcomingDetails(event);
      });
    }
    items.push(item);
  }
  list.replaceChildren(...items);
}
// limit is even: wide screens show the games two to a row (css/site.css), so an even count fills every row.
// day lists every game on that one day ("2026-12-24") instead; empty is the line shown when there are none.
// matchups draws the games as the calendars' List rows (see renderMatchupList); schoolLogo is a school page's uploaded
// logo, when it has one.
function renderUpcoming(events, { showChanged = false, school = null, limit = 4, day = null,
  empty = 'No upcoming games are listed.', matchups = false, schoolLogo = null } = {}) {
  const list = document.getElementById('upcoming');
  if (!upcomingDetails && typeof createGameDetails === 'function') upcomingDetails = createGameDetails(list, { schoolColors: Boolean(school), school, schoolLogo });
  const now = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
  const scheduled = game => !game.status || game.status === 'Scheduled';
  // "Moved" notes mark an old date on the calendar; they are not games.
  const games = events.filter(game => !game.moved_to && (showChanged || scheduled(game)) &&
    (day ? game.start.slice(0, 10) === day : game.start.slice(0, 10) >= now))
    .sort((first, second) => first.start.localeCompare(second.start)).slice(0, day ? undefined : limit);
  if (!games.length) {
    const item = document.createElement('li');
    item.className = 'empty-schedule';
    item.textContent = empty;
    list.replaceChildren(item);
    return;
  }
  if (matchups && typeof conferenceMatchupRow === 'function') {
    renderMatchupList(list, games, school, schoolLogo);
    return;
  }

  const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  list.replaceChildren(...games.map(game => {
    const row = document.createElement('li');
    const date = document.createElement('time');
    const title = document.createElement('strong');
    const details = document.createElement('span');
    const start = new Date(game.start.slice(0, 10) + 'T12:00');
    date.dateTime = game.start;
    date.textContent = dateFormat.format(start);
    if (school) row.classList.add(game.home_away === 'Away' ? 'is-away' : 'is-home');
    if (!scheduled(game)) row.classList.add('is-' + game.status.toLowerCase());
    // Away games read "@ Colts Neck", as on the calendar.
    // The team goes on its own line above the matchup, as in the calendar list.
    const parts = typeof splitTeamTitle === 'function' ? splitTeamTitle(game.title, game) : { team: '', matchup: game.title };
    const matchupText = text => (parts.team ? splitTeamTitle(text, game).matchup : text).replace(/(^| )at (?=\S)/, '$1@ ');
    if (scheduled(game)) {
      title.append(matchupText(game.title));
      details.textContent = [game.start.includes('T') ? timeFormat.format(new Date(game.start)) : 'TBD',
        game.location, game.bus,
        game.earlyDismissal && 'Early dismissal ' + game.earlyDismissal].filter(Boolean).join(' · ');
    } else {
      // Calendar titles end with " · Postponed"; here the status leads, so drop that ending.
      const label = document.createElement('em');
      const matchup = document.createElement('span');
      label.className = 'game-status is-' + game.status.toLowerCase();
      label.textContent = game.status;
      matchup.textContent = matchupText(game.title.endsWith(' · ' + game.status) ? game.title.slice(0, -game.status.length - 3) : game.title);
      title.append(label, ' ', matchup);
      details.textContent = ['Was ' + (game.start.includes('T') ? timeFormat.format(new Date(game.start)) : 'TBD'),
        game.location, game.earlyDismissal && 'Early dismissal ' + game.earlyDismissal].filter(Boolean).join(' · ');
    }
    if (game.location && typeof directionsPart === 'function') details.append(directionsPart(true, game.location, game.schools));
    if (parts.team) title.prepend(cardTeamLine(parts.team));
    // A game from the conference's divisional schedule carries the Divisional tag here too.
    if (typeof isDivisional === 'function' && isDivisional(game)) title.append(' ', createDivisionalTag());
    row.append(date, title, details);
    if (upcomingDetails) {
      // The pop-up reads a calendar event; a list game carries the same fields.
      const open = () => upcomingDetails({ title: game.title, allDay: !game.start.includes('T'),
        start: new Date(game.start.includes('T') ? game.start : game.start + 'T12:00'), extendedProps: game });
      // The matchup is a real button for keyboards and screen readers; a click anywhere else on the row
      // opens the same pop-up, except on the Directions link, which stops its own click.
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'game-open';
      button.setAttribute('aria-haspopup', 'dialog');
      button.append(...title.childNodes);
      title.append(button);
      row.classList.add('is-openable');
      row.addEventListener('click', event => {
        if (!event.target.closest('a')) open();
      });
    }
    return row;
  }));
}

// Favorite schools, saved in this browser (no account): the Schools page lists them first, and each school's page has a
// star to add or remove it (js/school.js).
const favoriteSchoolsKey = 'shore-favorite-schools';
function readFavoriteSchools() {
  try {
    const saved = JSON.parse(localStorage.getItem(favoriteSchoolsKey) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter(slug => typeof slug === 'string') : []);
  } catch {
    return new Set();
  }
}
function saveFavoriteSchools(favorites) {
  try { localStorage.setItem(favoriteSchoolsKey, JSON.stringify([...favorites])); } catch { /* Storage is off: the stars last this visit. */ }
}

const directory = document.getElementById('school-directory');
if (directory) {
  const search = document.getElementById('school-search');
  const schools = Object.entries(typeof shoreSchools !== 'undefined' ? shoreSchools : sampleSchools).sort(([, first], [, second]) =>
    first.name.localeCompare(second.name));
  // Favorites: a star on each school saves it in this browser (no account), and starred schools are listed first, under
  // Favorites. Starring doesn't move a school right away, so the list never jumps under a visitor's finger; it moves
  // the next time the list is drawn (a later visit, or a search).
  const favoriteList = document.getElementById('school-favorites');
  const favoriteGroup = document.getElementById('favorite-schools');
  const hint = document.getElementById('favorite-hint');
  const reset = document.getElementById('directory-reset');
  const otherHeading = document.getElementById('other-schools');
  reset?.querySelector('button').addEventListener('click', () => {
    search.value = '';
    showSchools();
    search.focus();
  });
  const favorites = new Set([...readFavoriteSchools()].filter(slug => schools.some(([known]) => known === slug)));
  search.addEventListener('input', showSchools);
  showSchools();
  if (hint) hint.hidden = favorites.size > 0;

  function favoriteStar(slug, school, item) {
    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'favorite-star';
    star.ariaLabel = 'Favorite ' + school.name;
    const show = () => {
      const on = favorites.has(slug);
      star.textContent = on ? '\u2605' : '\u2606';
      star.ariaPressed = String(on);
      star.title = on ? 'Remove from favorites' : 'Add to favorites';
      item.className = on ? 'is-favorite' : '';
    };
    show();
    star.addEventListener('click', () => {
      if (favorites.has(slug)) favorites.delete(slug);
      else favorites.add(slug);
      saveFavoriteSchools(favorites);
      show();
      if (hint) {
        hint.hidden = false;
        hint.textContent = favorites.has(slug) ? school.name + ' is saved. Favorites are listed first.'
          : school.name + ' is no longer a favorite.';
      }
    });
    return star;
  }

  function showSchools() {
    const normalize = text => text.toLowerCase().replace(/\./g, '').replace(/[-\s]+/g, ' ').trim().replace(/\bst\b/g, 'saint');
    const query = normalize(search.value);
    const matches = schools.filter(([slug, school]) => normalize(school.name).includes(query)
      || schoolInitials(slug, school.name).toLowerCase() === query);
    if (reset) reset.hidden = matches.length > 0;
    if (hint) hint.hidden = !matches.length || favorites.size > 0;
    document.getElementById('directory-count').textContent =
      matches.length ? matches.length + (matches.length === 1 ? ' school' : ' schools') : 'No schools match your search.';
    // Starred schools go in their own list above the rest, when the page has one.
    const starred = favoriteList ? matches.filter(([slug]) => favorites.has(slug)) : [];
    if (otherHeading) otherHeading.hidden = starred.length === matches.length;
    if (favoriteList) favoriteList.replaceChildren(...starred.map(schoolCard));
    if (favoriteGroup) favoriteGroup.hidden = !starred.length;
    directory.classList?.add('is-drawn');
    directory.replaceChildren(...matches.filter(entry => !starred.includes(entry)).map(schoolCard));
  }
  function schoolCard([slug, school]) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    const logo = document.createElement('img');
    const label = document.createElement('span');
    const note = document.createElement('small');
    link.href = 'school.html?school=' + encodeURIComponent(slug);
    // The school's colors sit on the whole card, so the star reads well when the card fills with them.
    item.style.setProperty('--card-color', school.color);
    item.style.setProperty('--card-ink', readableInk(school.color));
    logo.src = school.logo || 'assets/logos/' + slug + '.png';
    logo.alt = '';
    logo.width = logo.height = 48;
    logo.loading = 'lazy';
    logo.decoding = 'async';
    label.textContent = school.name;
    note.textContent = 'View school schedule →';
    label.append(note);
    link.append(logo, label);
    item.append(link, favoriteStar(slug, school, item));
    return item;
  }
}

// Browser-tab icon: the conference logo by default, or a school's logo on its own pages.
function setPageIcon(src) {
  const icon = document.getElementById('page-icon');
  if (icon) icon.href = src || 'assets/logos/shore-conference.svg';
}
