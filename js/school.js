// Selects and brands a school, then loads its published schedule (or an explicitly requested sample).
const schoolQuery = new URLSearchParams(location.search).get('school');
const sample = new URLSearchParams(location.search).get('sample') === '1';
const schoolDirectory = typeof shoreSchools !== 'undefined' ? shoreSchools : (sample ? sampleSchools : {});
const hostname = location.hostname.split('.');
const subdomain = hostname.length >= 3 && !location.hostname.endsWith('.github.io')
  ? hostname[0]
  : '';
const schoolSlug = schoolQuery ?? (Object.hasOwn(schoolDirectory, subdomain) ? subdomain : 'marlboro');

// The side column sticks just under the site header on wider screens (css/site.css), and the header grows when its
// links wrap, so its height is measured.
const schoolMasthead = document.querySelector('.masthead');
function measureMasthead() {
  document.documentElement.style.setProperty('--masthead-height', (schoolMasthead?.offsetHeight ?? 0) + 'px');
}
if (schoolMasthead) {
  measureMasthead();
  globalThis.addEventListener?.('resize', measureMasthead);
}

async function loadSchoolProfile(slug) {
  const url = new URL('/rest/v1/schools', shoreSupabase.url);
  // Every column: the branding ones arrive with their migration, and naming a missing one fails the whole request.
  url.searchParams.set('select', '*');
  url.searchParams.set('slug', 'eq.' + slug);
  const response = await fetch(url, {
    headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('School details could not load. Refresh to try again.');
  const [profile] = await response.json();
  if (!profile) return null;
  const logo = profile.logo_path
    ? shoreSupabase.url + '/storage/v1/object/public/school-logos/' +
      profile.logo_path.split('/').map(encodeURIComponent).join('/')
    : 'assets/logos/shore-conference.svg';
  return {
    name: profile.name, color: profile.primary_color || '#183366',
    accent: profile.accent_color || '#d4e0ec', logo, logoBackground: 'transparent',
  };
}

(async () => {
if (sample) globalThis.hidePageFromSearch?.();
let school = schoolDirectory[schoolSlug] ?? null;
let profileError = null;
if (!school && !sample) {
  try { school = await loadSchoolProfile(schoolSlug); }
  catch (error) { profileError = error; }
}
if (school) {
  const title = school.name + ' Athletics';
  document.title = title + ' | The Shore Conference';
  globalThis.setPageDescription?.(title + ': high school game schedule, teams, divisions and school information from the Shore Conference in New Jersey.');
  if (!sample) globalThis.setPageAddress?.('school.html?school=' + encodeURIComponent(schoolSlug));
  const emphasis = document.createElement('em');
  emphasis.textContent = 'Athletics';
  document.getElementById('page-title').replaceChildren(school.name + ' ', emphasis);
  const logo = document.getElementById('school-logo');
  logo.src = school.logo ?? (['colts-neck', 'marlboro', 'shore-regional'].includes(schoolSlug)
    ? 'assets/logos/' + schoolSlug + '.png' : 'assets/logos/shore-conference.svg');
  logo.hidden = false;
  if (typeof setPageIcon === 'function') setPageIcon(logo.src);
  buildLogoWall(document.querySelector('.school-hero'), logo.src, 9, 26, school.logoBackground);
  // A star to keep this school at the top of the Schools page; favorites are saved in this browser (js/site.js).
  const favorite = document.getElementById('school-favorite');
  if (favorite && typeof readFavoriteSchools === 'function') {
    const showFavorite = () => {
      const on = readFavoriteSchools().has(schoolSlug);
      const star = Object.assign(document.createElement('span'), { className: 'school-favorite-star', textContent: on ? '\u2605' : '\u2606' });
      favorite.replaceChildren(star, ' Favorite');
      favorite.ariaPressed = String(on);
      favorite.title = on ? 'Remove from your favorites' : 'Keep at the top of the Schools page';
    };
    favorite.ariaLabel = 'Favorite ' + school.name;
    favorite.addEventListener('click', () => {
      const favorites = readFavoriteSchools();
      if (favorites.has(schoolSlug)) favorites.delete(schoolSlug);
      else favorites.add(schoolSlug);
      saveFavoriteSchools(favorites);
      showFavorite();
    });
    showFavorite();
    favorite.hidden = false;
    // It sits at the right end of the open tab's first title row: "Full schedule", "Teams", or on School info its
    // first section's title. Tabs and sections show and hide (js/school-tabs.js), so it moves when they do.
    const placeFavorite = () => {
      const panel = document.querySelector('.school-panel:not([hidden])');
      const row = [...(panel?.querySelectorAll('.section-heading') ?? [])].find(item => !item.closest('[hidden]'));
      if (row && favorite.parentElement !== row) row.firstElementChild.after(favorite);
    };
    placeFavorite();
    const panels = document.querySelector('.school-panels');
    if (panels && typeof MutationObserver === 'function') {
      new MutationObserver(placeFavorite).observe(panels, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    }
  }
  document.documentElement.style.setProperty('--school-color', school.color);
  document.documentElement.style.setProperty('--school-accent', school.accent);
  document.documentElement.style.setProperty('--school-ink', readableInk(school.color));
  document.documentElement.style.setProperty('--accent-ink', readableInk(school.accent));
  // Recolors the whole page from the school's color: frames, calendar, text and a faint background tint.
  document.documentElement.classList.add('school-page');

  // The school's own athletics site, when its link has been checked.
  const site = schoolSite(schoolSlug);
  const siteLink = document.getElementById('school-site-link');
  if (site) {
    siteLink.href = site.url;
    siteLink.hidden = false;
  }
  // The school's live stream page, when its AD has saved one (School settings → Live Stream Link). The button stays
  // hidden if nothing is saved or the link can't load; the saved link is checked again before it is shown.
  showLiveStream(schoolSlug);
  if (typeof loadSchoolInfo === 'function') loadSchoolInfo(schoolSlug, { sample });
  // The team list waits for the posted games, so each team links to its newest posted season.
  let gamesLoaded;
  const postedGames = new Promise(resolve => { gamesLoaded = resolve; });
  const coverage = typeof startSchoolCoverage === 'function'
    ? startSchoolCoverage(schoolSlug, { sample, events: postedGames }).catch(() => null) : null;
  // The division line follows the calendar's team, and redraws if the conference office's changes arrive later.
  let teamView = null;
  const showTeamInfo = () => teamView && renderTeamInfo(document.getElementById('team-info'), { school: schoolSlug, ...teamView }, { quietWhenAll: true });
  window.addEventListener('shore:calendar-view', ({ detail }) => { teamView = detail; showTeamInfo(); });
  window.addEventListener('shore:divisions-updated', showTeamInfo);
  if (typeof startPublicDivisionEdits === 'function') startPublicDivisionEdits();

  let games = sample ? sampleGames.filter(game => game.school === schoolSlug).map(game => ({
    title: teamLabel(game) + (game.home_away === 'Home' ? ' vs. ' : ' at ') +
      (schoolDirectory[game.opponent_school_id]?.name ?? game.opponent_name) +
      (game.status === 'Scheduled' ? '' : ' · ' + game.status),
    start: game.game_date + 'T' + game.start_time,
    location: game.location,
    sport: game.sport,
    gender: game.gender,
    season: game.season,
    level: game.level,
    status: game.status,
    home_away: game.home_away,
    classNames: game.status === 'Scheduled' ? [] : ['is-' + game.status.toLowerCase()],
    // Bus times show only on the owning school's calendar.
    bus: game.transportation?.bus_departure ? 'Bus ' + formatBusTime(game.transportation.bus_departure) : '',
  })) : [];
  const status = document.getElementById('public-schedule-status');
  try {
    if (!sample) {
      const schedule = await loadPublicCalendar({ scope: 'school', school: schoolSlug });
      games = publicCalendarEvents(schedule);
      status.textContent = '';
      // Each renderer returns how many items it drew; empty sections stay hidden.
      const changes = renderSchoolUpdates(document.getElementById('school-updates'), schedule, schoolDirectory);
      document.getElementById('recent-updates').hidden = !changes;
      document.getElementById('school-updates-count').textContent = changes + (changes === 1 ? ' change' : ' changes');
    } else {
      status.textContent = 'Sample schedule';
      document.getElementById('recent-updates').hidden = true;
    }
    gamesLoaded(games);
    // The school's uploaded logo, if any, for its side of each game (the conference logo stands in for a missing one).
    const schoolLogo = school?.logo && !school.logo.endsWith('shore-conference.svg') ? school.logo : null;
    renderUpcoming(games, { showChanged: true, school: schoolSlug, matchups: true, schoolLogo });
    const noUpcoming = document.querySelector('#upcoming .empty-schedule');
    if (noUpcoming && site) {
      const other = siteLink.cloneNode(true);
      other.removeAttribute('id');
      other.className = '';
      noUpcoming.append(' ', other);
    }
    const params = new URLSearchParams(location.search);
    const schoolSelection = params.has('year') || params.has('team') ? await coverage : null;
    renderCalendar(games, { schoolSlug, schoolSelection, schoolLogo });
    setSubscriptionLink({ scope: 'school', school: schoolSlug });
  } catch (error) {
    gamesLoaded([]);
    // The Schedule tab is the one that opens, so its status line says what happened.
    status.textContent = error.message;
    document.getElementById('schedule-retry').hidden = false;
    document.getElementById('subscribe-calendar').hidden = true;
    document.getElementById('calendar-filters').hidden = true;
    // Next games is on the School info tab, so it says so too; the other sections that depend on the schedule stay hidden.
    document.getElementById('upcoming').textContent = error.message;
    document.getElementById('recent-updates').hidden = true;
  }
} else {
  // Only when the school does not exist, not when its details failed to load.
  if (!profileError) globalThis.hidePageFromSearch?.();
  document.getElementById('page-title').textContent = profileError ? 'Schedule unavailable' : 'School not found';
  document.getElementById('school-welcome').hidden = false;
  document.getElementById('school-welcome').textContent =
    profileError?.message ?? 'Choose a school from the directory.';
  document.getElementById('all-schools-link').hidden = false;
  document.getElementById('subscribe-calendar').hidden = true;
  document.getElementById('school-content').hidden = true;
}
})();

function formatBusTime(time) {
  const [hour, minute] = time.split(':');
  return (Number(hour) % 12 || 12) + ':' + minute + (Number(hour) < 12 ? ' AM' : ' PM');
}

// Shows the school's Live stream link under Subscribe and School's Athletic Site in the side column.
async function showLiveStream(school) {
  const button = document.getElementById('school-stream-link');
  if (!button || typeof shoreSupabase === 'undefined' || !shoreSupabase.url || typeof liveStreamLink !== 'function') return;
  try {
    const response = await fetch(shoreSupabase.url + '/rest/v1/school_live_streams?select=url&school_id=eq.' + encodeURIComponent(school), {
      headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey },
      signal: AbortSignal.timeout(10000) });
    if (!response.ok) return;
    const rows = await response.json();
    const url = Array.isArray(rows) ? liveStreamLink(rows[0]?.url).url : '';
    if (!url) return;
    button.href = url;
    button.hidden = false;
  } catch {
    // No button when the link can't load; the rest of the page is unaffected.
  }
}
