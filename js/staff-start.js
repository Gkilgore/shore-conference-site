// Overview, the tab staff sign in to. An AD sees what needs attention (each with a button to fix it), the next games, and
// the conference tournaments' upcoming cut-off dates; it only reads what the other tabs have already loaded. The
// conference office sees requests and applications to answer, how far schools have got with the schedules it sent, and
// the same cut-off dates.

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

// The things only the AD can clear, in the order to do them. Buses look two weeks ahead, the same games the
// Transportation tab opens on. `differs` says how the other school lists a game ("Colts Neck lists a different time."),
// or nothing. When both schools run their schedules here, both ADs see that alert (Greg, December 24, 2026). It never
// blocks anything, never shows the other school's version, and a game only one school has entered is left alone. A different date counts too (games_on_other_dates).
function staffStartAttention({ games = [], assignments = [], unposted = 0, differs = () => '', today, title = () => '' }) {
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
  const different = upcoming.filter(game => differs(game));
  if (different.length) {
    const [first] = different, one = different.length === 1;
    // Several games are listed, each with its own way in: one the other school has to correct stays here, and must not
    // stand in front of the rest.
    items.push({ kind: 'different', count: different.length, action: one ? 'Check game' : '', games: different,
      title: one ? 'Game the other school lists differently' : 'Games the other schools list differently',
      text: one ? title(first) + ', ' + startDate(first.game_date) + '. ' + differs(first) + ' Correct yours if it’s wrong.'
        : 'Choose a game to check it. Correct yours if it’s wrong.',
      lines: one ? [] : different.map(game => ({ game, name: title(game) + ', ' + startDate(game.game_date), note: differs(game) })) });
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

// What only the conference office can clear. requests: schools that asked for full access; applications: Gold Pass
// applications waiting for a decision; drafts: schedules started in Schedule Builder and not sent.
function staffOfficeAttention({ requests = [], applications = [], drafts = [] }) {
  const some = names => names.length > 3 ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more' : names.join(', ');
  const items = [];
  if (requests.length) items.push({ kind: 'requests', count: requests.length, action: requests.length === 1 ? 'Review request' : 'Review requests',
    title: requests.length === 1 ? 'School asking for full access' : 'Schools asking for full access', text: some(requests.map(school => school.name)) + '.' });
  if (applications.length) items.push({ kind: 'goldPass', count: applications.length, action: 'Open Gold Pass',
    title: applications.length === 1 ? 'Gold Pass application waiting' : 'Gold Pass applications waiting',
    text: some(applications.map(item => item.applicant_name + ' (' + (item.school_name ?? item.school_id) + ')')) + '.' });
  if (drafts.length) items.push({ kind: 'drafts', count: drafts.length, action: 'Open schedules',
    title: drafts.length === 1 ? 'Schedule not sent yet' : 'Schedules not sent yet', text: some(drafts.map(row => scheduleShortTitle(row.document))) + '.' });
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

  // The games under one alert, a few at first.
  let showAllLines = false;
  function attentionLines(item) {
    const list = node('ul', 'start-lines');
    const shown = showAllLines ? item.lines : item.lines.slice(0, 4);
    for (const line of shown) {
      list.append(node('li', '', button(line.name, 'start-link', () => actions[item.kind]({ ...item, games: [line.game] })), node('span', '', line.note)));
    }
    if (shown.length < item.lines.length) {
      list.append(node('li', '', button('Show ' + (item.lines.length - shown.length) + ' more', 'start-link', () => {
        showAllLines = true;
        render();
        body.querySelectorAll('.start-lines button')[shown.length]?.focus();
      })));
    }
    return list;
  }

  function attentionList(items) {
    const list = node('ul', 'start-list');
    for (const item of items) {
      list.append(node('li', 'start-item', node('strong', 'start-count', String(item.count)),
        node('div', 'start-words', node('h5', '', item.title), node('p', '', item.text), item.lines?.length ? attentionLines(item) : null),
        item.action ? button(item.action, 'button secondary', () => actions[item.kind](item)) : null));
    }
    return list;
  }
  function attention(state, today) {
    const items = staffStartAttention({ ...state, today, title });
    const list = attentionList(items);
    // Never say all is well before the check of the other schools' entries has answered, or when it couldn't.
    if (state.checking) list.append(node('li', 'start-note', 'Checking how the other schools list your games…'));
    else if (state.checkFailed) list.append(node('li', 'start-note', 'The other schools’ listings couldn’t be checked. Refresh to try again.'));
    else if (!items.length) list.append(node('li', 'start-note', 'You’re all caught up.'));
    return section('start-attention', 'Needs your attention', null, list);
  }

  function officeAttention(state) {
    const items = staffOfficeAttention(state);
    const list = attentionList(items);
    if (state.missing?.length) list.append(node('li', 'start-note', state.missing.join(' and ') + ' couldn’t be checked. Refresh to try again.'));
    else if (!items.length) list.append(node('li', 'start-note', 'You’re all caught up.'));
    return section('start-attention', 'Needs your attention', null, list);
  }

  // The schedules sent most recently, each with how many schools have posted and which haven't.
  function sentSchedules(state) {
    const list = node('ul', 'start-list');
    const sent = (state.sent ?? []).slice(0, 5);
    for (const row of sent) {
      const { text, waiting } = scheduleProgress((state.progress ?? []).filter(item => item.build_id === row.id));
      const names = waiting.map(school => school.school_name);
      const line = button('', 'start-game is-schedule', () => actions.sent(row));
      line.append(node('span', 'start-words', node('strong', '', scheduleShortTitle(row.document)), node('span', '', text || 'Sent to ADs'),
        names.length ? node('span', '', 'Waiting on ' + (names.length > 3 ? names.slice(0, 3).join(', ') + ' and ' + (names.length - 3) + ' more' : names.join(', ')) + '.') : ''));
      list.append(node('li', '', line));
    }
    if (!sent.length) list.append(node('li', 'start-note', state.sent ? 'No schedules sent to ADs yet.' : 'Sent schedules couldn’t load. Refresh to try again.'));
    return section('start-sent', 'Sent schedules', button('Schedule Builder', 'button primary', () => actions.builder()), list,
      button('See all sent schedules', 'start-link', () => actions.sent(null)));
  }

  function nextGames(state, today) {
    const list = node('ul', 'start-list');
    const games = state.games.filter(game => game.game_date >= today && game.status !== 'Canceled').slice(0, 5);
    const noBus = new Set(staffStartAttention({ ...state, today }).find(item => item.kind === 'buses')?.games.map(game => game.id));
    for (const game of games) {
      const date = node('time', 'start-date', node('span', '', startDate(game.game_date, { weekday: 'short' })), startDate(game.game_date));
      date.dateTime = game.game_date;
      const tags = [game.status === 'Postponed' && 'Postponed', noBus.has(game.id) && 'No bus yet'].filter(Boolean).map(tag);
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
      body.replaceChildren(node('p', 'start-note', state.failed ? 'The schedule could not load. Refresh to try again.' : state.office ? 'Loading…' : 'Loading your schedule…'));
      return;
    }
    const today = startDay(now());
    if (state.office) {
      body.replaceChildren(officeAttention(state), node('div', 'start-columns', sentSchedules(state), cutoffs(today)));
      return;
    }
    body.replaceChildren(attention(state, today), node('div', 'start-columns', nextGames(state, today), cutoffs(today)));
  }
  return { render };
}

// What the office's Overview shows, read when it opens. A part that can't be read is named instead of looking clear.
// mayManageAccess: this account has Staff access, where requests are answered.
async function readOfficeStart(client, store, mayManageAccess) {
  const [access, gold, builds, progress] = await Promise.all([
    mayManageAccess ? client.rpc('read_platform_access') : { data: { schools: [] } },
    client.rpc('read_gold_pass_applications', { p_school: null }),
    store.list().catch(() => null), store.progress(),
  ]);
  return { ready: true, office: true, progress,
    missing: [access.error && 'Access requests', gold.error && 'Gold Pass applications', !builds && 'saved schedules'].filter(Boolean),
    requests: (access.data?.schools ?? []).filter(school => school.request),
    applications: (gold.data?.applications ?? []).filter(item => item.status === 'submitted'),
    drafts: builds?.filter(row => row.state === 'draft'), sent: builds?.filter(row => row.state === 'sent') };
}
