// Division-name choices from the saved/published lists; choosing a name never changes the builder roster.
function builderDivisionChoices(lists, { sport, gender, season, year, level }) {
  const matches = lists.filter(list => list.season === season && list.genders.includes(gender) &&
    list.sports.some(name => teamSportName(name, gender) === sport) && list.year <= Number(year));
  const latestYear = Math.max(...matches.map(list => list.year));
  const current = matches.filter(list => list.year === latestYear);
  const names = [...new Set((current.length ? current : lists).flatMap(list => Object.keys(list.divisions ?? {})))];
  let note;
  if (!current.length) {
    note = 'No saved division list for this team and year. These are conference division names; confirm the participating schools.';
  } else {
    note = 'Division names from ' + season + ' ' + latestYear + '. Confirm the participating schools.';
    if (level !== 'Varsity') note += ' The saved list covers varsity.';
  }
  return { names, note };
}
