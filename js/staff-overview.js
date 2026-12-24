// Schedule totals and unlinked games, plus upcoming scheduled buses for the Transportation tab.
function startStaffOverview(client, { currentSchool, gameTitle, canEdit, openEditor, onLinks }) {
  const stats = document.getElementById('overview-stats');
  const linkList = document.getElementById('link-list');
  const busSection = document.getElementById('bus-section');
  const busList = document.getElementById('bus-list');
  const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  let links = null;
  let games = [];
  let request = 0;
  let active = true;

  function todayKey() {
    const today = new Date();
    return today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' +
      String(today.getDate()).padStart(2, '0');
  }

  function note(text) {
    const item = document.createElement('li');
    item.className = 'staff-empty';
    item.textContent = text;
    return item;
  }

  function row(game, reason) {
    const item = document.createElement('li');
    const date = document.createElement('time');
    const title = document.createElement('strong');
    const details = document.createElement('span');
    const start = new Date(game.game_date + 'T12:00');
    date.dateTime = game.game_date;
    date.textContent = dateFormat.format(start);
    title.textContent = gameTitle(game);
    details.textContent = [game.start_time ? timeFormat.format(new Date(game.game_date + 'T' + game.start_time)) : 'TBD',
      game.location].join(' · ');
    const flag = document.createElement('em');
    flag.className = 'staff-reason';
    flag.textContent = reason;
    details.append(flag);
    item.append(date, title, details);
    if (canEdit()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button secondary';
      button.textContent = 'Edit';
      button.setAttribute('aria-label', 'Edit ' + title.textContent);
      button.onclick = () => openEditor(game);
      item.append(button);
    }
    return item;
  }

  function stat(label, count, tone) {
    const item = document.createElement('li');
    item.className = count && tone ? 'is-' + tone : '';
    const number = document.createElement('strong');
    number.textContent = count ?? '–';
    item.append(number, label);
    return item;
  }

  function render(visible = games) {
    games = visible;
    const upcoming = games.filter(game => game.game_date >= todayKey());
    const checked = links instanceof Map;
    const platformGames = upcoming.filter(game => checked
      ? links.has(game.id)
      : game.opponent_school_id);
    const unlinked = checked ? platformGames.filter(game => links.get(game.id) && !links.get(game.id).linked) : [];
    const linked = checked ? platformGames.filter(game => links.get(game.id)?.linked).length : null;
    const scheduledBuses = upcoming.filter(game =>
      game.status === 'Scheduled' && game.home_away === 'Away' && game.transportation?.bus_departure);

    busSection.hidden = !canEdit();
    stats.replaceChildren(
      stat('Upcoming games', upcoming.length),
      stat('Matched with opponent', linked, 'linked'),
      stat('Not matched', checked ? unlinked.length : null, 'problem'),
    );

    if (links === null) linkList.replaceChildren(note('Checking which games match…'));
    else if (!checked) linkList.replaceChildren(note('Match checks are not set up yet.'));
    else linkList.replaceChildren(...(unlinked.length
      ? unlinked.map(game => row(game, links.get(game.id).reason))
      : [note('Every upcoming game with a platform school in this view matches.')]));

    busList.replaceChildren(...(scheduledBuses.length
      ? scheduledBuses.map(game => row(game, 'Bus departure ' +
        timeFormat.format(new Date(game.game_date + 'T' + game.transportation.bus_departure))))
      : [note('No upcoming away games have a bus departure scheduled.')]));
  }

  async function load(visible) {
    const school = currentSchool();
    const current = ++request;
    links = null;
    render(visible);
    if (!school) return;
    // The match check compares one date at a time. The second list names games the other school has on another date;
    // before its database update there are none.
    const [{ data, error }, moved] = await Promise.all([client.rpc('game_link_status', { school: school.slug }),
      Promise.resolve(client.rpc('games_on_other_dates', { p_school: school.slug })).catch(() => ({}))]);
    if (!active || current !== request) return;
    const otherDates = new Set((Array.isArray(moved?.data) ? moved.data : []).map(item => item.game_id));
    links = error ? 'unavailable' : new Map(data.map(item => [item.game_id,
      otherDates.has(item.game_id) && !item.linked ? { ...item, reason: 'Date doesn\'t match' } : item]));
    render();
    onLinks?.();
  }

  return {
    load,
    render,
    links: () => links,
    reset() {
      request++;
      links = null;
      games = [];
    },
    stop() {
      active = false;
    },
  };
}
