// Validates and generates a division master schedule before private AD handoff.
const committeeBuilder = (() => {
  const schools = Object.freeze(typeof shoreSchools === 'undefined' ? {
    'colts-neck': 'Colts Neck',
    marlboro: 'Marlboro',
    'shore-regional': 'Shore Regional',
  } : Object.fromEntries(Object.entries(shoreSchools).map(([id, school]) => [id, school.name])));

  function create() {
    return { nextId: 1, games: [], setup: {
      sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall', year: 2027,
      division: '', meetings: 1, maxStreak: 3, roster: [], dates: [], blackouts: [],
    } };
  }

  function validDate(date) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date) : null;
    return Boolean(day && !Number.isNaN(+day) && day.toISOString().slice(0, 10) === date);
  }

  function validate(schedule, { date, home, away }, currentId, restoring = false) {
    if (!validDate(date)) {
      throw new Error('Enter a valid game date.');
    }
    if (!restoring && schedule.setup.blackouts.some(day => day.date === date)) {
      throw new Error(`The game date ${date} is a blackout date. Choose another date.`);
    }
    if (!Object.hasOwn(schools, home) || !Object.hasOwn(schools, away) || home === away) {
      throw new Error('Pick two different schools.');
    }
    if (![home, away].every(school => schedule.setup.roster.includes(school))) {
      throw new Error('Pick schools from this schedule’s roster.');
    }
    if (schedule.games.some(game => game.id !== currentId && game.date === date &&
      [game.home, game.away].includes(home) && [game.home, game.away].includes(away))) {
      throw new Error('These schools already have this game on that date.');
    }
  }

  function configure(schedule, input, complete = false) {
    const setup = {};
    for (const [key, limit] of [['sport', 60], ['division', 80]]) {
      if (typeof input[key] !== 'string' || ((complete || key === 'sport') && !input[key].trim()) || input[key].trim().length > limit) {
        throw new Error(`Enter a ${key} of up to ${limit} characters.`);
      }
      setup[key] = input[key].trim();
    }
    for (const [key, choices] of Object.entries({ gender: ['Girls', 'Boys', 'Coed', 'Boys and Girls'], level: ['Varsity', 'JV', 'Freshman'], season: ['Fall', 'Winter', 'Spring'] })) {
      if (!choices.includes(input[key])) throw new Error(`Choose a valid ${key}.`);
      setup[key] = input[key];
    }
    setup.sport = teamSportName(setup.sport, setup.gender);
    if (!setup.sport) throw new Error('Choose a sport from the conference list.');
    setup.year = Number(input.year);
    setup.meetings = Number(input.meetings);
    if (!Number.isInteger(setup.year) || setup.year < 2000 || setup.year > 2100) throw new Error('Enter a schedule year from 2000 to 2100.');
    if (!Number.isInteger(setup.meetings) || setup.meetings < 1 || setup.meetings > 180) throw new Error('Enter 1 to 180 games per opponent.');
    setup.maxStreak = Number(input.maxStreak ?? 0);
    if (!Number.isInteger(setup.maxStreak) || setup.maxStreak < 0 || setup.maxStreak > 180) {
      throw new Error('Enter a home/away streak limit from 1 to 180, or 0 for no limit.');
    }
    if (!Array.isArray(input.roster) || (complete && input.roster.length < 2) || input.roster.length > 48 ||
      new Set(input.roster).size !== input.roster.length || input.roster.some(id => !Object.hasOwn(schools, id))) {
      throw new Error('Choose at least two different schools from the directory.');
    }
    setup.roster = [...input.roster];
    if (!Array.isArray(input.dates) || (complete && !input.dates.length) || input.dates.length > 180 ||
      input.dates.some(date => !validDate(date)) || new Set(input.dates).size !== input.dates.length) {
      throw new Error('Enter up to 180 different, valid playing dates, one per line.');
    }
    const blackouts = input.blackouts === undefined ? [] : input.blackouts;
    if (!Array.isArray(blackouts) || blackouts.length > 180 ||
      blackouts.some(day => !day || !validDate(day.date) || (day.note !== undefined && (typeof day.note !== 'string' || day.note.length > 200))) ||
      new Set(blackouts.map(day => day.date)).size !== blackouts.length) {
      throw new Error('Enter up to 180 different blackout dates with notes of up to 200 characters.');
    }
    setup.blackouts = blackouts.map(day => ({ date: day.date, note: (day.note || '').trim() })).sort((a,b) => a.date.localeCompare(b.date));
    if ([...input.dates, ...setup.blackouts.map(day => day.date)].some(date => {
      const year = Number(date.slice(0, 4));
      const month = Number(date.slice(5, 7));
      return setup.season === 'Winter' ? year !== (month < 7 ? setup.year + 1 : setup.year) : year !== setup.year;
    })) throw new Error('Playing dates and blackouts must belong to the selected schedule year.');
    setup.dates = [...input.dates].sort();
    if (schedule.games.some(game => !setup.roster.includes(game.home) || !setup.roster.includes(game.away))) {
      throw new Error('Remove games for an excluded school first, or generate a replacement schedule.');
    }
    schedule.setup = setup;
  }

  function generate(schedule, history) {
    // Nothing, including the ID counter or the old setup, changes on failure.
    const candidate = { ...schedule, games: schedule.games.filter(game => game.locked || game.pinned) };
    configure(candidate, schedule.setup, true);
    const games = builderGenerator.build(candidate.setup, candidate.games, history, schools);
    candidate.games = games;
    const report = review(candidate);
    if (report.issues.length) throw new Error(report.issues[0]);
    for (const game of games) {
      if (game.id === undefined) {
        if (!Number.isSafeInteger(candidate.nextId + 1)) throw new Error('No more game IDs are available in this master.');
        Object.assign(game, { id: candidate.nextId++, locked: false, pinned: false });
      }
    }
    Object.assign(schedule, candidate);
    return games.length;
  }

  function review(schedule) {
    const issues = [], preferences = [];
    const { roster, dates, blackouts, meetings, maxStreak } = schedule.setup;
    const bySchool = new Map(roster.map(school => [school, []])), byPair = new Map();
    const selected = new Set(dates), blocked = new Set(blackouts.map(day => day.date));
    for (const game of [...schedule.games].sort((a, b) => a.date.localeCompare(b.date))) {
      const key = builderGenerator.pairKey(game.home, game.away);
      if (!byPair.has(key)) byPair.set(key, []);
      byPair.get(key).push(game);
      bySchool.get(game.home)?.push(game);
      bySchool.get(game.away)?.push(game);
      if (blocked.has(game.date)) issues.push(`Game on ${game.date} falls on a blackout date.`);
      if (!selected.has(game.date)) issues.push(`Game on ${game.date} is outside the selected playing dates.`);
    }
    const totals = [];
    for (const [school, games] of bySchool) {
      const home = games.filter(game => game.home === school).length, away = games.length - home;
      totals.push({ school, home, away });
      if (Math.abs(home - away) > 1) issues.push(`${schools[school]} has ${home} home and ${away} away games.`);
      let lastDate, lastSide, run = 0, longest = 0, longestSide;
      for (const game of games) {
        if (game.date === lastDate) issues.push(`${schools[school]} has more than one game on ${game.date}.`);
        const side = game.home === school ? 'home' : 'away';
        run = side === lastSide ? run + 1 : 1;
        if (run > longest) { longest = run; longestSide = side; }
        lastSide = side;
        lastDate = game.date;
      }
      if (longest > 1) {
        const message = `${schools[school]} has ${longest} consecutive ${longestSide} games.`;
        if (maxStreak && longest > maxStreak) issues.push(`${message} The limit is ${maxStreak}.`);
        else preferences.push(message);
      }
    }
    for (let a = 0; a < roster.length; a++) for (let b = a + 1; b < roster.length; b++) {
      const pair = byPair.get(builderGenerator.pairKey(roster[a], roster[b])) || [];
      const label = `${schools[roster[a]]} / ${schools[roster[b]]}`;
      const hosted = pair.filter(game => game.home === roster[a]).length;
      if (pair.length !== meetings) issues.push(`${label}: ${pair.length} of ${meetings} games.`);
      else if (meetings === 2 && hosted !== 1) issues.push(`${label}: both games have the same host.`);
      else if (Math.abs(2 * hosted - meetings) > 1) issues.push(`${label}: ${schools[roster[a]]} hosts ${hosted} of ${meetings} games.`);
    }
    return { issues, preferences, totals };
  }

  // Rebuild a backup through normal validation before replacing any working data.
  function restore(input) {
    if (!input || !Array.isArray(input.games) || input.games.length > 3000 || !Number.isSafeInteger(input.nextId) || input.nextId < 1) throw new Error('This is not a valid Schedule Builder backup.');
    const schedule = create();
    configure(schedule, input.setup || schedule.setup);
    const ids = new Set();
    for (const entry of input.games) {
      if (!entry || !Number.isSafeInteger(entry.id) || entry.id < 1 || entry.id >= input.nextId || ids.has(entry.id)) throw new Error('The backup has invalid game records.');
      ids.add(entry.id);
      const { id, date, home, away, locked = true, pinned = false } = entry;
      if (typeof locked !== 'boolean' || typeof pinned !== 'boolean') throw new Error('The backup has invalid game protections.');
      validate(schedule, { date, home, away }, undefined, true);
      schedule.games.push({ id, date, home, away, locked, pinned });
    }
    schedule.nextId = input.nextId;
    return schedule;
  }

  function add(schedule, { date, home, away, pinned = false }) {
    validate(schedule, { date, home, away });
    if (schedule.games.length >= 3000 || !Number.isSafeInteger(schedule.nextId + 1)) throw new Error('This master cannot hold another game (maximum 3,000).');
    const game = { id: schedule.nextId++, date, home, away, locked: true, pinned: Boolean(pinned) };
    schedule.games.push(game);
    return game;
  }

  function draftGame(schedule, id) {
    const game = schedule.games.find(entry => entry.id === id);
    if (!game) throw new Error('This matchup is no longer in the schedule.');
    return game;
  }

  function update(schedule, id, { date, home, away, pinned }) {
    const game = draftGame(schedule, id);
    validate(schedule, { date, home, away }, id);
    Object.assign(game, { date, home, away, locked: true, pinned: pinned ?? game.pinned });
  }

  function setProtection(schedule, id, input) {
    const game = draftGame(schedule, id);
    for (const flag of ['locked', 'pinned']) {
      if (typeof input[flag] === 'boolean') game[flag] = input[flag];
    }
  }

  function remove(schedule, id) {
    const game = draftGame(schedule, id);
    schedule.games.splice(schedule.games.indexOf(game), 1);
  }

  function ready(schedule) {
    configure(schedule, schedule.setup, true);
    const report = review(schedule);
    if (!schedule.games.length || report.issues.length) throw new Error('Resolve the schedule review items before sending assignments.');
    return report;
  }

  return { schools, create, configure, generate, review, restore, add, update, setProtection, remove, ready };
})();
