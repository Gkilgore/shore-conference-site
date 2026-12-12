// Finds opponent choices for the staff game editor and prepares saved game values.
function searchStaffOpponents(directory, query, schoolSlug) {
  const aliases = {
    'middletown high school north': 'middletown north',
    'middletown high school south': 'middletown south',
    'ocean academy charter school': 'ocean academy',
    'st. rose high school': 'saint rose',
    'toms river high school east': 'toms river east',
    'toms river high school north': 'toms river north',
    'toms river high school south': 'toms river south',
    'wall high school': 'wall township',
  };
  const typed = query.trim().toLocaleLowerCase();
  const normalized = aliases[typed] ?? typed.replace(/ high school$/, '');
  const words = normalized.split(/\s+/).filter(Boolean);
  const groups = [
    { source: 'conference', title: 'Shore Conference', items: [] },
    { source: 'custom', title: 'Saved schools', items: [] },
    { source: 'njsiaa', title: 'NJSIAA schools', items: [] },
  ];
  for (const item of directory) {
    // Saved schools are shared by every AD; a removed or merged one is hidden from new picks.
    if (item.slug === schoolSlug || item.hidden_at) continue;
    const group = groups.find(group => group.source === item.source);
    if (group && words.every(word => item.name.toLocaleLowerCase().includes(word))) group.items.push(item);
  }
  for (const group of groups) {
    group.items.sort((a, b) => a.name.localeCompare(b.name));
    group.items.length = Math.min(group.items.length, 8);
  }
  return groups.filter(group => group.items.length);
}

function opponentSelection(item) {
  return {
    opponent_school_id: item?.source === 'conference' ? item.slug : null,
    opponent_directory_slug: item?.slug ?? null,
    opponent_name: item?.source === 'conference' ? null : item?.name ?? null,
  };
}

function opponentAwayVenue(homeAway, currentVenue, item) {
  if (homeAway !== 'Away' || currentVenue.trim() || !item?.address) return currentVenue;
  return item.name + ', ' + item.address;
}

function opponentTown(address) {
  const last = (address ?? '').split(',').at(-1).trim();
  return last.replace(/\s+NJ\s+\d{5}(?:-\d{4})?$/i, '').trim() || last;
}

// The other teams in a multi-team event (a tri-meet, a quad), by name, in order. A game's extra teams come from
// the game_opponents table on staff pages, or as extra_opponents in a posted game's public copy.
function extraOpponentNames(game, nameOf = () => '') {
  return [...(game?.game_opponents ?? game?.extra_opponents ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map(item => nameOf(item.opponent_school_id) || item.opponent_name || nameOf(item.opponent_directory_slug) || 'Opponent');
}
// "Holmdel", "Holmdel & Marlboro", "Holmdel, Marlboro & Wall".
function joinTeamNames(names) {
  return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
}
// Everyone the school plays in one game, after "vs." or "@": at home "Holmdel, Marlboro & Wall"; away, the host
// first, "Holmdel (with Marlboro & Wall)". A game with one opponent reads as before.
function matchupOpponents(game, first, nameOf = () => '') {
  const extra = extraOpponentNames(game, nameOf);
  if (!extra.length) return first;
  return game.home_away === 'Away' ? first + ' (with ' + joinTeamNames(extra) + ')' : joinTeamNames([first, ...extra]);
}
