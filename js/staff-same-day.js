// Before an AD saves a game: the school's other games for the same team (sport, boys/girls and level) on the same
// date. Two games in a day can be right (a doubleheader, a tournament), so the editor asks rather than blocks.
// Canceled and postponed games don't count: a replacement game that day is normal. Neither does the game being edited.
function findSameDayGames(games, input) {
  if (!input?.game_date || input.status === 'Canceled') return [];
  const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
  return (games ?? []).filter(game => (input.id == null || game.id !== input.id) &&
    game.game_date === input.game_date && !['Canceled', 'Postponed'].includes(game.status) &&
    same(game.teams?.sport, input.sport) && same(game.teams?.gender, input.gender) && same(game.teams?.level, input.level));
}

// Before an AD saves a home game: the school's other home games at the same venue that day starting within an hour of
// it, for any team or level (back-to-back games on one field are normal; two at once are a double booking). Away games
// are at other schools' venues, so they aren't checked. A game with no start time (TBD) can't be compared.
const venueWindowMinutes = 60;
function findVenueConflicts(games, input, windowMinutes = venueWindowMinutes) {
  const clock = time => { const [hour, minute] = String(time ?? '').split(':').map(Number); return hour * 60 + minute; };
  const place = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!input?.game_date || input.status === 'Canceled' || input.home_away !== 'Home' || !place(input.location) ||
    !input.start_time || Number.isNaN(clock(input.start_time))) return [];
  const start = clock(input.start_time);
  return (games ?? []).filter(game => (input.id == null || game.id !== input.id) &&
    game.game_date === input.game_date && game.home_away === 'Home' && !['Canceled', 'Postponed'].includes(game.status) &&
    place(game.location) === place(input.location) && game.start_time && !Number.isNaN(clock(game.start_time)) &&
    Math.abs(clock(game.start_time) - start) <= windowMinutes);
}
