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
      division: '', meetings: 1, roster: [], dates: [],
    } };
  }

  function validDate(date) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date) : null;
    return Boolean(day && !Number.isNaN(+day) && day.toISOString().slice(0, 10) === date);
  }

  function validate(schedule, { date, home, away }, currentId) {
    if (!validDate(date)) {
      throw new Error('Enter a valid game date.');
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
    for (const [key, choices] of Object.entries({ gender: ['Girls', 'Boys', 'Coed'], level: ['Varsity', 'JV', 'Freshman'], season: ['Fall', 'Winter', 'Spring'] })) {
      if (!choices.includes(input[key])) throw new Error(`Choose a valid ${key}.`);
      setup[key] = input[key];
    }
    setup.sport = teamSportName(setup.sport, setup.gender);
    if (!setup.sport) throw new Error('Choose a sport from the conference list.');
    setup.year = Number(input.year);
    setup.meetings = Number(input.meetings);
    if (!Number.isInteger(setup.year) || setup.year < 2000 || setup.year > 2100) throw new Error('Enter a schedule year from 2000 to 2100.');
    if (![1, 2].includes(setup.meetings)) throw new Error('Choose one or two games per opponent.');
    if (!Array.isArray(input.roster) || (complete && input.roster.length < 2) || input.roster.length > 48 ||
      new Set(input.roster).size !== input.roster.length || input.roster.some(id => !Object.hasOwn(schools, id))) {
      throw new Error('Choose at least two different schools from the directory.');
    }
    setup.roster = [...input.roster];
    if (!Array.isArray(input.dates) || (complete && !input.dates.length) || input.dates.length > 180 ||
      input.dates.some(date => !validDate(date)) || new Set(input.dates).size !== input.dates.length) {
      throw new Error('Enter up to 180 different, valid playing dates, one per line.');
    }
    if (input.dates.some(date => {
      const year = Number(date.slice(0, 4));
      const month = Number(date.slice(5, 7));
      return setup.season === 'Winter' ? year !== (month < 7 ? setup.year + 1 : setup.year) : year !== setup.year;
    })) throw new Error('Playing dates must belong to the selected schedule year.');
    setup.dates = [...input.dates].sort();
    if (schedule.games.some(game => !setup.roster.includes(game.home) || !setup.roster.includes(game.away))) {
      throw new Error('Remove games for an excluded school first, or generate a replacement schedule.');
    }
    schedule.setup = setup;
  }

  // Circle rotation: each round uses every school once; odd rosters have a bye.
  function generate(schedule) {
    configure(schedule, schedule.setup, true);
    const roster = [...schedule.setup.roster];
    if (roster.length % 2) roster.push(null);
    const rounds = roster.length - 1;
    const needed = rounds * schedule.setup.meetings;
    if (schedule.setup.dates.length < needed) throw new Error(`Add at least ${needed} playing dates for this roster and games-per-opponent choice.`);
    const candidate = create();
    candidate.setup = schedule.setup;
    candidate.nextId = schedule.nextId;
    const firstLeg = [];
    const order = schedule.setup.roster;
    const balanceSize = order.length % 2 ? order.length : order.length + 1;
    for (let round = 0; round < rounds; round++) {
      for (let pair = 0; pair < roster.length / 2; pair++) {
        const a = roster[pair], b = roster[roster.length - 1 - pair];
        if (!a || !b) continue;
        const distance = (order.indexOf(b) - order.indexOf(a) + balanceSize) % balanceSize;
        const [home, away] = distance <= Math.floor(balanceSize / 2) ? [a, b] : [b, a];
        firstLeg.push({ round, home, away });
        add(candidate, { date: schedule.setup.dates[round], home, away });
      }
      roster.splice(1, 0, roster.pop());
    }
    if (schedule.setup.meetings === 2) {
      for (const game of firstLeg) add(candidate, { date: schedule.setup.dates[rounds + game.round], home: game.away, away: game.home });
    }
    schedule.games = candidate.games;
    schedule.nextId = candidate.nextId;
    return schedule.games.length;
  }

  function review(schedule) {
    const issues = [];
    const totals = schedule.setup.roster.map(school => ({ school, home: 0, away: 0 }));
    for (const total of totals) {
      total.home = schedule.games.filter(game => game.home === total.school).length;
      total.away = schedule.games.filter(game => game.away === total.school).length;
      for (const date of new Set(schedule.games.map(game => game.date))) {
        if (schedule.games.filter(game => game.date === date && [game.home, game.away].includes(total.school)).length > 1) {
          issues.push(`${schools[total.school]} has more than one game on ${date}.`);
        }
      }
      if (Math.abs(total.home - total.away) > 1) issues.push(`${schools[total.school]} has ${total.home} home and ${total.away} away games.`);
    }
    const roster = schedule.setup.roster;
    for (let a = 0; a < roster.length; a++) for (let b = a + 1; b < roster.length; b++) {
      const pair = schedule.games.filter(game => [game.home, game.away].includes(roster[a]) && [game.home, game.away].includes(roster[b]));
      if (pair.length !== schedule.setup.meetings) issues.push(`${schools[roster[a]]} / ${schools[roster[b]]}: ${pair.length} of ${schedule.setup.meetings} games.`);
      else if (pair.length === 2 && pair[0].home === pair[1].home) issues.push(`${schools[roster[a]]} / ${schools[roster[b]]}: both games have the same host.`);
    }
    for (const game of schedule.games) if (!schedule.setup.dates.includes(game.date)) issues.push(`Game on ${game.date} is outside the selected playing dates.`);
    return { issues, totals };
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
      const game = add(schedule, entry);
      game.id = entry.id;
    }
    schedule.nextId = input.nextId;
    return schedule;
  }

  function add(schedule, { date, home, away }) {
    validate(schedule, { date, home, away });
    const game = { id: schedule.nextId++, date, home, away };
    schedule.games.push(game);
    return game;
  }

  function draftGame(schedule, id) {
    const game = schedule.games.find(entry => entry.id === id);
    if (!game) throw new Error('This matchup is no longer in the schedule.');
    return game;
  }

  function update(schedule, id, { date, home, away }) {
    const game = draftGame(schedule, id);
    validate(schedule, { date, home, away }, id);
    Object.assign(game, { date, home, away });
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

  return { schools, create, configure, generate, review, restore, add, update, remove, ready };
})();
