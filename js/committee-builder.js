// Keeps one committee matchup and separate game details for its two schools.
const committeeBuilder = (() => {
  const schools = Object.freeze({
    'colts-neck': 'Colts Neck',
    marlboro: 'Marlboro',
    'shore-regional': 'Shore Regional',
  });

  function create() {
    return { nextId: 1, games: [] };
  }

  function validate(schedule, { date, home, away }, currentId) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date) : null;
    if (!day || Number.isNaN(+day) || day.toISOString().slice(0, 10) !== date) {
      throw new Error('Enter a valid game date.');
    }
    if (!Object.hasOwn(schools, home) || !Object.hasOwn(schools, away) || home === away) {
      throw new Error('Pick two different schools.');
    }
    if (schedule.games.some(game => game.id !== currentId && game.date === date &&
      [game.home, game.away].includes(home) && [game.home, game.away].includes(away))) {
      throw new Error('These schools already have this game on that date.');
    }
  }

  function add(schedule, { date, home, away }) {
    validate(schedule, { date, home, away });
    const game = { id: schedule.nextId++, date, home, away, released: false, details: {} };
    schedule.games.push(game);
    return game;
  }

  function draftGame(schedule, id) {
    const game = schedule.games.find(entry => entry.id === id);
    if (!game || game.released) throw new Error('Only draft games can be changed before they are released.');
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

  function release(schedule) {
    const draftGames = schedule.games.filter(game => !game.released);
    draftGames.forEach(game => { game.released = true; });
    return draftGames.length;
  }

  function calendar(schedule, school) {
    return schedule.games.filter(game => game.released && [game.home, game.away].includes(school))
      .map(game => ({
        id: game.id,
        date: game.date,
        opponent: game.home === school ? game.away : game.home,
        site: game.home === school ? 'Home' : 'Away',
        time: game.details[school]?.time ?? '',
        location: game.details[school]?.location ?? '',
      }))
      .sort((first, second) => first.date.localeCompare(second.date));
  }

  function setDetails(schedule, id, school, { time, location }) {
    const game = schedule.games.find(entry => entry.id === id && entry.released);
    if (!game || ![game.home, game.away].includes(school)) {
      throw new Error('This game is unavailable on the selected school’s calendar.');
    }
    const venue = location.trim();
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || !venue || venue.length > 160) {
      throw new Error('Enter a start time and a location of up to 160 characters.');
    }
    game.details[school] = { time, location: venue };
  }

  return { schools, create, add, update, remove, release, calendar, setDetails };
})();
