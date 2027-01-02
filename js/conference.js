// Loads published matched games; the matching helper also supports explicit sample previews.
function conferenceEvents(games) {
  // Same rules as the plan's match check: both schools entered it and every detail agrees.
  // A postponed or canceled game stays listed with that status.
  const scheduled = games.filter(game =>
    Object.hasOwn(sampleSchools, game.school) &&
    Object.hasOwn(sampleSchools, game.opponent_school_id ?? '') &&
    game.school !== game.opponent_school_id
  );

  // A sample school's game against a conference school outside the sample set (not on the platform) is listed
  // by itself, like the calendar function does for schools without an AD account.
  const directory = typeof shoreSchools !== 'undefined' ? shoreSchools : sampleSchools;
  const listed = games.filter(game => Object.hasOwn(sampleSchools, game.school) && game.opponent_school_id &&
    !Object.hasOwn(sampleSchools, game.opponent_school_id) && Object.hasOwn(directory, game.opponent_school_id))
    .map(game => {
      const [home, away] = game.home_away === 'Home' ? [game.school, game.opponent_school_id] : [game.opponent_school_id, game.school];
      return {
        title: teamLabel(game) + ' · ' + directory[away].name + ' at ' + directory[home].name +
          (game.status === 'Scheduled' ? '' : ' · ' + game.status),
        status: game.status, classNames: game.status === 'Scheduled' ? [] : ['is-' + game.status.toLowerCase()],
        start: game.game_date + 'T' + game.start_time, location: game.location, schools: [home, away],
        sport: game.sport, gender: game.gender, season: game.season, level: game.level,
        listed_by: { school: game.school, name: directory[game.school].name },
      };
    });

  return listed.concat(scheduled.filter(home => home.home_away === 'Home').flatMap(game => {
    const away = scheduled.find(away =>
      away.home_away === 'Away' && away.school === game.opponent_school_id &&
      away.opponent_school_id === game.school &&
      away.sport === game.sport && away.gender === game.gender && away.level === game.level &&
      away.game_date === game.game_date && away.start_time === game.start_time &&
      away.location === game.location);
    if (!away) return [];
    const statuses = [game.status, away.status];
    const status = statuses.includes('Canceled') ? 'Canceled' : statuses.includes('Postponed') ? 'Postponed' : 'Scheduled';
    return [{
      title: teamLabel(game) + ' · ' + sampleSchools[game.opponent_school_id].name +
        ' at ' + sampleSchools[game.school].name + (status === 'Scheduled' ? '' : ' · ' + status),
      status,
      classNames: status === 'Scheduled' ? [] : ['is-' + status.toLowerCase()],
      start: game.game_date + 'T' + game.start_time,
      location: game.location,
      schools: [game.school, game.opponent_school_id],
      matched: true,
      sport: game.sport,
      gender: game.gender,
      season: game.season,
      level: game.level,
    }];
  }));
}

// Each school's saved main color, so a conference game's square shows in its home school's color, and its uploaded
// logo for the List and Day rows. If they can't load, the calendar falls back to the site's school list.
async function loadSchoolBranding() {
  try {
    const url = new URL('/rest/v1/schools', shoreSupabase.url);
    // Every column, since the color and logo columns arrive with the school branding migration; naming a missing one fails.
    url.searchParams.set('select', '*');
    const response = await fetch(url, {
      headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return { colors: {}, logos: {} };
    const rows = await response.json();
    return {
      colors: Object.fromEntries(rows.filter(row => row.primary_color).map(row => [row.slug, row.primary_color])),
      logos: Object.fromEntries(rows.filter(row => row.logo_path).map(row => [row.slug, shoreSupabase.url +
        '/storage/v1/object/public/school-logos/' + row.logo_path.split('/').map(encodeURIComponent).join('/')])),
    };
  } catch {
    return { colors: {}, logos: {} };
  }
}

// The calendar page's list under the calendar: every game today, postponed and canceled ones included with their
// labels. On a day without games it shows the next four games instead, under "Upcoming games". The games are drawn
// as the calendar's List rows. The List view hides the list, since it shows the same games.
function showTodaysGames(games) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
  const days = games.filter(game => !game.moved_to).map(game => game.start.slice(0, 10));
  const nextOnly = !days.includes(today) && days.some(date => date > today);
  document.getElementById('upcoming-title').textContent = nextOnly ? 'Upcoming games' : 'Today’s games';
  renderUpcoming(games, nextOnly ? { showChanged: true, limit: 4, matchups: true }
    : { showChanged: true, day: today, empty: 'No games today.', matchups: true });
}

(async () => {
  const sample = new URLSearchParams(location.search).get('sample') === '1';
  // The sample view shows made-up games.
  if (sample) globalThis.hidePageFromSearch?.();
  const status = document.getElementById('public-schedule-status');
  try {
    // The conference calendar shows varsity by default; its Level filter can turn on JV or freshman games, so the
    // page loads every level (level=All). A calendar function older than that refuses the option (400), so it falls
    // back to varsity only; any other failure is shown at once rather than waiting through a second try. Scrimmages never show here, and the home page list stays varsity. School pages keep every
    // level and their scrimmages.
    // The home page draws only the next six games, so it asks for those (view=upcoming), with the same fallback.
    const allLevels = Boolean(document.getElementById('calendar-filters')?.elements.level);
    const [schedule, { colors, logos }] = sample ? [null, { colors: {}, logos: {} }] : await Promise.all([
      loadPublicCalendar({ scope: 'conference', ...(allLevels ? { level: 'All' } : { view: 'upcoming' }) }).catch(error => {
        if (error.status !== 400) throw error;
        return loadPublicCalendar({ scope: 'conference' });
      }),
      loadSchoolBranding()]);
    const games = (sample ? conferenceEvents(sampleGames) : publicCalendarEvents(schedule))
      .filter(game => (allLevels || game.level === 'Varsity') && game.game_type !== 'Scrimmage');
    games.forEach(game => {
      game.homeColor = colors[game.schools?.[0]] ?? null;
      game.schoolLogos = (game.schools ?? []).map(slug => logos[slug] ?? null);
    });
    if (status) status.textContent = sample ? 'Sample schedule' : '';
    if (document.getElementById('calendar')) renderCalendar(games);
    // Home previews the next six games, drawn as the calendar's List rows. The calendar page lists today's games
    // under the calendar instead, following its filters (see showTodaysGames).
    const filters = document.getElementById('calendar-filters');
    if (document.getElementById('upcoming') && !filters) renderUpcoming(games, { showChanged: true, limit: 6, matchups: true });
    if (filters && document.getElementById('upcoming')) {
      const showFiltered = () => {
        const { school, sport, gender, level, search } = filters.elements;
        const query = search.value.trim().toLowerCase();
        // The Tournament filter, set by a sport page's Game schedule button (js/calendar.js).
        const inTournament = calendarTournamentTest(filters.elements);
        showTodaysGames(games.filter(game => inTournament(game) && (!school.value || game.schools.includes(school.value)) &&
          (!sport.value || game.sport === sport.value) && calendarGenderMatches(game, gender.value) &&
          (!level?.value || game.level === level.value) &&
          (game.title + ' ' + (game.location ?? '')).toLowerCase().includes(query)));
      };
      showFiltered();
      filters.addEventListener('input', afterTyping(showFiltered));
      filters.addEventListener('reset', () => setTimeout(showFiltered, 0));
    }
    setSubscriptionLink({ scope: 'conference' });
  } catch (error) {
    if (status) status.textContent = error.message;
    const retry = document.getElementById('schedule-retry');
    if (retry) retry.hidden = false;
    if (document.getElementById('calendar-filters')) document.getElementById('calendar-filters').hidden = true;
    if (document.getElementById('upcoming')) document.getElementById('upcoming').textContent = 'The schedule didn’t load. Refresh to try again.';
    const link = document.getElementById('subscribe-calendar');
    if (link) link.hidden = true;
  }
})();
