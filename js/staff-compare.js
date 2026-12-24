// A game that doesn't match the other school's: finds that school's posted entry and shows the two side by side, with
// "Use theirs" to fill the editor from it. It reads the other school's public schedule, the one families see, so a
// change that school has saved but not posted isn't here. It saves nothing itself.

const compareSport = team => sportKey(team?.sport);
const compareDay = day => new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
  .format(new Date(day + 'T12:00:00Z'));
const compareTime = time => {
  if (!time) return 'TBD';
  const [hour, minute] = String(time).split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
};

// The other school's entry for this game: same sport, gender and level, against this school. The same date comes first
// (the one that agrees most, as the match check picks it), then the nearest date within two weeks that this school
// has no game of its own on. `events` is the other school's public schedule; `ownDates` are this team's other dates.
function findOtherEntry(events, game, school, ownDates = []) {
  const other = game.opponent_school_id || game.opponent_directory_slug;
  const time = value => String(value ?? '').slice(0, 5);
  const entries = (events ?? []).filter(event => event.school === other && event.schools?.includes(school) && !event.moved_to &&
    !event.tournament_id && compareSport(event) === compareSport(game.teams) && event.gender === game.teams.gender && event.level === game.teams.level)
    .map(event => ({ game_date: event.start.slice(0, 10), start_time: event.start.slice(11, 16) || null, location: event.location ?? '',
      home_away: event.home_away, game_type: event.game_type ?? 'Game', status: event.status }));
  const score = entry => (time(entry.start_time) === time(game.start_time)) + (entry.location === game.location) +
    (entry.home_away !== game.home_away) + (entry.status === 'Scheduled' ? 4 : 0);
  const sameDay = entries.filter(entry => entry.game_date === game.game_date).sort((a, b) => score(b) - score(a))[0];
  if (sameDay) return sameDay;
  const away = entry => Math.abs(Date.parse(entry.game_date) - Date.parse(game.game_date)) / 86400000;
  return entries.filter(entry => away(entry) <= 14 && entry.status === 'Scheduled' && !ownDates.includes(entry.game_date))
    .sort((a, b) => away(a) - away(b))[0] ?? null;
}

// One line per detail that must agree. Home and Away should be opposite, so each side is compared as "who hosts".
function compareGameEntries(game, entry, names) {
  const host = (row, self, other) => row.home_away === 'Home' ? self : other;
  const rows = [
    ['Date', compareDay(game.game_date), compareDay(entry.game_date)],
    ['Time', compareTime(game.start_time), compareTime(entry.start_time)],
    ['Location', game.location || 'None', entry.location || 'None'],
    ['Home team', host(game, names.own, names.other), host(entry, names.other, names.own)],
    ['Type', game.game_type ?? 'Game', entry.game_type],
  ];
  if (entry.status !== 'Scheduled') rows.push(['Status', game.status, entry.status]);
  return rows.map(([label, own, theirs]) => ({ label, own, theirs, differs: own !== theirs }));
}

// What "Use theirs" puts in the editor. Home and Away become the opposite of the other school's.
function otherEntryValues(entry) {
  return { game_date: entry.game_date, start_time: entry.start_time, location: entry.location, game_type: entry.game_type,
    home_away: entry.home_away === 'Home' ? 'Away' : 'Home' };
}

function startStaffCompare({ currentSchool, schoolName, games, useTheirs, load = school => loadPublicCalendar({ scope: 'school', school }) }) {
  // Each school's schedule is asked for once a minute at most, however many games it has here.
  const loaded = new Map();
  function schedule(slug) {
    const kept = loaded.get(slug);
    if (kept && Date.now() - kept.at < 60000) return kept.request;
    const request = Promise.resolve(load(slug));
    loaded.set(slug, { at: Date.now(), request });
    request.catch(() => loaded.delete(slug));
    return request;
  }
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };

  // The panel for one unmatched game; it fills in when the other school's schedule arrives.
  function panel(game) {
    const host = node('div', '', 'game-compare');
    const slug = game.opponent_school_id || game.opponent_directory_slug;
    const own = currentSchool();
    if (!slug || !own) return host;
    const other = schoolName(slug) || 'the other school';
    host.append(node('p', 'Loading what ' + other + ' posted…', 'staff-hint'));
    schedule(slug).then(({ events }) => {
      const dates = games().filter(item => item.id !== game.id && item.team_id === game.team_id).map(item => item.game_date);
      const entry = findOtherEntry(events, game, own.slug, dates);
      if (!entry) {
        host.replaceChildren(node('p', 'This game isn’t on ' + other + '’s posted schedule. Ask them to add it.'));
        return;
      }
      const rows = compareGameEntries(game, entry, { own: own.name, other });
      const table = node('table');
      const head = node('thead'), headRow = node('tr'), body = node('tbody');
      for (const text of ['', 'You', other]) {
        const cell = node(text ? 'th' : 'td', text);
        if (text) cell.scope = 'col';
        headRow.append(cell);
      }
      head.append(headRow);
      for (const row of rows) {
        const line = node('tr', '', row.differs ? 'is-different' : '');
        const label = node('th', row.label);
        label.scope = 'row';
        line.append(label, node('td', row.own), node('td', row.theirs));
        body.append(line);
      }
      table.append(head, body);
      const fixable = rows.some(row => row.differs && row.label !== 'Status');
      if (!fixable) {
        host.replaceChildren(table, node('p', other + ' may have a newer version that isn’t posted yet. Ask them to post it.', 'staff-hint'));
        return;
      }
      const use = node('button', 'Use theirs', 'button secondary');
      use.type = 'button';
      use.setAttribute('aria-label', 'Use ' + other + '’s details for ' + compareDay(game.game_date));
      use.onclick = () => useTheirs(game, otherEntryValues(entry), other);
      host.replaceChildren(table, use);
    }).catch(() => host.replaceChildren(node('p', 'What ' + other + ' posted couldn’t load. Refresh to try again.', 'staff-hint')));
    return host;
  }
  return { panel, reset: () => loaded.clear() };
}
