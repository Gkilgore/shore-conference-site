// Selects published schedule fields and serializes subscription calendars without dependencies.
// Non-ASCII characters are written as \u escapes, so a deploy that misreads the file encoding
// cannot garble them (a middle dot once arrived as "\u00c2\u00b7").
export function parseOptions(url) {
  const allowed = ['scope', 'school', 'sport', 'gender', 'level', 'season', 'search', 'format', 'view', 'tournament'];
  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key) || url.searchParams.getAll(key).length !== 1) throw new Error('Invalid calendar option.');
  }
  const options = Object.fromEntries(url.searchParams);
  options.scope ||= options.school ? 'school' : 'conference';
  if (!['school', 'conference'].includes(options.scope)) throw new Error('Choose a school or conference calendar.');
  if (options.scope === 'school' && !options.school) throw new Error('Choose a school.');
  if (options.school && !/^[a-z0-9-]{1,80}$/.test(options.school)) throw new Error('Invalid school.');
  for (const key of ['sport', 'search']) if (options[key]?.length > 100) throw new Error('Calendar option is too long.');
  for (const [key, values] of Object.entries({
    gender: ['Boys', 'Girls', 'Coed'], level: ['Varsity', 'JV', 'Freshman', 'All'], season: ['Fall', 'Winter', 'Spring'],
    format: ['ics', 'json'], view: ['upcoming'],
  })) if (options[key] && !values.includes(options[key])) throw new Error('Invalid ' + key + '.');
  if (options.tournament && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(options.tournament)) throw new Error('Invalid tournament.');
  // A page's shorter reply is for the website only. A subscribed calendar given part of a schedule would drop the rest.
  if ((options.view || options.tournament) && (options.scope !== 'conference' || options.format !== 'json')) {
    throw new Error('Invalid calendar option.');
  }
  return options;
}

// One name for a sport however a school typed it ("Boys Basketball", "basketball", "Basketball"), so a calendar for
// one sport finds all of its games. js/public-calendar.js has the same rule for the site's pages.
function sportKey(sport) {
  return String(sport ?? '').toLowerCase().replace(/[\u2019']/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(boys|girls|coed|mens|womens) /, '');
}

// "Holmdel", "Holmdel & Marlboro", "Holmdel, Marlboro & Wall".
function joinTeams(names) {
  return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
}

function matchKey(game) {
  if (!game.start_time) return null;
  const home = game.home_away === 'Home';
  return JSON.stringify([home ? game.school_id : game.opponent_school_id,
    home ? game.opponent_school_id : game.school_id, game.game_date, game.start_time, game.location,
    game.teams.sport, game.teams.gender, game.teams.level]);
}

function tournamentEvents(games, options) {
  const unique = new Map();
  for (const game of games) {
    if (!game.game_date || !game.start_time || !game.teams) continue;
    if (!unique.has(game.id) || game.revision > unique.get(game.id).revision) unique.set(game.id, game);
  }
  return [...unique.values()].flatMap(game => {
    const schools = [...new Set([game.a.school_id, game.b.school_id].filter(Boolean))];
    if (options.school && !schools.includes(options.school)) return [];
    const team = game.teams;
    const home = game.home_side === 'a' ? game.a : game.home_side === 'b' ? game.b : null;
    const away = home === game.a ? game.b : game.a;
    const opponent = game.a.school_id === options.school ? game.b : game.a;
    const pairing = options.scope === 'school'
      ? (home && home.school_id !== options.school ? 'at ' : 'vs. ') + opponent.name
      : home ? away.name + ' at ' + home.name : game.a.name + ' vs. ' + game.b.name;
    const event = {
      id: game.id, revision: game.revision, updated_at: game.updated_at,
      title: [team.gender, team.level, team.sport].join(' ') + ' \u00b7 ' + game.tournament_name +
        ' \u00b7 ' + game.match_label + ' \u00b7 ' + pairing + (game.status === 'Scheduled' ? '' : ' \u00b7 ' + game.status),
      start: game.game_date + 'T' + game.start_time, location: game.location,
      status: game.status, notes: '', school: options.scope === 'school' ? options.school : home?.school_id ?? schools[0] ?? null,
      schools, sport: team.sport, gender: team.gender, level: team.level, season: team.season,
      tournament_id: game.tournament_id, tournament_name: game.tournament_name,
      match_id: game.match_id, match_label: game.match_label, round: game.round,
      duration_minutes: game.duration_minutes, ics_start_utc: game.ics_start_utc,
    };
    if (options.scope === 'school') {
      // The database returns only this school's bus row. Also reject a foreign row if one is supplied.
      const rows = Array.isArray(game.transportation) ? game.transportation : [game.transportation];
      const bus = rows.find(row => row && (!row.school_id || row.school_id === options.school));
      if (bus) event.transportation = {
        bus_departure: bus.bus_departure, pickup_location: bus.pickup_location,
        return_time: bus.return_time, early_dismissal_time: bus.early_dismissal_time,
      };
    }
    return [event];
  });
}

// Conference meets (Greg, December 12): championships and other multi-school events the conference office posts.
// Each day is its own entry on the conference calendar and on every participating school's calendar. Moving a day
// keeps its identity, so subscribed calendars update it in place.
function meetEvents(meets, options, directory) {
  return meets.flatMap(meet => {
    const doc = meet?.document ?? {};
    const schools = (Array.isArray(doc.schools) ? doc.schools : []).filter(slug => directory.has(slug));
    if (!schools.length || (options.school && !schools.includes(options.school))) return [];
    const days = (Array.isArray(doc.days) ? doc.days : []).filter(day => day?.id && /^\d{4}-\d{2}-\d{2}$/.test(day.date ?? ''))
      .sort((a, b) => (a.date + (a.start_time ?? '')).localeCompare(b.date + (b.start_time ?? '')) || a.id.localeCompare(b.id));
    const both = doc.gender === 'Boys and Girls';
    const gender = both ? BOTH_GENDERS : doc.gender;
    return days.map((day, index) => {
      const status = day.status ?? 'Scheduled';
      return {
        id: 'meet-' + meet.id + '-' + day.id, revision: meet.revision, updated_at: meet.updated_at,
        title: [gender, doc.level, doc.sport].join(' ') + ' · ' + doc.title +
          (days.length > 1 ? ' · Day ' + (index + 1) + ' of ' + days.length : '') + (status === 'Scheduled' ? '' : ' · ' + status),
        start: day.start_time ? day.date + 'T' + day.start_time.slice(0, 5) : day.date, location: day.location ?? '',
        status, notes: [doc.notes, day.notes].filter(Boolean).join('\n'),
        school: options.scope === 'school' ? options.school : schools[0], schools,
        sport: doc.sport, gender, ...(both ? { genders: ['Boys', 'Girls'] } : {}), level: doc.level, season: doc.season,
        game_type: 'Game', meet: { id: meet.id, title: doc.title, day: index + 1, days: days.length },
      };
    });
  });
}

// "Nov 20, 3:30 PM" from a stored date and time, for the moved-game notes.
function slotText(date, time) {
  const day = new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (!time) return day + ', time TBD';
  const [hour, minute] = time.split(':');
  return day + ', ' + (Number(hour) % 12 || 12) + ':' + minute + (Number(hour) < 12 ? ' AM' : ' PM');
}

// A boys' and a girls' entry that match in everything but gender, notes and bus show once as "Boys & Girls"
// (Greg, December 12). The combined entry keeps each team's notes and bus times; any other difference shows both.
export const BOTH_GENDERS = 'Boys & Girls';
// Only these sports combine unless the conference office changes the list (table calendar_combined_sports).
export const DEFAULT_COMBINED_SPORTS = ['Swimming', 'Track', 'Cross Country', 'Bowling', 'Fencing', 'Wrestling'];
// "Girls Winter Track and Field" is Track, as the team sport list reads it.
function sportName(sport) {
  const name = sportKey(sport);
  return /^((spring|winter|indoor|outdoor) )?track( (and|&) field)?$/.test(name) ? 'track' : name === 'cheer' ? 'cheerleading' : name;
}
// A title is [DEMO] + team name ("Girls Varsity Girls Swimming" for an older team spelling) + the matchup.
// Returns what comes before and after the team name, or null if the title has another shape.
function titleParts(event) {
  const team = [event.gender, event.level, event.sport].join(' ');
  const at = event.title.indexOf(team);
  return at < 0 ? null : [event.title.slice(0, at), event.title.slice(at + team.length)];
}
const plainSport = sport => String(sport ?? '').replace(/^(boys|girls) /i, '');
function combineGenders(events, combinedSports) {
  const sports = new Set(combinedSports.map(sportName));
  const key = event => JSON.stringify([titleParts(event), event.start, event.location, event.status, event.school,
    event.home_away ?? null, event.schools, sportName(event.sport), event.level, event.season, event.game_type ?? null,
    event.listed_by?.school ?? null, event.not_confirmed_by ?? null, Boolean(event.matched), Boolean(event.divisional), Boolean(event.builder_default),
    event.moved_from?.text ?? null, event.moved_to?.text ?? null, event.tournament_id ?? null, event.match_id ?? null]);
  const waiting = new Map(), partners = new Map();
  for (const event of events) {
    if ((event.gender !== 'Boys' && event.gender !== 'Girls') || !sports.has(sportName(event.sport)) || !titleParts(event)) continue;
    const other = waiting.get(key(event));
    if (!other) waiting.set(key(event), event);
    else if (other.gender !== event.gender) {
      waiting.delete(key(event));
      partners.set(other, event).set(event, null);
    }
  }
  return events.flatMap(event => {
    if (!partners.has(event)) return [event];
    if (!partners.get(event)) return [];
    const [boys, girls] = event.gender === 'Boys' ? [event, partners.get(event)] : [partners.get(event), event];
    const teams = [boys, girls].map(team => ({ gender: team.gender, notes: team.notes ?? '',
      ...(team.transportation ? { transportation: team.transportation } : {}) }));
    const [before, after] = titleParts(boys), sport = plainSport(boys.sport);
    const combined = { ...boys, id: boys.id + '+' + girls.id, revision: boys.revision + girls.revision,
      updated_at: boys.updated_at > girls.updated_at ? boys.updated_at : girls.updated_at,
      title: before + [BOTH_GENDERS, boys.level, sport].join(' ') + after, sport, gender: BOTH_GENDERS, genders: ['Boys', 'Girls'], teams,
      notes: boys.notes === girls.notes ? boys.notes
        : teams.filter(team => team.notes).map(team => team.gender + ': ' + team.notes).join('\n') };
    // One bus line when both teams travel together; otherwise each team's bus is read from teams.
    if (JSON.stringify(boys.transportation ?? null) !== JSON.stringify(girls.transportation ?? null)) delete combined.transportation;
    return [combined];
  });
}

// The other schools in a game as its school entered it: the opponent, then any more teams in a multi-team event.
const gameOpponents = game => [{ opponent_school_id: game.opponent_school_id, opponent_name: game.opponent_name }, ...(game.extra_opponents ?? [])];

// Whose version of a game counts (Greg, December 24, 2026). 2: the school runs its schedule here. 1: it has a login but
// follows other schools' schedules (School settings, Schedule). 0: it doesn't use the calendar. In a game between two
// schools the higher one's entry is used, home or away. Equal schools never change each other's calendar.
const standing = school => school?.on_platform === false ? 0 : school?.follows_schedules ? 1 : 2;

// Posted games that name a conference school with a lower standing. Its calendar follows the schools above it: an edit, a
// postponement or a removal carries over on its own.
function listedForSchool(schools, games, slug) {
  const directory = new Map(schools.map(school => [school.slug, school]));
  const school = directory.get(slug);
  if (!school?.is_conference_member) return [];
  return games.filter(game => {
    const poster = directory.get(game.school_id);
    return game.school_id !== slug && game.teams && poster?.schedule_published === true && poster.is_conference_member &&
      standing(poster) > standing(school) && gameOpponents(game).some(item => item.opponent_school_id === slug);
  });
}

// Those games written from that school's side: home and away swapped, and the posting school's bus left out.
function gamesFromOtherSchools(schools, games, slug) {
  const directory = new Map(schools.map(school => [school.slug, school]));
  const school = directory.get(slug);
  // A school that chose to follow has nothing left to confirm, and keeps the bus it entered for the same date and time.
  const chose = standing(school) === 1;
  const ownBus = game => (chose && games.find(own => own.school_id === slug && own.opponent_school_id === game.school_id &&
    own.start_time === game.start_time && String(day(own)) === String(day(game)))?.transportation) || null;
  const day = game => [game.game_date, sportKey(game.teams.sport), game.teams.gender, game.teams.level];
  // When several schools posted the same event, one school's version is used: the host's, or the first by name.
  const chosen = new Map();
  const rows = listedForSchool(schools, games, slug).map(game => ({ game,
    event: JSON.stringify([...day(game), [game.school_id, ...gameOpponents(game).map(item => item.opponent_school_id ?? item.opponent_name)].sort()]) }));
  for (const { game, event } of [...rows].sort((a, b) => (a.game.home_away !== 'Home') - (b.game.home_away !== 'Home') ||
    a.game.school_id.localeCompare(b.game.school_id))) if (!chosen.has(event)) chosen.set(event, game.school_id);
  const listed = rows.filter(row => chosen.get(row.event) === row.game.school_id).map(({ game }) => {
    const poster = { opponent_school_id: game.school_id, opponent_name: null };
    const [first, ...more] = gameOpponents(game);
    const others = [first, ...more].filter(item => item.opponent_school_id !== slug);
    const hosting = game.home_away === 'Away' && first.opponent_school_id === slug;
    // Two visitors at the same event: the host stays the opponent, and the posting school is another visitor.
    const [opponent, ...extras] = game.home_away === 'Away' && !hosting ? [first, poster, ...others.slice(1)] : [poster, ...others];
    return { ...game, ...opponent, extra_opponents: extras, school_id: slug, home_away: hosting ? 'Home' : 'Away',
      transportation: ownBus(game), feed_id: game.id + '-' + slug, from_other_school: true, not_confirmed: !chose };
  });
  // This school's own entries never count against a school above it: that school may have moved or removed the game since.
  // The conference calendar follows the same rule. A school that chose to follow still has an AD entering games, so its
  // entry stays until the other school has posted games for that team.
  const team = game => [sportKey(game.teams.sport), game.teams.gender, game.teams.level, game.teams.season].join('|');
  const posted = new Set(games.map(game => game.school_id + '|' + team(game)));
  const replaced = game => school?.is_conference_member && gameOpponents(game).some(({ opponent_school_id: other }) => {
    const active = directory.get(other);
    return active?.is_conference_member && standing(active) > standing(school) && active.schedule_published === true &&
      (!chose || posted.has(other + '|' + team(game)));
  });
  return { listed, replaced };
}

// Two schools that both run their schedules here and both list a game on the same day but differ on the time or place (Greg, December 24,
// 2026): the conference calendar shows the home school's version, so nobody has to change an entry for the game to show.
// Returns [home, away] pairs. taken: the match keys already on the calendar. A game only one school lists, or that both
// schools list as home (or as away), has no home version to use and stays off.
function differingGames(members, games, active, taken, homeKeys) {
  const day = game => [game.game_date, sportKey(game.teams.sport), game.teams.gender, game.teams.level].join('|');
  // Games that are still on pair up first, so an old canceled entry never stands in for the new one.
  const order = (a, b) => (a.status !== 'Scheduled') - (b.status !== 'Scheduled') || a.id.localeCompare(b.id);
  // The visitor's time may still be TBD, so these come from every posted game.
  const visits = games.filter(game => active(game.school_id) && game.home_away === 'Away' && !taken.has(matchKey(game))).sort(order);
  const used = new Set();
  return members.filter(game => game.home_away === 'Home').sort(order).flatMap(home => {
    if (homeKeys(home).some(key => taken.has(key))) return [];
    const same = visit => (visit.start_time === home.start_time) + (visit.location === home.location);
    const found = [];
    for (const visitor of new Set([home, ...(home.extra_opponents ?? [])].map(item => item.opponent_school_id))) {
      const [visit] = visits.filter(game => game.school_id === visitor && game.opponent_school_id === home.school_id &&
        !used.has(game) && day(game) === day(home))
        .sort((a, b) => (a.status !== 'Scheduled') - (b.status !== 'Scheduled') || same(b) - same(a));
      if (visit) { used.add(visit); found.push(visit); }
    }
    if (!found.length) return [];
    for (const key of homeKeys(home)) taken.add(key);
    return [[home, found[0]]];
  });
}

// moves: games that were Postponed and then posted at a new date or time ({ game_id, from_date, from_time }).
export function publicSchedule(schools, games, options, tournamentGames = [], moves = [], builderGames = [],
  combinedSports = DEFAULT_COMBINED_SPORTS, meets = []) {
  const movedFrom = new Map(moves.filter(move => move?.game_id && move.from_date).map(move => [move.game_id, move]));
  const directory = new Map(schools.map(school => [school.slug, school]));
  const school = directory.get(options.school);
  if (options.school && !school) throw new Error('School not found.');
  // The conference-wide calendar (website, home page and its subscription feed) is varsity games only: no JV or
  // freshman games and no scrimmages. A school's own calendar keeps every level and its scrimmages. Tournament
  // brackets (the tournaments list) are not affected.
  const isConference = options.scope === 'conference';
  const tournaments = tournamentEvents(tournamentGames, options);
  const meetDays = meetEvents(meets, options, directory);
  const publicGames = games.filter(game => directory.get(game.school_id)?.schedule_published === true && game.teams);
  let selected;
  if (isConference) {
    const members = publicGames.filter(game => game.start_time && directory.get(game.school_id).is_conference_member &&
      directory.get(game.opponent_school_id)?.is_conference_member && game.school_id !== game.opponent_school_id);
    const rank = slug => standing(directory.get(slug));
    // Old public entries may remain after AD access is removed. Only active schools of equal standing can match;
    // otherwise the higher school's entry is handled as a one-school listing below.
    const matchingMembers = members.filter(game => rank(game.school_id) > 0 && rank(game.school_id) === rank(game.opponent_school_id));
    const awayByKey = new Map();
    for (const game of [...matchingMembers].sort((a, b) => a.id.localeCompare(b.id))) {
      if (game.home_away === 'Away' && !awayByKey.has(matchKey(game))) {
        awayByKey.set(matchKey(game), game);
      }
    }
    const emitted = new Set();
    // A matched game stays listed when either school postpones or cancels it, and carries that status.
    const shared = (...statuses) => statuses.includes('Canceled') ? 'Canceled'
      : statuses.includes('Postponed') ? 'Postponed' : 'Scheduled';
    // One event from the host's entry and a visitor's, in the host's words. The pair keeps one identity whether or not
    // the details agree, so a subscribed calendar updates it in place.
    const paired = (home, away) => ({ ...home, status: shared(home.status, away.status),
      // A scrimmage on either side is shown as a scrimmage (game_link_status asks the schools to agree).
      game_type: [home.game_type, away.game_type].includes('Scrimmage') ? 'Scrimmage' : 'Game',
      // Divisional when either school's posted entry came from the conference schedule.
      divisional: Boolean(home.divisional || away.divisional),
      feed_id: [home.id, away.id].sort().join('-'),
      revision: home.revision + away.revision,
      updated_at: home.updated_at > away.updated_at ? home.updated_at : away.updated_at });
    // A multi-team event has one key for each visiting school.
    const homeKeys = home => [home.opponent_school_id, ...(home.extra_opponents ?? []).map(item => item.opponent_school_id).filter(Boolean)]
      .map(opponent => matchKey({ ...home, opponent_school_id: opponent }));
    selected = matchingMembers.filter(game => game.home_away === 'Home')
      .sort((a, b) => a.id.localeCompare(b.id))
      .flatMap(home => {
        // A multi-team event (a tri-meet, a quad) is listed once, under the host. It pairs with any visiting
        // school's entry, and every visitor's entry for it is folded in, so it never shows once per school.
        const keys = homeKeys(home);
        const key = keys.find(item => awayByKey.has(item) && !emitted.has(item));
        const away = key && awayByKey.get(key);
        if (!away || emitted.has(key)) return [];
        for (const item of keys) emitted.add(item);
        return [{ ...paired(home, away), away_id: away.id, matched: true }];
      });
    // away_id is left out here: a move only the visitor recorded says nothing about the home school's version.
    const active = slug => Boolean(directory.get(slug)?.is_conference_member) && rank(slug) > 0;
    selected.push(...differingGames(matchingMembers, publicGames, active, emitted, homeKeys).map(([home, away]) => paired(home, away)));
    // One school's listing: the opponent is a conference member that isn't on the platform or follows other schools'
    // schedules. The posting school's game shows alone, marked as listed by that school. When the opponent starts running
    // its own schedule here, its schools row says so and the game goes back to two-school matching.
    for (const game of [...members].sort((a, b) => a.id.localeCompare(b.id))) {
      const key = matchKey(game);
      if (rank(game.school_id) <= rank(game.opponent_school_id) || emitted.has(key)) continue;
      emitted.add(key);
      selected.push({ ...game, listed_by: game.school_id, feed_id: game.id });
    }
  } else {
    const { listed, replaced } = gamesFromOtherSchools(schools, publicGames, options.school);
    selected = publicGames.filter(game => game.school_id === options.school && !replaced(game)).concat(listed);
  }

  // Defaults are conference-only. Prefer a posted school listing, and never manufacture a school calendar entry.
  const defaults = [], defaultKeys = new Set();
  // A Boys and Girls master stands for both teams' games; each is checked against that team's posted listing.
  const builderTeams = builderGames.flatMap(game => game.gender === 'Boys and Girls'
    ? ['Boys', 'Girls'].map(gender => ({ ...game, id: game.id + '-' + gender.toLowerCase(), gender })) : [game]);
  for (const game of isConference ? builderTeams : []) {
    const home = directory.get(game.home), away = directory.get(game.away);
    if (!home?.is_conference_member || !away?.is_conference_member ||
      (standing(home) === 2 && standing(away) === 2) || !game.date) continue;
    const key = JSON.stringify([[game.home, game.away].sort(), game.date, sportKey(game.sport), game.gender, game.level]);
    // An entry that gives way to the other school's doesn't replace the default: it isn't on the calendar.
    const posted = publicGames.some(row => row.start_time && row.game_date === game.date &&
      standing(directory.get(row.school_id)) >= standing(directory.get(row.opponent_school_id)) &&
      [game.home, game.away].includes(row.school_id) && [game.home, game.away].includes(row.opponent_school_id) &&
      row.school_id !== row.opponent_school_id && sportKey(row.teams.sport) === sportKey(game.sport) &&
      row.teams.gender === game.gender && row.teams.level === game.level);
    if (posted || defaultKeys.has(key)) continue;
    defaultKeys.add(key);
    defaults.push({ id: game.id, revision: game.revision, updated_at: game.updated_at,
      title: [game.gender, game.level, game.sport].join(' ') + ' \u00b7 ' + away.name + ' at ' + home.name,
      start: game.date, location: '', status: 'Scheduled', notes: 'Conference schedule assignment. Time and location to be confirmed.',
      school: game.home, schools: [game.home, game.away], sport: game.sport, gender: game.gender, level: game.level,
      season: game.season, builder_default: true });
  }

  const events = selected.flatMap(game => {
    const team = game.teams;
    const opponent = directory.get(game.opponent_school_id)?.name ?? game.opponent_name ?? 'Opponent';
    // The other teams in a multi-team event, in order (none for most games).
    const extras = (game.extra_opponents ?? []).map(item => directory.get(item.opponent_school_id)?.name ?? item.opponent_name ?? 'Opponent');
    const teamName = [team.gender, team.level, team.sport].join(' ');
    // Conference games are written from the home school's side. A one-school listing may be the away entry.
    const [homeSlug, awaySlug] = isConference && game.listed_by && game.home_away === 'Away'
      ? [game.opponent_school_id, game.school_id] : [game.school_id, game.opponent_school_id];
    // Conference: everyone visiting, then the host. A school's own calendar: "vs. Holmdel, Marlboro & Wall" at home,
    // "at Holmdel (with Marlboro & Wall)" away.
    const visitors = joinTeams([directory.get(awaySlug)?.name ?? opponent, ...extras]);
    const theirs = !extras.length ? opponent
      : game.home_away === 'Away' ? opponent + ' (with ' + joinTeams(extras) + ')' : joinTeams([opponent, ...extras]);
    const title = (game.notes?.startsWith('DEMO ONLY:') ? '[DEMO] ' : '') + (isConference
      ? teamName + ' \u00b7 ' + visitors + ' at ' + directory.get(homeSlug).name
      : teamName + (game.home_away === 'Home' ? ' vs. ' : ' at ') + theirs);
    // Games posted before game types existed carry none: they are regular games.
    const scrimmage = game.game_type === 'Scrimmage';
    const event = {
      id: game.feed_id ?? game.id, revision: game.revision, updated_at: game.updated_at,
      // Scrimmages are labeled in the title too, so subscribed calendars show it.
      title: title + (scrimmage ? ' \u00b7 Scrimmage' : '') + (game.status === 'Scheduled' ? '' : ' \u00b7 ' + game.status),
      start: game.start_time ? game.game_date + 'T' + game.start_time : game.game_date, location: game.location,
      status: game.status, notes: game.notes ?? '', school: game.school_id, home_away: game.home_away,
      schools: [...new Set([...(isConference ? [homeSlug, awaySlug] : [game.school_id, game.opponent_school_id]),
        ...(game.extra_opponents ?? []).map(item => item.opponent_school_id)].filter(Boolean))],
      sport: team.sport, gender: team.gender, level: team.level, season: team.season,
      game_type: scrimmage ? 'Scrimmage' : 'Game',
    };
    if (isConference && game.listed_by) {
      event.listed_by = { school: game.listed_by, name: directory.get(game.listed_by)?.name ?? '' };
    }
    if (isConference && game.matched) event.matched = true;
    if (game.not_confirmed) event.not_confirmed_by = directory.get(game.school_id).name;
    // Posted from the conference's divisional schedule. Shown as a tag; the title stays the same.
    if (game.divisional) event.divisional = true;
    if (!isConference) {
      const bus = Array.isArray(game.transportation) ? game.transportation[0] : game.transportation;
      if (bus) {
        event.transportation = {
          bus_departure: bus.bus_departure, pickup_location: bus.pickup_location, return_time: bus.return_time,
        };
        if (bus.early_dismissal_time) event.transportation.early_dismissal_time = bus.early_dismissal_time;
      }
    }
    // A postponed game posted at a new slot carries where it was, and leaves a note on the old date.
    // The note is for the website only; subscribed calendars just see the event move (see buildCalendar).
    const move = movedFrom.get(game.id) ?? movedFrom.get(game.away_id);
    if (!move) return [event];
    event.moved_from = { date: move.from_date, time: move.from_time ?? null, text: slotText(move.from_date, move.from_time) };
    const note = {
      id: event.id + '-moved', revision: event.revision, updated_at: event.updated_at,
      title: title + (scrimmage ? ' \u00b7 Scrimmage' : '') + ' \u00b7 Moved to ' + slotText(game.game_date, game.start_time),
      start: move.from_time ? move.from_date + 'T' + move.from_time : move.from_date, location: '',
      status: 'Moved', notes: '', school: event.school, home_away: event.home_away, schools: event.schools,
      sport: team.sport, gender: team.gender, level: team.level, season: team.season,
      moved_to: { start: event.start, text: slotText(game.game_date, game.start_time) },
    };
    return [event, note];
  // The conference calendar shows varsity unless a level is asked for (level=All for every level), and never scrimmages.
  }).concat(tournaments, defaults, meetDays).filter(event => (!isConference || ((options.level || event.level === 'Varsity') &&
    event.game_type !== 'Scrimmage')) &&
    (!options.school || event.schools.includes(options.school)) &&
    (!options.sport || sportKey(event.sport) === sportKey(options.sport)) &&
    // A Boys and Girls meet belongs on both a boys' and a girls' calendar.
    (!options.gender || options.gender === 'All' || event.gender === options.gender || Boolean(event.genders?.includes(options.gender))) &&
    ['level', 'season'].every(key => !options[key] || options[key] === 'All' || event[key] === options[key]) &&
    (!options.search || (event.title + ' ' + event.location).toLowerCase().includes(options.search.toLowerCase())))
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return {
    scope: options.scope, name: [isConference ? 'Shore Conference' : school.name,
      options.gender, options.level === 'All' ? 'All levels' : options.level, options.sport, options.season].filter(Boolean).join(' \u00b7 '),
    published: isConference || school.schedule_published === true || tournaments.length > 0 || meetDays.length > 0 ||
      selected.some(game => game.from_other_school),
    // A calendar for one gender has nothing to combine.
    events: options.gender ? events : combineGenders(events, combinedSports),
  };
}

// The part of a finished conference schedule that one page draws, so it need not download the rest.
// view=upcoming, for Home: its next six games (renderUpcoming in js/site.js), postponed and canceled ones included.
// Yesterday's and today's games all stay, then six more, so a visitor whose clock is up to a day off sees the same six.
// tournament=<id>, for a bracket page: that tournament and its games.
export function pageSchedule(schedule, options, now) {
  if (options.tournament) {
    return { ...schedule, events: schedule.events.filter(event => event.tournament_id === options.tournament),
      tournaments: schedule.tournaments.filter(tournament => tournament.id === options.tournament) };
  }
  if (options.view !== 'upcoming') return schedule;
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  // Already in date order. "Moved" notes mark an old date; they are not games.
  const events = schedule.events.filter(event => !event.moved_to && event.start.slice(0, 10) >= yesterday);
  const later = events.findIndex(event => event.start.slice(0, 10) > today);
  return { ...schedule, events: later < 0 ? events : events.slice(0, later + 6), tournaments: [] };
}

function escapeText(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

// Splits a line at 75 UTF-8 bytes without splitting a character. A conference feed has tens of thousands of lines, so
// short plain ones are returned as they are and byte counts come from the character's code, not from encoding it.
function fold(line) {
  if (line.length <= 75 && /^[\x00-\x7f]*$/.test(line)) return line;
  let result = '', length = 0;
  for (const character of line) {
    const code = character.codePointAt(0);
    const size = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (length + size > 75) { result += '\r\n '; length = 1; }
    result += character;
    length += size;
  }
  return result;
}

export function buildCalendar(schedule) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Shore Conference//Schedules//EN', 'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:' + escapeText(schedule.name), 'X-WR-TIMEZONE:America/New_York',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
    'BEGIN:VTIMEZONE', 'TZID:America/New_York',
    'BEGIN:DAYLIGHT', 'DTSTART:20070311T020000', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400',
    'TZNAME:EDT', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'DTSTART:20071104T020000', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500',
    'TZNAME:EST', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD', 'END:VTIMEZONE',
  ];
  // Moved-game notes are for the website; a subscribed calendar simply sees the game's event move.
  for (const game of schedule.events.filter(event => !event.moved_to)) {
    const description = [game.notes];
    if (game.listed_by) description.push('Listed by ' + game.listed_by.name + '.');
    if (game.not_confirmed_by) description.push('Not confirmed by ' + game.not_confirmed_by + '.');
    if (game.divisional) description.push('Divisional game: counts toward the division title.');
    if (game.moved_from) description.push('Originally ' + game.moved_from.text + '.');
    if (schedule.scope === 'school') {
      const time = value => {
        const [hour, minute] = value.split(':');
        return (Number(hour) % 12 || 12) + ':' + minute + (Number(hour) < 12 ? ' AM' : ' PM') + ' ET';
      };
      // A combined Boys & Girls entry whose teams travel separately lists each team's bus.
      const buses = game.transportation ? [[game.transportation, '']]
        : (game.teams ?? []).filter(team => team.transportation).map(team => [team.transportation, team.gender + ' ']);
      for (const [bus, team] of buses) {
        const label = text => team ? team + text.toLowerCase() : text;
        if (bus.bus_departure) description.push(label('Bus departure: ') + time(bus.bus_departure));
        if (bus.pickup_location) description.push(label('Pickup: ') + bus.pickup_location);
        if (bus.return_time) description.push(label('Return: ') + time(bus.return_time));
        if (bus.early_dismissal_time) description.push(label('Early dismissal: ') + time(bus.early_dismissal_time));
      }
    }
    const modified = new Date(game.updated_at).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    // A repeated Eastern clock hour needs its checked UTC instant to preserve the chosen occurrence.
    const allDay = !game.start.includes('T');
    const nextDay = new Date(game.start.slice(0, 10) + 'T00:00:00Z');
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    lines.push('BEGIN:VEVENT', 'UID:' + schedule.scope + '-' + game.id + '@shore-calendar',
      'DTSTAMP:' + modified, 'LAST-MODIFIED:' + modified, 'SEQUENCE:' + game.revision,
      allDay ? 'DTSTART;VALUE=DATE:' + game.start.replace(/-/g, '')
        : game.ics_start_utc ? 'DTSTART:' + game.ics_start_utc
          : 'DTSTART;TZID=America/New_York:' + (game.start.length === 16 ? game.start + ':00' : game.start).replace(/[-:]/g, '').slice(0, 15),
      ...(allDay ? ['DTEND;VALUE=DATE:' + nextDay.toISOString().slice(0, 10).replace(/-/g, '')] : []),
      'SUMMARY:' + escapeText(game.title + (allDay ? ' \u00b7 TBD' : '')), 'LOCATION:' + escapeText(game.location),
      'DESCRIPTION:' + escapeText(description.filter(Boolean).join('\n')),
      'STATUS:' + (game.status === 'Canceled' ? 'CANCELLED' : game.status === 'Postponed' ? 'TENTATIVE' : 'CONFIRMED'),
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
