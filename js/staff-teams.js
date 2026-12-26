// Teams tab: pick a season (school year, then Fall, Winter or Spring), see the teams running that year with that
// year's games, and open a team for its schedule and posting status. A team is one record across years (so games and
// posted schedules line up), and public.team_seasons lists the years it runs. A new season starts with last year's
// teams copied over; the AD adds or removes teams for that year only. Until that table exists, every team shows
// in every year of its season. It reads what the other controllers already loaded and sends every change through their existing steps.
function startStaffTeams(client, { currentSchool, games, groups, states, links, coaches, schoolName, filterValues,
  openGame, addGame, importFor = () => {}, copyFor = () => {}, reviewTeam, unpublishTeam, postSeason = async () => 0,
  editCoach, addCoach, assignments = () => [], openAssignment = () => {},
  homeVenues = () => [], venuesFor = () => [], finishAssignments = async () => ({ failed: [] }),
  followsSchedules = () => false }) {
  const list = document.getElementById('team-list');
  const detail = document.getElementById('team-detail');
  const status = document.getElementById('teams-status');
  const form = document.getElementById('team-form');
  fillTeamSports(form.elements.sport);
  const saveTeam = document.getElementById('team-save');
  const yearLabel = document.getElementById('team-year-label');
  const yearPrev = document.getElementById('team-year-prev');
  const yearNext = document.getElementById('team-year-next');
  const seasonTabs = document.getElementById('team-season-tabs');
  const addToggle = document.getElementById('team-add-toggle');
  const postSeasonButton = document.getElementById('team-post-season');
  const dateFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  const seasons = ['Fall', 'Winter', 'Spring'];
  let selected = null;
  let selectedId = null;
  let teamRecords = [];
  // The years each team runs, as "team id|season year". Null when the yearly lists are not available.
  let teamYears = null;
  // Seasons already started (last year's teams copied) in this visit, so each is asked for once.
  const started = new Set();
  let teamRequest = 0;
  let teamsLoaded = false;
  let teamLoadFailed = false;
  let active = true;
  // The season on screen: the school year it starts in (2026 for 2026–27) and Fall, Winter or Spring.
  const opening = staffTeamSeasonNow(new Date());
  let shownYear = opening.schoolYear;
  let shownSeason = opening.season;

  function node(tag, text, className) {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (className) item.className = className;
    return item;
  }
  function button(text, className, action) {
    const item = node('button', text, 'button ' + className);
    item.type = 'button';
    item.onclick = action;
    return item;
  }
  function today() {
    const now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  }
  const when = game => new Date(game.game_date + 'T12:00');
  const pendingFor = (team, year) => assignments().filter(row => {
    const doc = row.document;
    return !row.posted_at && doc.season === team.season &&
      staffTeamGameYear(doc.season, doc.game_date) === year &&
      (doc.team_id ? doc.team_id === team.id :
        teamSportName(doc.sport, doc.gender) && teamSportName(doc.sport, doc.gender) === teamSportName(team.sport, team.gender) &&
        doc.gender === team.gender && doc.level === team.level);
  });

  async function load() {
    const request = ++teamRequest;
    const school = currentSchool();
    if (!school) return;
    teamsLoaded = false;
    teamLoadFailed = false;
    saveTeam.disabled = true;
    status.textContent = 'Loading teams…';
    const [{ data, error }, years] = await Promise.all([client.from('teams')
      .select('id,sport,gender,level,season').eq('school_id', school.slug)
      .order('season').order('sport').order('gender').order('level'),
    Promise.resolve(client.from('team_seasons').select('team_id,season_year').eq('school_id', school.slug))
      .catch(() => ({ error: true }))]);
    if (!active || request !== teamRequest) return;
    teamYears = years?.error || !Array.isArray(years?.data) ? null
      : new Set(years.data.map(row => row.team_id + '|' + row.season_year));
    if (error) {
      teamsLoaded = false;
      teamLoadFailed = true;
      teamRecords = [];
      status.textContent = 'Teams could not load. Team changes are unavailable; refresh to try again.';
    } else {
      teamsLoaded = true;
      teamLoadFailed = false;
      teamRecords = data;
      if (status.textContent === 'Loading teams…' ||
          status.textContent === 'Teams could not load. Team changes are unavailable; refresh to try again.') {
        status.textContent = '';
      }
    }
    saveTeam.disabled = !teamsLoaded;
    render();
  }

  // "Girls Varsity Basketball", without repeating Girls when the sport was saved as "Girls Basketball".
  const teamSport = team => String(team.sport ?? '').replace(new RegExp('^' + (team.gender ?? '') + ' ', 'i'), '');
  const staffTeamLabel = team => [team.gender, team.level, teamSport(team)].join(' ');

  // A team is one sport, gender, level and season. The publish records also carry its year.
  // If those have not loaded, teams are still listed from the saved games, without a publish status.
  function teams() {
    const all = games();
    const byId = new Map(all.map(game => [game.id, game]));
    const knownIds = new Set();
    const registered = teamRecords.map(team => ({
      id: team.id, key: 'team:' + team.id, group: null, ...team,
      label: staffTeamLabel(team) + ' · ' + team.season,
      games: all.filter(game => game.team_id === team.id),
    }));
    const fromGroups = groups().map(group => ({
      id: group.team_id, key: group.team_id + '|' + group.season_year, group,
      label: publicationTeamLabel({ ...group, sport: teamSport(group) }),
      sport: group.sport, gender: group.gender, level: group.level, season: group.season,
      games: group.games.filter(entry => entry.draft).map(entry => byId.get(entry.id)).filter(Boolean),
    }));
    if (fromGroups.length) {
      for (const team of fromGroups) knownIds.add(team.id);
      return sort([...fromGroups, ...registered.filter(team => !knownIds.has(team.id))]);
    }
    const derived = new Map();
    for (const game of all) {
      const team = game.teams;
      const key = [team.sport, team.gender, team.level, team.season].join('|');
      if (!derived.has(key)) {
        derived.set(key, { id: game.team_id, key: 'team:' + game.team_id, group: null, ...team,
          label: staffTeamLabel(team) + ' · ' + team.season, games: [] });
      }
      derived.get(key).games.push(game);
    }
    for (const team of registered) {
      if (!derived.has([team.sport, team.gender, team.level, team.season].join('|'))) derived.set(team.key, team);
    }
    return sort([...derived.values()]);
  }
  // A team's schedule always reads in date order, then start time (TBD last on its day).
  function byDate(first, second) {
    return (first.game_date ?? '').localeCompare(second.game_date ?? '') ||
      (first.start_time ?? '99').localeCompare(second.start_time ?? '99');
  }

  function sort(items) {
    for (const team of items) team.games?.sort(byDate);
    const levels = ['Varsity', 'JV', 'Freshman'];
    return items.sort((a, b) => seasons.indexOf(a.season) - seasons.indexOf(b.season) || a.sport.localeCompare(b.sport) ||
      a.gender.localeCompare(b.gender) || levels.indexOf(a.level) - levels.indexOf(b.level) || a.key.localeCompare(b.key));
  }

  function publishState(team) {
    const group = team.group;
    if (!group) return { text: '', tone: '' };
    if (!group.published_at) return { text: 'Not posted', tone: 'is-draft' };
    if (group.pending_count) return { text: group.pending_count + (group.pending_count === 1 ? ' change' : ' changes') + ' not posted', tone: 'is-draft' };
    return { text: 'Posted', tone: 'is-public' };
  }
  // A quiet note when the other school lists an upcoming game differently, from the match check's reason ("Time,
  // Location doesn't match"). Overview shows it as an alert. Nothing is blocked, and a school that hasn't entered the game, gets no note. Neither does a game where either school follows other schools' schedules.
  function otherListing(game) {
    const link = links() instanceof Map && links().get(game.id);
    const [, details] = (link && !link.linked && game.status === 'Scheduled' && game.game_date >= today() &&
      /^(.+) doesn['’]t match$/.exec(link.reason)) || [];
    if (!details || followsSchedules(game.opponent_school_id) || followsSchedules(currentSchool()?.slug)) return '';
    const words = details.toLowerCase().split(', ');
    return opponentName(game) + ' lists a different ' + (words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' : '') + words.at(-1) + '.';
  }
  // The opponent's name alone: Home/Away has its own tag. Imported names sometimes start with "vs", "at" or "@".
  const opponentName = game => String(schoolName(game.opponent_school_id) || game.opponent_name || 'Opponent')
    .replace(/^\s*(vs\.?|at|@)\s+/i, '');
  // Every team in a multi-team event (js/staff-opponent-search.js), or the one opponent.
  const allOpponents = game => typeof matchupOpponents === 'function'
    ? matchupOpponents(game, opponentName(game), schoolName) : opponentName(game);
  const opponent = game => (game.home_away === 'Home' ? 'vs. ' : 'at ') + allOpponents(game);

  const runs = (id, year) => !teamYears || teamYears.has(id + '|' + year);
  // The season's teams, each with that year's games and posting record. Teams come from the team list; if it has
  // not loaded, from the saved games. The key matches the posting record's, so Post schedule finds it.
  function seasonTeams(season = shownSeason, schoolYear = shownYear) {
    const year = staffTeamSeasonYear(season, schoolYear);
    const all = games();
    const byId = new Map();
    for (const team of teamRecords) if (team.season === season && (runs(team.id, year) || pendingFor(team, year).length)) byId.set(team.id, team);
    // A team with games that year runs that year, even before the list catches up.
    for (const game of all) {
      if (game.teams?.season === season && !byId.has(game.team_id) && game.game_date &&
        staffTeamGameYear(season, game.game_date) === year) {
        byId.set(game.team_id, teamRecords.find(team => team.id === game.team_id) ?? { id: game.team_id, ...game.teams });
      }
    }
    const listed = groups();
    return sort([...byId.values()].map(team => ({
      ...team, id: team.id, key: team.id + '|' + year, season, season_year: year,
      group: listed.find(group => group.team_id === team.id && group.season_year === year) ?? null,
      label: staffTeamLabel(team) + ' · ' + staffTeamSeasonLabel(season, year),
      games: all.filter(game => game.team_id === team.id && game.game_date &&
        staffTeamGameYear(season, game.game_date) === year),
      assignments: pendingFor(team, year),
    })));
  }

  // A team with games families can't see yet: never posted, changed since, or waiting from the conference.
  const needsPosting = team => Boolean(team.assignments?.length || (team.group && (!team.group.published_at || team.group.pending_count)));

  // The year arrows and the three season buttons, each with its number of teams.
  function renderSeasons() {
    yearLabel.textContent = shownYear + '–' + String(shownYear + 1).slice(-2);
    // The arrows reach from last school year to next, and to any year with saved games.
    const years = games().filter(game => game.game_date && game.teams?.season)
      .map(game => staffTeamSchoolYear(game.teams.season, staffTeamGameYear(game.teams.season, game.game_date)));
    years.push(...assignments().filter(row => !row.posted_at).map(({ document: doc }) =>
      staffTeamSchoolYear(doc.season, staffTeamGameYear(doc.season, doc.game_date))));
    const first = Math.min(opening.schoolYear - 1, ...years);
    const last = Math.max(opening.schoolYear + 1, ...years);
    yearPrev.disabled = shownYear <= first;
    yearNext.disabled = shownYear >= last;
    seasonTabs.replaceChildren(...seasons.map(season => {
      const inSeason = seasonTeams(season, shownYear), count = inSeason.length;
      // Work waiting in another season shows on its button, so nobody has to open each one to find it.
      const waiting = inSeason.filter(needsPosting).length;
      const item = button('', 'secondary team-season', () => {
        shownSeason = season;
        selected = selectedId = null;
        status.textContent = '';
        render();
      });
      item.append(node('span', staffTeamSeasonLabel(season, staffTeamSeasonYear(season, shownYear))),
        node('small', (count === 1 ? '1 team' : count + ' teams') + (waiting ? ' · ' + waiting + ' to post' : '')));
      item.setAttribute('aria-pressed', String(season === shownSeason));
      return item;
    }));
  }

  // One row per team: Team, Games, Next game, Posted, for the season on screen.
  function summary(teamsIn) {
    const pending = teamsIn.flatMap(team => team.assignments ?? []);
    const upcoming = [...teamsIn.flatMap(team => team.games), ...pending.map(row => row.document)].filter(game => game.game_date >= today())
      .sort((a, b) => a.game_date.localeCompare(b.game_date))[0];
    const total = teamsIn.reduce((sum, team) => sum + team.games.length, pending.length);
    // A mark stands for the words; the words stay for screen readers and on hover.
    const mark = (symbol, className, words) => {
      const host = node('span', undefined, 'team-tags');
      const flag = node('span', symbol, className);
      flag.title = words;
      flag.setAttribute('aria-hidden', 'true');
      host.append(flag, node('span', words, 'visually-hidden'));
      return host;
    };
    // Posted: a check when the schedule is on the public site, "Edits" when some changes are not posted yet,
    // "No" when it has never been posted. A team with no games that year shows a dash.
    const team = teamsIn[0];
    let tags = node('span', '—', 'team-meta team-posted');
    if (pending.length) tags = mark('NOT POSTED', 'team-tag is-draft', pending.length + ' conference games not posted');
    else if (team.group?.published_at && team.group.pending_count) tags = mark('Edits', 'team-tag is-draft', publishState(team).text);
    else if (team.group?.published_at) tags = mark('✓', 'team-flag is-done', 'Posted');
    else if (team.group) tags = mark('No', 'team-tag is-draft', 'Not posted');
    tags.classList.add('team-posted');
    const count = node('span', String(total), 'team-meta team-count');
    // On a phone the column labels are hidden, so the number carries its own word.
    count.dataset.unit = total === 1 ? ' game' : ' games';
    return { cells: [count,
      node('span', upcoming ? shortDate.format(when(upcoming)) : '—', 'team-meta team-next'), tags] };
  }
  function teamRow(team) {
    const open = node('button', undefined, 'team-row');
    open.type = 'button';
    open.dataset.team = team.key;
    open.append(node('strong', staffTeamLabel(team)), ...summary([team]).cells);
    open.onclick = () => {
      selected = team.key;
      selectedId = team.id;
      status.textContent = '';
      render();
      document.getElementById('team-title').focus();
    };
    return open;
  }

  function renderList(all) {
    const head = node('li', undefined, 'team-columns');
    head.setAttribute('aria-hidden', 'true');
    head.append(node('span', 'Team'), node('span', 'Games'), node('span', 'Next game'), node('span', 'Posted'));
    const rows = all.map(team => {
      const row = node('li');
      row.append(teamRow(team));
      return row;
    });
    list.replaceChildren(...(rows.length ? [head, ...rows] : []));
    if (!all.length) {
      list.append(node('li', 'No ' + shownSeason.toLowerCase() + ' teams yet. Choose Add a team to set them up.', 'staff-empty'));
    }
  }

  // One row per game, in date order: date, day and time, Home/Away, opponent (with any tags), venue, Edit.
  // seasonUnposted: the whole season isn't public yet, which the banner above the schedule says once, so the
  // rows carry no per-game tag. On a posted schedule only the games with unposted changes are marked.
  function gameRow(game, seasonUnposted = false, assignment = null) {
    const row = node('li', undefined, game.home_away === 'Away' ? 'is-away' : '');
    if (assignment) row.classList.add('is-assignment');
    const date = node('time', shortDate.format(when(game)));
    date.dateTime = game.game_date;
    const time = game.start_time ? timeFormat.format(new Date(game.game_date + 'T' + game.start_time)) : 'TBD';
    const whenCell = node('span', undefined, 'team-game-when');
    whenCell.append(node('small', dateFormat.format(when(game)).split(',')[0]), node('b', time));
    const homeAway = ['Home', 'Away'].includes(game.home_away)
      ? node('span', game.home_away, 'home-away-badge is-' + game.home_away.toLowerCase()) : node('span');
    homeAway.classList.add('team-game-side');
    // "vs." for a home game and "@" for an away game, before the opponent, beside the Home/Away tag.
    const title = node('strong', undefined, 'team-game-opponent');
    if (['Home', 'Away'].includes(game.home_away)) title.append(node('span', game.home_away === 'Home' ? 'vs.' : '@', 'team-game-at'), ' ');
    // An away meet with more teams: the host here, the others on a small line below ("with Marlboro & Wall").
    const others = typeof extraOpponentNames === 'function' ? extraOpponentNames(game, schoolName) : [];
    if (game.home_away === 'Away' && others.length) {
      title.append(opponentName(game), node('small', 'with ' + joinTeamNames(others), 'game-with'));
    } else title.append(allOpponents(game));
    if (game.game_type === 'Scrimmage') title.append(' ', node('span', 'Scrimmage', 'scrimmage-tag'));
    const state = assignment ? null : states().map.get(game.id);
    if (assignment) title.append(' ', node('span', 'NOT POSTED', 'staff-tag is-pending'));
    if (state && !seasonUnposted) title.append(' ', node('span', state === 'Draft' ? 'New' : 'Changed', 'staff-tag is-pending'));
    if (game.status !== 'Scheduled') title.append(' ', node('span', game.status, 'staff-tag is-' + game.status.toLowerCase()));
    const venue = node('span', game.location || '', 'team-game-venue');
    const edit = button(assignment ? 'Finish assignment' : 'Edit', 'secondary', () => assignment ? openAssignment(assignment) : openGame(game));
    edit.setAttribute('aria-label', (assignment ? 'Finish assignment for ' : 'Edit ') + shortDate.format(when(game)) + ' ' + opponent(game));
    row.append(date, whenCell, homeAway, title, venue, edit);
    const listing = assignment ? '' : otherListing(game);
    if (listing) row.append(node('small', listing, 'team-game-note'));
    return row;
  }
  function section(title, ...children) {
    const host = node('section', undefined, 'staff-section');
    host.append(node('h4', title), ...children);
    return host;
  }

  function renderDetail(team) {
    const group = team.group;
    const back = button('← All teams', 'secondary', () => {
      const key = selected;
      const id = selectedId;
      selected = selectedId = null;
      status.textContent = '';
      render();
      [...list.querySelectorAll('.team-row')].find(row => row.dataset.team === key || row.dataset.team === id)?.focus();
    });
    back.id = 'team-back';
    const heading = node('h4', team.label, 'team-heading');
    heading.id = 'team-title';
    heading.tabIndex = -1;
    // One posting status for the whole season, above the schedule: a yellow banner with Post schedule when families
    // can't see it (or some changes), a quiet line when it's posted.
    const term = staffTeamSeasonLabel(team.season, team.season_year);
    const seasonUnposted = Boolean(group && !group.published_at);
    const gameCount = team.games.length === 1 ? '1 game' : team.games.length + ' games';
    const stateLine = node('div', undefined, 'team-state');
    if (seasonUnposted || group?.pending_count) {
      stateLine.classList.add('team-post-banner');
      const words = node('p');
      words.append(node('strong', seasonUnposted ? term + ' isn’t posted yet.'
        : group.pending_count + (group.pending_count === 1 ? ' change isn’t' : ' changes aren’t') + ' posted yet.'),
      ' ', seasonUnposted ? 'Families can’t see ' + (team.games.length === 1 ? 'this game' : 'these ' + gameCount) + '.'
        : 'Families still see the earlier version. The changed games are marked below.');
      const publish = button(seasonUnposted ? 'Post schedule' : 'Post changes', 'primary', () => reviewTeam(team.key));
      publish.id = 'team-post-schedule';
      stateLine.append(words, publish);
    } else if (group?.published_at) {
      stateLine.append(node('span', '✓ Posted', 'team-posted-line'), team.assignments?.length
        ? ' Families can see this schedule, except the ' + (team.assignments.length === 1 ? 'conference game' : team.assignments.length + ' conference games') +
          ' below. Finish and post ' + (team.assignments.length === 1 ? 'it.' : 'them.')
        : ' Families can see this schedule.');
    }
    const actions = node('div', undefined, 'actions');
    actions.append(button('Add game', 'primary', () => addGame(team)));
    // Season setup for this one team: its whole schedule from a CSV or PDF, or copied from another team.
    actions.append(button('Import schedule', 'secondary', () => importFor(team)));
    actions.append(button('Copy schedule', 'secondary', () => copyFor(team)));
    if (group?.published_at) actions.append(button('Take down…', 'secondary', () => unpublishTeam(team.key)));
    if (team.id) {
      // With yearly lists, a team leaves this year only; other years keep it. Without them, the whole team goes.
      const yearly = Boolean(teamYears);
      const removeLabel = yearly ? 'Remove from ' + term : 'Remove team';
      const remove = button(removeLabel, 'secondary', () => {
        if (remove.disabled) return;
        if (remove.dataset.confirm !== 'yes') {
          remove.dataset.confirm = 'yes';
          remove.textContent = 'Confirm removal';
          remove.classList.add('is-danger');
          return;
        }
        remove.disabled = true;
        return yearly ? removeFromYear(team) : removeTeam(team);
      });
      // This year's games or posted schedule keep it on this year's list (any year's, for the whole team).
      const inUse = Boolean(team.assignments?.length) || (yearly ? Boolean(team.games.length || team.group)
        : games().some(game => game.team_id === team.id) || groups().some(item => item.team_id === team.id));
      remove.disabled = !teamsLoaded || inUse;
      remove.setAttribute('aria-label', (yearly ? 'Remove ' + staffTeamLabel(team) + ' from ' + term : 'Remove ' + team.label));
      actions.append(remove);
      if (inUse) {
        actions.append(node('span', yearly
          ? 'This team has games, conference assignments or a posted schedule in ' + term + '.'
          : 'This team has games or a posted schedule in at least one year. Remove those first to remove the team.',
        'team-remove-hint'));
      }
    }
    const head = node('div', undefined, 'team-head');
    head.append(back, heading, stateLine, actions);

    const parts = [head];
    // The conference's games for this team, finished together: times and locations in one table (js/staff-assignment-bulk.js).
    if (team.assignments?.length) {
      parts.push(buildAssignmentTable({ assignments: team.assignments, homeVenues, venuesFor, schoolName,
        finish: finishAssignments, openOne: openAssignment, existingGames: team.games ?? [] }));
    }
    const schedule = node('ul', undefined, 'game-list staff-attention team-games');
    // Earliest game first, by date and then start time (a game with no time yet sorts first that day).
    const orderedGames = [...team.games].sort((a, b) => (a.game_date + (a.start_time ?? '')).localeCompare(b.game_date + (b.start_time ?? '')));
    schedule.append(...(orderedGames.length ? orderedGames.map(game => gameRow(game, seasonUnposted))
      : [node('li', 'No games yet.', 'staff-empty')]));
    parts.push(section('Schedule', schedule));

    // Coaches are shown only while coach lists are switched on.
    detail.replaceChildren(...parts);
    if (!coaches()) return;
    const assigned = coaches().filter(coach => coach.coach_teams.some(item => sameTeam(item, team)));
    const coachList = node('ul', undefined, 'team-coaches');
    coachList.append(...(assigned.length ? assigned.map(coach => {
      const row = node('li');
      const edit = button('Edit', 'secondary', () => editCoach(coach.id));
      edit.setAttribute('aria-label', 'Edit coach ' + (coach.name || coach.email));
      row.append(node('strong', coach.name || coach.email), node('span', coach.name ? coach.email : ''), edit);
      return row;
    }) : [node('li', 'No coach listed for this team.', 'staff-empty')]));
    const coachActions = node('div', undefined, 'actions');
    coachActions.append(button('Add a coach', 'secondary', () => addCoach(team)));
    parts.push(section('Coaches', coachList, coachActions));

    detail.replaceChildren(...parts);
  }

  // Opening a school year starts each of its seasons (this year or later) with last year's teams of that season,
  // the first time only. Asked once per visit; the database copies only when a season is first started, so a list
  // the AD has already changed (or a season that only has a team from a game saved early) is never filled in twice.
  async function startYear() {
    const school = currentSchool();
    if (!school || !teamsLoaded || !teamYears) return;
    const schoolYear = shownYear;
    const due = seasons.filter(season => {
      const year = staffTeamSeasonYear(season, schoolYear);
      const key = school.slug + '|' + season + '|' + year;
      if (started.has(key) || year < staffTeamSeasonYear(season, opening.schoolYear)) return false;
      if (!teamRecords.some(team => team.season === season && teamYears.has(team.id + '|' + (year - 1)))) return false;
      started.add(key);
      return true;
    });
    if (!due.length) return;
    const results = await Promise.all(due.map(season => client.rpc('start_team_season',
      { p_school: school.slug, p_season: season, p_year: staffTeamSeasonYear(season, schoolYear) })));
    if (!active || currentSchool()?.slug !== school.slug) return;
    const copied = due.map((season, index) => [season, results[index].error ? null : results[index].data])
      .filter(([, count]) => count);
    if (results.some(result => result.error)) {
      status.textContent = 'Last year’s teams could not be copied. Add this year’s teams with Add a team.';
      return;
    }
    if (!copied.length) return;
    await load();
    if (schoolYear !== shownYear) return;
    status.textContent = 'Started ' + schoolYear + '–' + String(schoolYear + 1).slice(-2) + ' with last year’s teams (' +
      copied.map(([season, count]) => season + ' ' + count).join(', ') + '). Remove any that aren’t running this year.';
  }

  function render() {
    const all = seasonTeams();
    const team = all.find(item => item.key === selected) ?? all.find(item => item.id === selectedId);
    if (team) selected = team.key;
    else selected = selectedId = null;
    renderSeasons();
    // The season list offers Add a team; a team's page has that team's own actions instead.
    if (addToggle) addToggle.hidden = Boolean(team);
    syncPostSeason(team ? [] : all);
    if (team && !form.hidden) { form.hidden = true; addToggle?.setAttribute('aria-expanded', 'false'); }
    // A team's import box belongs to its page; back on the list it closes.
    const importBox = document.getElementById('import-section');
    if (!team && importBox) importBox.hidden = true;
    list.hidden = Boolean(team);
    detail.hidden = !team;
    const inbox = document.getElementById('teams-builder-inbox');
    if (inbox) inbox.hidden = Boolean(team) || !assignments().length;
    if (team) renderDetail(team);
    else { detail.replaceChildren(); renderList(all); }
    startYear();
  }
  // Post season: shown on the season list when some of its teams have games families can't see yet (never posted,
  // or changed since). It names the season and how many teams will post.
  function syncPostSeason(all) {
    if (!postSeasonButton) return;
    const waiting = all.filter(team => team.group && (!team.group.published_at || team.group.pending_count));
    postSeasonButton.hidden = !waiting.length;
    const label = staffTeamSeasonLabel(shownSeason, staffTeamSeasonYear(shownSeason, shownYear));
    postSeasonButton.textContent = 'Post ' + label + (waiting.length ? ' (' + waiting.length + (waiting.length === 1 ? ' team)' : ' teams)') : '');
    postSeasonButton.onclick = async () => {
      const offered = await postSeason(shownSeason, staffTeamSeasonYear(shownSeason, shownYear), label);
      if (!offered) status.textContent = 'Everything in ' + label + ' is already posted.';
    };
  }

  function moveYear(step) {
    shownYear += step;
    selected = selectedId = null;
    status.textContent = '';
    render();
  }
  yearPrev.onclick = () => moveYear(-1);
  yearNext.onclick = () => moveYear(1);

  // Takes a team off one year's list. If no year, game or posted schedule is left, the team record goes too.
  async function removeFromYear(team) {
    const school = currentSchool();
    if (!school || !teamsLoaded) return;
    const term = staffTeamSeasonLabel(team.season, team.season_year);
    const { data, error } = await client.from('team_seasons').delete()
      .eq('team_id', team.id).eq('season_year', team.season_year).eq('school_id', school.slug).select('team_id');
    if (!active || currentSchool()?.slug !== school.slug) return;
    if (error || !data?.length) {
      status.textContent = 'The team was not taken off ' + term + '. It may have games or a posted schedule that year; refresh and try again.';
      return;
    }
    const elsewhere = [...teamYears].some(item => item.startsWith(team.id + '|') && item !== team.id + '|' + team.season_year) ||
      games().some(game => game.team_id === team.id) || groups().some(item => item.team_id === team.id);
    if (!elsewhere) await client.from('teams').delete().eq('id', team.id).eq('school_id', school.slug).select('id');
    selected = selectedId = null;
    await load();
    if (teamsLoaded) status.textContent = staffTeamLabel(team) + ' was taken off ' + term + '. Other years are unchanged.';
  }

  async function removeTeam(team) {
    const school = currentSchool();
    if (!school || !teamsLoaded) return;
    const { data, error } = await client.from('teams').delete()
      .eq('id', team.id).eq('school_id', school.slug).select('id');
    if (!active || currentSchool()?.slug !== school.slug) return;
    if (error || !data?.length) {
      status.textContent = error?.code === '23503'
        ? 'This team still has games or a posted schedule. Remove its games and take down its schedule first.'
        : error
          ? 'The team could not be removed. Check its schedule or refresh and try again.'
          : 'The team was not removed. Refresh the list and try again.';
      return;
    }
    selected = selectedId = null;
    await load();
    if (teamsLoaded) status.textContent = team.label + ' was removed.';
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (!teamsLoaded || !currentSchool()) return;
    const sport = form.elements.sport.value;
    if (!teamSports.includes(sport)) {
      status.textContent = 'Choose a sport from the conference list.';
      return;
    }
    const gender = form.elements.gender.value;
    const season = form.elements.season.value;
    const levels = [...form.querySelectorAll('[name="level"]:checked')].map(input => input.value);
    if (!levels.length) {
      status.textContent = 'Select at least one level.';
      return;
    }
    const school = currentSchool();
    const year = staffTeamSeasonYear(season, shownYear);
    const term = staffTeamSeasonLabel(season, year);
    const existing = level => teamRecords.find(team => teamSportName(team.sport, team.gender) === sport &&
      team.gender === gender && team.level === level && team.season === season);
    // With yearly lists, a team the school already has is added back to this year; only new teams are created.
    const duplicates = levels.filter(level => existing(level) && (!teamYears || runs(existing(level).id, year)));
    if (duplicates.length) {
      status.textContent = 'Already on the team list for ' + (teamYears ? term : 'this season') + ': ' + duplicates.join(', ') + '.';
      return;
    }
    saveTeam.disabled = true;
    const fresh = levels.filter(level => !existing(level));
    let error = null, created = [];
    if (fresh.length) {
      const insert = client.from('teams').insert(fresh.map(level => ({ school_id: school.slug, sport, gender, level, season })));
      ({ data: created, error } = teamYears ? await insert.select('id') : await insert);
    }
    if (!error && teamYears) {
      const ids = [...levels.filter(existing).map(level => existing(level).id), ...(created ?? []).map(team => team.id)];
      ({ error } = await client.from('team_seasons').insert(ids.map(id => ({ school_id: school.slug, team_id: id, season_year: year }))));
    }
    if (!active || currentSchool()?.slug !== school.slug) return;
    if (error) {
      saveTeam.disabled = false;
      status.textContent = error.code === '23505'
        ? 'One of those teams was already added. Refresh the list and try again.'
        : 'The teams could not be added. Check the entries and try again.';
      return;
    }
    form.reset();
    form.elements.season.value = season;
    shownSeason = season;
    await load();
    if (teamsLoaded) status.textContent = (levels.length === 1 ? 'Team added' : levels.length + ' teams added') +
      (teamYears ? ' to ' + term + '.' : '.');
  };

  return {
    render,
    load,
    // Every team with its games, for the Schedule tab's team picker.
    all: () => teams(),
    loadState() { return teamsLoaded ? 'ready' : teamLoadFailed ? 'error' : 'loading'; },
    listedTeams() {
      return teamRecords.map(({ id, sport, gender, level, season }) => ({ id, sport, gender, level, season }));
    },
    sports() {
      const unique = new Map();
      for (const team of teamRecords) {
        const sport = team.sport.trim();
        const key = sport.toLocaleLowerCase();
        if (sport && !unique.has(key)) unique.set(key, sport);
      }
      return [...unique.values()].sort((first, second) => first.localeCompare(second));
    },
    // Open the team page a conference assignment belongs to (the My Teams notice's "Go to Sport Page"),
    // switching to its season and school year first. Returns false when no listed team matches.
    otherListing,
    openForAssignment(assignment) {
      const doc = assignment?.document;
      if (!doc?.season || !doc.game_date) return false;
      const year = staffTeamGameYear(doc.season, doc.game_date);
      const schoolYear = staffTeamSchoolYear(doc.season, year);
      const team = seasonTeams(doc.season, schoolYear).find(item => item.assignments.includes(assignment));
      if (!team) return false;
      shownSeason = doc.season;
      shownYear = schoolYear;
      selected = team.key;
      selectedId = team.id;
      status.textContent = '';
      render();
      document.getElementById('team-title')?.focus();
      return true;
    },
    // From Overview's "not on the public schedule": the season with teams to post, or the team itself when only one is.
    // The season already on screen comes first, then the current one or the next ones, then earlier ones.
    openForUnposted() {
      const waiting = groups().filter(group => !group.published_at || group.pending_count)
        .map(group => ({ group, order: staffTeamSchoolYear(group.season, group.season_year) * 3 + seasons.indexOf(group.season) }))
        .sort((a, b) => a.order - b.order);
      if (!waiting.length) return false;
      const now = opening.schoolYear * 3 + seasons.indexOf(opening.season), shown = shownYear * 3 + seasons.indexOf(shownSeason);
      const { group } = waiting.find(item => item.order === shown) ?? waiting.find(item => item.order >= now) ?? waiting.at(-1);
      shownSeason = group.season;
      shownYear = staffTeamSchoolYear(group.season, group.season_year);
      selected = waiting.length === 1 ? group.team_id + '|' + group.season_year : null;
      selectedId = waiting.length === 1 ? group.team_id : null;
      status.textContent = '';
      return true;
    },
    setStatus(text) { status.textContent = text; },
    reset() {
      teamRequest++;
      teamsLoaded = false;
      teamLoadFailed = false;
      teamRecords = [];
      saveTeam.disabled = true;
      selected = selectedId = null;
      status.textContent = '';
      list.replaceChildren();
      detail.replaceChildren();
    },
    stop() {
      active = false;
      teamRequest++;
      form.onsubmit = null;
      yearPrev.onclick = yearNext.onclick = null;
      if (postSeasonButton) postSeasonButton.onclick = null;
    },
    // Add a team opens with the season on screen already chosen.
    shownSeason: () => shownSeason,
  };
}

// Seasons by date: Fall from July through November, Winter December through February, Spring March through June.
// A school year is named by the year it starts in (2026 for 2026–27).
function staffTeamSeasonNow(date) {
  const year = date.getFullYear(), month = date.getMonth() + 1;
  const schoolYear = month >= 7 ? year : year - 1;
  const season = month >= 7 && month <= 11 ? 'Fall' : month === 12 || month <= 2 ? 'Winter' : 'Spring';
  return { schoolYear, season };
}
// The year a season's schedule is filed under, as the database does: Fall and Winter by the year they start,
// Spring by the year it is played.
const staffTeamSeasonYear = (season, schoolYear) => season === 'Spring' ? schoolYear + 1 : schoolYear;
const staffTeamSchoolYear = (season, seasonYear) => season === 'Spring' ? seasonYear - 1 : seasonYear;
function staffTeamGameYear(season, date) {
  const [year, month] = date.split('-').map(Number);
  const start = month >= 7 ? year : year - 1;
  return season === 'Spring' ? start + 1 : start;
}
const staffTeamSeasonLabel = (season, year) =>
  season === 'Winter' ? 'Winter ' + year + '–' + String(year + 1).slice(-2) : season + ' ' + year;
