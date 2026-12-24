// Tournament dates are entered once, on the Quick Chart (AD Resources). The Tournaments editor takes a conference
// championship's first and last day from it, and saving the chart moves the dates of every tournament that follows it.
// No page access here, so tests can run it.

// The chart covers each sport's conference championship, not the Coaches Cup and other second tournaments.
const chartTournamentKeys = ['sct', 'girls-sct'];

// A championship's days on the chart in one calendar year: { sport, start, end }, or null when the chart has none. The
// chart lists some sports once for boys and girls ("Swimming") and calls the spring sport "Spring Track".
function tournamentChartDates(chart, sportName, key, season) {
  if (!chartTournamentKeys.includes(key) || !/^\d{4}$/.test(season ?? '')) return null;
  const days = value => (Array.isArray(value) ? value : [value]).flatMap(item => String(item ?? '').split('/'))
    .filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort();
  for (const name of [sportName, String(sportName).replace(/^(Boys|Girls) /, ''), 'Spring ' + sportName]) {
    for (const { years } of chart?.seasons ?? []) for (const { sports } of years ?? []) {
      const entry = sports.find(item => item.sport === name);
      const finals = days(entry?.finals), start = days(entry?.start)[0] ?? (entry?.format === 'one-day' ? finals[0] : '') ?? '';
      const end = finals.at(-1) ?? '';
      if ((end || start).startsWith(season)) return { sport: name, start, end };
    }
  }
  return null;
}

// "Feb 9 to Feb 21", for one day "Jan 28".
function chartDatesText({ start, end }) {
  const day = value => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(value + 'T12:00:00Z'));
  if (!start) return 'ends ' + day(end);
  if (!end) return 'starts ' + day(start);
  return start === end ? day(start) : day(start) + ' to ' + day(end);
}

// Whether a saved season follows the chart: the office's own choice, or before one is made, whether it has no dates yet
// or its dates already say the same.
function followsChart(current, dates) {
  return Boolean(dates && current && (current.fromChart ??
    ((!current.start && !current.end) || ((current.start ?? '') === dates.start && (current.end ?? '') === dates.end))));
}

// Moves the dates of every tournament that follows the chart, in place. Returns the sports that changed. A sport the
// chart no longer dates keeps what it has.
function applyChartDates(sports, chart) {
  const changed = [];
  for (const sport of Object.values(sports)) for (const { key, current } of sport.tournaments ?? []) {
    if (!current?.fromChart) continue;
    const dates = tournamentChartDates(chart, sport.name, key, current.season);
    if (!dates || ((current.start ?? '') === dates.start && (current.end ?? '') === dates.end)) continue;
    for (const field of ['start', 'end']) { if (dates[field]) current[field] = dates[field]; else delete current[field]; }
    if (!changed.includes(sport.name)) changed.push(sport.name);
  }
  return changed;
}
