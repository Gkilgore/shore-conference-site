// A team's conference assignments finished together on its My Teams page (Alexa, December 14, 2026). One row per game
// with its time and location; a bar sets every home game's time and venue at once, and every away game's time. Away
// locations start from the opponent's venue when it has only one, and home locations from the school's when it has
// only one. Save keeps the details private; Post sends every complete row to the school calendar together. A row's
// More details opens the full game editor (bus times, notes) for that one game.
// existingGames: this team's own games. A conference game on a day the team already plays is flagged on its row (the
// conference sends regardless; the AD fixes it here) and can't be posted until one of the two moves or is removed.
function buildAssignmentTable({ assignments, homeVenues = () => [], venuesFor = () => [], schoolName = () => '',
  finish = async () => ({ saved: 0, posted: 0, failed: [] }), openOne = () => {}, existingGames = [] }) {
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined && text !== null) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const ordered = [...assignments].sort((a, b) => a.document.game_date.localeCompare(b.document.game_date));
  const time = value => (value ? String(value).slice(0, 5) : '');
  const opponentOf = doc => doc.display_opponent || schoolName(doc.opponent_school_id) || doc.opponent_name || 'Opponent';
  // A location to start from: what the assignment already has, else the only venue on file for whoever hosts.
  const startingVenue = doc => {
    if (doc.location) return doc.location;
    const options = doc.home_away === 'Home' ? homeVenues() : venuesFor(doc.opponent_school_id);
    return options.length === 1 ? options[0] : '';
  };
  const clashesFor = doc => existingGames.filter(game => game.game_date === doc.game_date && game.status !== 'Canceled');
  const clock = value => {
    if (!value) return 'time TBD';
    const [hour, minute] = String(value).split(':').map(Number);
    return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
  };
  const existingLabel = game => (game.home_away === 'Home' ? 'vs. ' : '@ ') +
    (schoolName(game.opponent_school_id) || game.opponent_name || 'Opponent') + ' (' + clock(game.start_time) + ')';
  const rows = ordered.map(assignment => ({ assignment, doc: assignment.document,
    time: time(assignment.document.start_time), location: startingVenue(assignment.document), clashes: clashesFor(assignment.document) }));
  const clashing = rows.filter(row => row.clashes.length);

  const host = node('section', undefined, 'staff-section assignment-table');
  host.append(node('h4', 'Conference schedule to finish'),
    node('p', 'Set the time and location for each game, then post them to your school calendar together. Use the bars to fill every home or away game at once; any row can still be changed.', 'staff-hint'));
  if (clashing.length) {
    const notice = node('p', '', 'assignment-clash-notice');
    notice.setAttribute('role', 'note');
    notice.append(node('strong', clashing.length === 1 ? '1 conference game lands on a day this team already plays.'
      : clashing.length + ' conference games land on days this team already plays.'),
      ' Each is marked below. Move or remove one of the two games before posting it.');
    host.append(notice);
  }

  // ----- Fill bars -----
  const lists = new Map();
  const datalist = (id, names) => {
    if (!lists.has(id)) {
      const list = node('datalist');
      list.id = id;
      list.append(...names.map(name => { const option = node('option'); option.value = name; return option; }));
      lists.set(id, list);
    }
    return id;
  };
  const uid = 'assign-' + Math.random().toString(36).slice(2, 8);
  const homeList = datalist(uid + '-home', homeVenues());
  const field = (label, input) => { const wrap = node('label', undefined, 'assignment-fill-field'); wrap.append(node('span', label), input); return wrap; };
  const timeInput = value => { const input = node('input'); input.type = 'time'; input.step = 300; input.value = value; return input; };
  const homeCount = rows.filter(row => row.doc.home_away === 'Home').length, awayCount = rows.length - homeCount;
  const bars = node('div', undefined, 'assignment-fill');
  const homeTime = timeInput(''), homeVenue = node('input');
  homeVenue.type = 'text'; homeVenue.setAttribute('list', homeList); homeVenue.placeholder = 'Home venue';
  homeVenue.value = homeVenues().length === 1 ? homeVenues()[0] : '';
  const applyHome = node('button', 'Apply to ' + homeCount + ' home ' + (homeCount === 1 ? 'game' : 'games'), 'button secondary');
  applyHome.type = 'button';
  const awayTime = timeInput('');
  const applyAway = node('button', 'Apply to ' + awayCount + ' away ' + (awayCount === 1 ? 'game' : 'games'), 'button secondary');
  applyAway.type = 'button';
  if (homeCount) {
    const bar = node('div', undefined, 'assignment-fill-bar');
    bar.append(node('strong', 'All home games'), field('Time', homeTime), field('Venue', homeVenue), applyHome);
    bars.append(bar);
  }
  if (awayCount) {
    const bar = node('div', undefined, 'assignment-fill-bar');
    bar.append(node('strong', 'All away games'), field('Time', awayTime), applyAway,
      node('span', 'Locations fill in from each opponent’s venue when it has one on file.', 'assignment-fill-note'));
    bars.append(bar);
  }

  // ----- Rows -----
  const table = node('table', undefined, 'assignment-rows');
  const head = node('thead'), headRow = node('tr');
  for (const label of ['Date', 'Game', 'Time', 'Location', '']) headRow.append(node('th', label));
  head.append(headRow);
  const body = node('tbody');
  for (const row of rows) {
    const { doc } = row;
    const line = node('tr', undefined, doc.home_away === 'Home' ? 'is-home' : 'is-away');
    const date = node('td', dayFormat.format(new Date(doc.game_date + 'T12:00:00Z')), 'assignment-date');
    const game = node('td', undefined, 'assignment-game');
    game.append(node('span', doc.home_away, 'home-away-badge is-' + String(doc.home_away).toLowerCase()), ' ',
      node('strong', (doc.home_away === 'Home' ? 'vs. ' : '@ ') + opponentOf(doc)));
    if (row.clashes.length) {
      line.classList.add('has-clash');
      game.append(node('span', 'You already have a game this day: ' + row.clashes.map(existingLabel).join(', '), 'assignment-clash'));
    }
    row.timeInput = timeInput(row.time);
    row.timeInput.setAttribute('aria-label', 'Start time, ' + date.textContent + ' ' + opponentOf(doc));
    row.venueInput = node('input');
    row.venueInput.type = 'text';
    row.venueInput.value = row.location;
    row.venueInput.setAttribute('aria-label', 'Location, ' + date.textContent + ' ' + opponentOf(doc));
    row.venueInput.setAttribute('list', doc.home_away === 'Home' ? homeList
      : datalist(uid + '-' + (doc.opponent_school_id || 'other'), venuesFor(doc.opponent_school_id)));
    const timeCell = node('td'), venueCell = node('td');
    timeCell.append(row.timeInput); venueCell.append(row.venueInput);
    row.state = node('span', '', 'assignment-state');
    const more = node('button', 'More details', 'button secondary assignment-more');
    more.type = 'button';
    more.onclick = () => openOne(row.assignment);
    const last = node('td', undefined, 'assignment-actions');
    last.append(row.state, more);
    line.append(date, game, timeCell, venueCell, last);
    row.line = line;
    for (const input of [row.timeInput, row.venueInput]) input.addEventListener('input', () => { read(row); refresh(); });
    body.append(line);
  }
  table.append(head, body);
  const scroller = node('div', undefined, 'assignment-scroll');
  scroller.append(table);

  // ----- Footer -----
  const status = node('p', '', 'assignment-status');
  status.setAttribute('role', 'status');
  const save = node('button', 'Save privately', 'button secondary');
  const post = node('button', 'Post', 'button primary');
  save.type = post.type = 'button';
  const footer = node('div', undefined, 'actions assignment-footer');
  footer.append(post, save, status);

  function read(row) {
    row.time = row.timeInput.value;
    row.location = row.venueInput.value.trim();
  }
  const ready = row => Boolean(row.time && row.location) && !row.clashes.length;
  const changed = row => row.time !== time(row.doc.start_time) || row.location !== (row.doc.location || '');
  function refresh() {
    for (const row of rows) {
      row.state.textContent = row.clashes.length ? 'Clashes with a game' : ready(row) ? 'Ready'
        : !row.time && !row.location ? 'Needs time and location' : !row.time ? 'Needs time' : 'Needs location';
      row.state.className = 'assignment-state ' + (ready(row) ? 'is-ready' : 'is-missing');
    }
    const count = rows.filter(ready).length;
    post.textContent = 'Post ' + count + ' ' + (count === 1 ? 'game' : 'games') + ' to school calendar';
    post.disabled = !count;
    save.disabled = !rows.some(changed);
    const unfinished = rows.length - count - clashing.length;
    status.textContent = count === rows.length ? 'Every game is ready to post.'
      : [unfinished ? unfinished + ' of ' + rows.length + ' still need a time or location.' : '',
        clashing.length ? clashing.length + ' clash with a game this team already has.' : ''].filter(Boolean).join(' ');
  }
  function fill(side, values) {
    for (const row of rows.filter(item => item.doc.home_away === side)) {
      if (values.time) row.timeInput.value = values.time;
      if (values.location) row.venueInput.value = values.location;
      read(row);
    }
    refresh();
  }
  applyHome.onclick = () => {
    if (!homeTime.value && !homeVenue.value.trim()) { status.textContent = 'Choose a time or venue for the home games first.'; return; }
    fill('Home', { time: homeTime.value, location: homeVenue.value.trim() });
  };
  applyAway.onclick = () => {
    if (!awayTime.value) { status.textContent = 'Choose a time for the away games first.'; return; }
    fill('Away', { time: awayTime.value });
  };
  async function run(posting) {
    const chosen = posting ? rows.filter(ready) : rows.filter(changed);
    if (!chosen.length) return;
    for (const control of host.querySelectorAll('button, input')) control.disabled = true;
    status.textContent = posting ? 'Posting ' + chosen.length + ' games…' : 'Saving…';
    const result = await finish(chosen.map(row => ({ assignment: row.assignment,
      document: { ...row.doc, start_time: row.time || null, location: row.location || null } })), posting);
    for (const control of host.querySelectorAll('button, input')) control.disabled = false;
    refresh();
    if (result?.failed?.length) status.textContent = result.failed.length + ' couldn’t be saved: ' + result.failed.join('; ') + '.';
  }
  post.onclick = () => run(true);
  save.onclick = () => run(false);

  host.append(...lists.values(), bars, scroller, footer);
  refresh();
  return host;
}
