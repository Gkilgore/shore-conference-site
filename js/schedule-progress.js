// How far the schools have got with posting a schedule the conference sent, in words for Saved schedules and the office's
// Overview. rows come from the database's read_schedule_progress: one per school, with counts only.

// "4 of 6 schools have posted every game." Only schools that run their schedules here are waited on; the others' games
// already show on the conference calendar.
function scheduleProgress(rows = []) {
  const waits = rows.filter(row => row.waits), done = waits.filter(row => row.posted >= row.games);
  const waiting = waits.filter(row => row.posted < row.games);
  const text = !rows.length ? '' : !waits.length ? 'No school in this schedule posts its own games here.'
    : !waiting.length ? (waits.length === 1 ? 'The one school that posts here has posted every game.' : (waits.length === 2 ? 'Both' : 'All ' + waits.length) + ' schools have posted every game.')
      : done.length + ' of ' + waits.length + (waits.length === 1 ? ' school has' : ' schools have') + ' posted every game.';
  return { text, waiting, done: done.length, total: waits.length, toEmail: rows.reduce((sum, row) => sum + (row.to_email ?? 0), 0) };
}

// One school's line: "3 of 12 posted".
function schoolProgress(row) {
  if (!row.waits) return row.posted ? row.posted + ' of ' + row.games + ' posted' : 'Shows from the conference schedule';
  if (row.posted >= row.games) return row.games === 1 ? 'Posted its game' : 'Posted all ' + row.games;
  return row.posted ? row.posted + ' of ' + row.games + ' posted' : 'Not started';
}

// "Girls Varsity Soccer · B North", the short name on Overview.
function scheduleShortTitle(document) {
  const { gender, level, sport, division } = document?.setup ?? {};
  return ([gender, level, sport].filter(Boolean).join(' ') || 'No team chosen') + (division ? ' · ' + division : '');
}

// "2027 · Girls · Varsity · Soccer · B North", the name a saved schedule goes by in every staff list.
function scheduleTitle(document) {
  const setup = document?.setup ?? {};
  return [setup.year, setup.gender, setup.level, setup.sport, setup.division || 'Unnamed division'].filter(Boolean).join(' · ');
}
