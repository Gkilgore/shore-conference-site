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
