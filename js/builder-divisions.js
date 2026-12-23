// Division-name choices from the saved/published lists. Choosing a division checks its schools in the roster
// (builderDivisionSchools); the committee can still add or remove any school afterwards.
// A list with no divisions yet (Bowling, before the conference posts it) gives no names, so it is left out.
function builderSportLists(lists, sport) {
  return lists.filter(list => Object.keys(list.divisions ?? {}).length && list.sports.some(name =>
    teamSportName(name) === sport || list.genders.some(gender => teamSportName(name, gender) === sport)));
}

// The latest edition on or before the schedule year; a sport's earliest edition when none is that old.
function builderEdition(lists, year, allowLater = false) {
  const earlier = lists.filter(list => list.year <= Number(year));
  const pool = earlier.length ? earlier : allowLater ? lists : [];
  if (!pool.length) return [];
  const edition = earlier.length ? Math.max(...pool.map(list => list.year)) : Math.min(...pool.map(list => list.year));
  return pool.filter(list => list.year === edition);
}

// A Boys and Girls schedule draws on the boys' and the girls' lists together.
const builderListGenders = gender => gender === 'Boys and Girls' ? ['Boys', 'Girls'] : [gender];

// The lists the division names come from: this team's season and year when saved, else the nearest edition.
function builderCurrentLists(lists, { sport, gender, season, year }) {
  const forSport = builderSportLists(lists, sport);
  const forGender = forSport.filter(list => builderListGenders(gender).some(item => list.genders.includes(item)));
  const exact = builderEdition(forGender.filter(list => list.season === season), year);
  const current = exact.length ? exact
    : [forGender, forSport].map(group => builderEdition(group, year)).find(group => group.length) ?? builderEdition(forSport, year, true);
  return { exact, current };
}

function builderDivisionChoices(lists, { sport, gender, season, year, level }) {
  const { exact, current } = builderCurrentLists(lists, { sport, gender, season, year });
  const names = [...new Set((current.length ? current : lists).flatMap(list => Object.keys(list.divisions ?? {})))];
  if (!sport) return { names: [], note: 'Choose a sport to see its division names.' };
  let note;
  if (!current.length) {
    note = 'No saved division list for ' + sport + ' yet, so these names come from other sports. Confirm the participating schools.';
  } else if (!exact.length) {
    const [list] = current;
    note = 'Division names from the ' + list.genders.join('/') + ' ' + list.season + ' ' + list.year + ' ' + sport + ' list. Confirm the participating schools.';
  } else {
    note = 'Division names from ' + season + ' ' + current[0].year + '. Confirm the participating schools.';
  }
  if (current.length && level !== 'Varsity') note += ' The saved list covers varsity.';
  return { names, note };
}

// Moves gender and season to a sport's saved list when the current choice has none (football is boys, fall).
function builderTeamDefaults(lists, { sport, gender, season }) {
  const forSport = builderSportLists(lists, sport);
  if (!forSport.length) return { gender, season };
  const genders = [...new Set(forSport.flatMap(list => list.genders))];
  // Boys and Girls suits any sport with both a boys' and a girls' list.
  if (genders.includes('Boys') && genders.includes('Girls')) genders.push('Boys and Girls');
  const nextGender = genders.includes(gender) ? gender : genders[0];
  const seasons = [...new Set(forSport.filter(list => builderListGenders(nextGender).some(item => list.genders.includes(item)))
    .map(list => list.season))];
  return { gender: nextGender, season: seasons.includes(season) ? season : seasons[0] };
}

// The schools in one division of the lists its name came from, as directory slugs, for checking in the roster. A Boys
// and Girls schedule takes the schools from both lists. A printed name with no directory school is left out and
// counted. Returns { slugs: null } when the list has the division's name but not its schools.
function builderDivisionSchools(lists, setup, division) {
  if (!division) return { slugs: null, missing: [] };
  // Names may fall back to other teams/seasons; their schools must never become this team's roster.
  const { exact } = builderCurrentLists(lists, setup);
  const holding = exact.filter(list => Object.hasOwn(list.divisions ?? {}, division));
  if (!holding.length || holding.some(list => !list.complete)) return { slugs: null, missing: [] };
  const schools = typeof shoreSchools === 'undefined' ? {} : shoreSchools;
  const slugs = new Set(), missing = [];
  for (const list of holding) {
    for (const entry of list.divisions[division]) {
      const found = divisionEntrySchools(entry, schools);
      if (found.length) found.forEach(slug => slugs.add(slug));
      else missing.push(entry);
    }
  }
  return { slugs: [...slugs], missing, source: [...new Set(holding.map(divisionSeasonLabel))].join(', ') };
}
