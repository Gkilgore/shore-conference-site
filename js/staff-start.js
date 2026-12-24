// Overview, the tab an AD signs in to: what needs attention (each with a button to fix it), the next games, and the
// conference tournaments' upcoming cut-off dates. It only reads what the other tabs have already loaded.

const startTeamName = team => [team?.gender, team?.level, String(team?.sport ?? '').replace(new RegExp('^' + (team?.gender ?? '') + ' ', 'i'), '')]
  .filter(Boolean).join(' ');
const startDay = date => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
const startDate = (day, options = { month: 'short', day: 'numeric' }) =>
  new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
const startTime = time => {
  if (!time) return 'Time TBD';
  const [hour, minute] = String(time).split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
};

// The things only the AD can clear, in the order to do them. `links` is the match check's answers by game id, or null
// while it is still running. Buses look two weeks ahead, the same games the Transportation tab opens on.
function staffStartAttention({ games = [], assignments = [], unposted = 0, links = null, today, title = () => '' }) {
  const end = new Date(today + 'T12:00:00Z');
  end.setUTCDate(end.getUTCDate() + 13);
  const twoWeeks = end.toISOString().slice(0, 10);
  const upcoming = games.filter(game => game.game_date >= today && game.status === 'Scheduled');
  const items = [];
  if (assignments.length) {
    const teams = [...new Set(assignments.map(row => startTeamName({ ...row.document, gender: row.team_gender || row.document.gender })))];
    items.push({ kind: 'assignments', count: assignments.length, action: 'Review games',
      title: assignments.length === 1 ? 'Conference game to post' : 'Conference games to post',
      text: teams.join(', ') + '. Finish the details, then post ' + (assignments.length === 1 ? 'it' : 'them') + ' to your calendar.' });
  }
  if (unposted) {
    items.push({ kind: 'unposted', count: unposted, action: 'Open My Teams',
      title: unposted === 1 ? 'Game not on the public schedule' : 'Games not on the public schedule',
      text: 'Families can’t see ' + (unposted === 1 ? 'it' : 'them') + ' as saved until you post the schedule.' });
  }
  const unmatched = links instanceof Map ? upcoming.filter(game => links.get(game.id) && !links.get(game.id).linked) : [];
  if (unmatched.length) {
    const [first] = unmatched;
    items.push({ kind: 'unmatched', count: unmatched.length, action: unmatched.length === 1 ? 'Check game' : 'Check games', games: unmatched,
      title: unmatched.length === 1 ? 'Game not matched with the other school' : 'Games not matched with the other school',
      text: (unmatched.length === 1 ? '' : 'The first is ') + title(first) + ', ' + startDate(first.game_date) + ': ' + links.get(first.id).reason + '.' });
  }
  const buses = upcoming.filter(game => game.home_away === 'Away' && game.game_date <= twoWeeks && !game.transportation?.bus_departure);
  if (buses.length) {
    items.push({ kind: 'buses', count: buses.length, action: buses.length === 1 ? 'Add bus' : 'Add buses', games: buses,
      title: buses.length === 1 ? 'Away game without a bus' : 'Away games without a bus',
      text: (buses.length === 1 ? '' : 'In the next 2 weeks. The first is ') + title(buses[0]) + ', ' +
        startDate(buses[0].game_date, { weekday: 'short', month: 'short', day: 'numeric' }) + '.' });
  }
  return items;
}

// The next cut-off dates on the Quick Chart, soonest first. Boys and girls with the same dates share a line.
function staffStartCutoffs(chart, today, limit = 4) {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const list = value => (Array.isArray(value) ? value : [value ?? '']).flatMap(item => {
    const [from, to = from] = String(item).split('/');
    return iso.test(from) && iso.test(to) ? [{ from, to }] : [];
  });
  const span = ({ from, to }) => from === to ? startDate(from)
    : startDate(from) + '–' + (from.slice(0, 7) === to.slice(0, 7) ? String(Number(to.slice(8))) : startDate(to));
  const rows = [];
  for (const season of chart?.seasons ?? []) for (const year of season.years ?? []) for (const entry of year.sports ?? []) {
    const cutoff = list(entry.cutoff).find(item => item.from >= today);
    if (!cutoff) continue;
    const start = list(entry.start)[0], finals = list(entry.finals).at(-1);
    const oneDay = entry.format === 'one-day';
    const next = oneDay && finals ? 'Championship ' + span({ from: start && start.from < finals.from ? start.from : finals.from, to: finals.to })
      : start ? 'Starts ' + startDate(start.from) : '';
    rows.push({ day: cutoff.from, sport: entry.sport, next, tentative: entry.flag === 'Tentative' });
  }
  rows.sort((a, b) => a.day.localeCompare(b.day) || a.sport.localeCompare(b.sport));
  const joined = [];
  for (const row of rows) {
    const [, gender, sport] = /^(Boys|Girls) (.+)$/.exec(row.sport) ?? [];
    const twin = gender && joined.find(item => item.gender && item.gender !== gender && item.base === sport &&
      item.day === row.day && item.next === row.next && item.tentative === row.tentative);
    if (twin) { twin.sport = 'Boys and Girls ' + sport; twin.gender = null; }
    else joined.push({ ...row, gender, base: sport });
  }
  return joined.slice(0, limit).map(({ day, sport, next, tentative }) => ({ day, sport, next, tentative }));
}

function startStaffStart(panel, { read, title, opponent, chart, actions, now = () => new Date() }) {
  const body = document.getElementById('staff-start-body');
  const node = (tag, className, ...content) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.append(...content.filter(item => item !== '' && item != null));
    return element;
  };
  const button = (text, className, onclick) => {
    const element = node('button', className, text);
    element.type = 'button';
    element.onclick = onclick;
    return element;
  };
  const section = (id, heading, extra, content, footer) => {
    const title = node('h4', '', heading);
    title.id = id;
    const element = node('section', 'start-section', node('div', 'start-heading', title, extra), content, footer && node('div', 'start-more', footer));
    element.setAttribute('aria-labelledby', id);
    return element;
  };
  const tag = text => node('span', 'start-tag', text);

  function attention(state, today) {
    const items = staffStartAttention({ ...state, today, title });
    const checking = state.links === null;
    const list = node('ul', 'start-list');
    for (const item of items) {
      list.append(node('li', 'start-item', node('strong', 'start-count', String(item.count)),
        node('div', 'start-words', node('h5', '', item.title), node('p', '', item.text)),
        button(item.action, 'button secondary', () => actions[item.kind](item))));
    }
    // Never say all is well before the match check has answered, or when it couldn't.
    if (checking) list.append(node('li', 'start-note', 'Checking which games match the other school…'));
    else if (!(state.links instanceof Map)) list.append(node('li', 'start-note', 'Match checks couldn’t load. Refresh to try again.'));
    else if (!items.length) list.append(node('li', 'start-note', 'You’re all caught up.'));
    return section('start-attention', 'Needs your attention', null, list);
  }

  function nextGames(state, today) {
    const list = node('ul', 'start-list');
    const games = state.games.filter(game => game.game_date >= today && game.status !== 'Canceled').slice(0, 5);
    const noBus = new Set(staffStartAttention({ ...state, today }).find(item => item.kind === 'buses')?.games.map(game => game.id));
    for (const game of games) {
      const date = node('time', 'start-date', node('span', '', startDate(game.game_date, { weekday: 'short' })), startDate(game.game_date));
      date.dateTime = game.game_date;
      const tags = [game.status === 'Postponed' && 'Postponed', noBus.has(game.id) && 'No bus yet',
        state.links instanceof Map && state.links.get(game.id)?.linked === false && 'Not matched'].filter(Boolean).map(tag);
      const row = button('', 'start-game', () => actions.game(game));
      row.append(date, node('span', 'start-words', node('span', '', startTeamName(game.teams) + (game.game_type === 'Scrimmage' ? ' (Scrimmage)' : '')),
        node('strong', '', (game.home_away === 'Home' ? 'vs. ' : '@ ') + opponent(game)),
        node('span', '', [startTime(game.start_time), game.location].filter(Boolean).join(' · '))));
      if (tags.length) row.append(node('span', 'start-tags', ...tags));
      const logo = typeof shoreSchools !== 'undefined' && shoreSchools[game.opponent_school_id]?.logo;
      if (logo) row.append(Object.assign(document.createElement('img'), { src: logo, alt: '', width: 44, height: 44 }));
      list.append(node('li', '', row));
    }
    if (!games.length) list.append(node('li', 'start-note', 'No upcoming games yet. Add one here, or import a team’s schedule in My Teams.'));
    return section('start-games', 'Next games', button('+ Add game', 'button primary', () => actions.add()), list,
      button('See the full schedule', 'start-link', () => actions.schedule()));
  }

  function cutoffs(today) {
    const list = node('ul', 'start-list');
    const rows = staffStartCutoffs(chart(), today);
    for (const row of rows) {
      const date = node('time', 'start-cutoff', startDate(row.day));
      date.dateTime = row.day;
      list.append(node('li', 'start-item', date, node('div', 'start-words', node('h5', '', row.sport), node('p', '', row.next)),
        row.tentative ? tag('Tentative') : null));
    }
    if (!rows.length) list.append(node('li', 'start-note', 'No upcoming cut-off dates on the Quick Chart.'));
    return section('start-cutoffs', 'Tournament cut-off dates', null, list, button('See the Quick Chart', 'start-link', () => actions.chart()));
  }

  function render() {
    if (!body || panel.hidden) return;
    const state = read();
    if (!state.ready) {
      body.replaceChildren(node('p', 'start-note', state.failed ? 'The schedule could not load. Refresh to try again.' : 'Loading your schedule…'));
      return;
    }
    const today = startDay(now());
    body.replaceChildren(attention(state, today), node('div', 'start-columns', nextGames(state, today), cutoffs(today)));
  }
  return { render };
}
