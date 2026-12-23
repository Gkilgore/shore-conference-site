// Reads published calendars and prepares app-independent subscription links.
function calendarFeedUrl(options = {}, format = 'ics') {
  const url = new URL('/functions/v1/public-calendar', shoreSupabase.url);
  for (const [key, value] of Object.entries(options)) if (value) url.searchParams.set(key, value);
  if (format !== 'ics') url.searchParams.set('format', format);
  return url.href;
}

// One name for a sport however a school typed it: "Boys Basketball", "basketball " and "Basketball" all read
// "basketball". Used to match a chosen sport to games, since schools store sport names in different forms.
function sportKey(sport) {
  return String(sport ?? '').toLowerCase().replace(/[\u2019']/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(boys|girls|coed|mens|womens) /, '');
}

async function loadPublicCalendar(options) {
  // A refused or timed-out request has browser wording such as "Failed to fetch", so it gets the site's own message.
  const failed = status => Object.assign(new Error('The schedule didn’t load. Refresh to try again.'), { status });
  let response;
  try {
    response = await fetch(calendarFeedUrl(options, 'json'), { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  } catch { throw failed(); }
  if (response.status === 404) {
    const error = new Error('School not found. Choose a school from the directory.');
    error.status = 404;
    throw error;
  }
  if (!response.ok) throw failed(response.status);
  try { return await response.json(); } catch { throw failed(); }
}

function publicCalendarEvents(schedule) {
  const formatTime = time => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
    .format(new Date('2000-01-01T' + time));
  // The calendar function deployed before November 16 sends its middle-dot separators re-encoded as
  // "Â·". Repair them here; the fixed function source no longer produces them once redeployed.
  const repair = text => typeof text === 'string' ? text.replaceAll('\u00c2\u00b7', '\u00b7') : text;
  // A combined Boys & Girls entry whose teams travel separately names each team's time: "Boys 2:30 PM · Girls 2:45 PM".
  const teamTimes = (game, field) => (game.teams ?? []).filter(team => team.transportation?.[field])
    .map(team => team.gender + ' ' + formatTime(team.transportation[field])).join(' \u00b7 ');
  // The calendar function puts "· Scrimmage" in the title for subscribed calendars; the website shows a tag instead.
  return schedule.events.map(game => ({ ...game, title: repair(game.title)?.replace(' \u00b7 Scrimmage', ''),
    classNames: [...(game.status === 'Scheduled' ? [] : ['is-' + game.status.toLowerCase()]),
      ...(game.game_type === 'Scrimmage' ? ['is-scrimmage'] : [])],
    bus: game.transportation?.bus_departure ? 'Bus ' + formatTime(game.transportation.bus_departure)
      : teamTimes(game, 'bus_departure') && 'Bus ' + teamTimes(game, 'bus_departure'),
    earlyDismissal: game.transportation?.early_dismissal_time
      ? formatTime(game.transportation.early_dismissal_time) : teamTimes(game, 'early_dismissal_time'),
  }));
}

function setSubscriptionLink(options) {
  const link = document.getElementById('subscribe-calendar');
  if (!link) return;
  const sample = new URLSearchParams(location.search).get('sample') === '1';
  link.hidden = sample;
  if (sample) return;
  const filters = document.getElementById('calendar-filters');
  const update = () => {
    const query = new URLSearchParams(options);
    for (const name of ['school', 'sport', 'gender', 'level', 'search']) {
      const value = filters?.elements[name]?.value;
      if (value) query.set(name, value);
    }
    // The conference calendar is varsity unless a level is chosen, so its "All levels" choice is sent as level=All.
    if (options.scope === 'conference' && filters?.elements.level && !filters.elements.level.value) query.set('level', 'All');
    link.href = 'subscribe.html?' + query;
  };
  filters?.addEventListener('input', update);
  filters?.addEventListener('reset', () => setTimeout(update, 0));
  update();
}
