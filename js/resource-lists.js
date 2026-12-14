// Groups and labels the division lists for the Information page. No page access, so tests can run it.
// Named for division lists: js/team-info.js has its own seasonLabel(season, year), and pages load both.
function divisionSeasonLabel(list) {
  return list.season === 'Winter' ? 'Winter ' + list.year + '–' + String(list.year + 1).slice(2) : list.season + ' ' + list.year;
}

// "Boys Soccer" when a sport has more than one list in that school year (Girls Volleyball in the fall, Boys in the
// spring), plain "Football" when it has one. Next year's copy of a list doesn't count, so the label (and the sport
// page address made from it) stays the same.
function divisionTeamLabel(list, lists) {
  const sport = list.sports[0];
  const schoolYear = item => item.season === 'Spring' ? item.year - 1 : item.year;
  const shared = lists.filter(other => other.sports[0] === sport && schoolYear(other) === schoolYear(list)).length > 1;
  return shared && list.genders.length === 1 ? list.genders[0] + ' ' + sport : sport;
}

// A stable name for one list in links such as divisions.html?team=girls-soccer-fall-2026.
function divisionListKey(list) {
  return [...list.genders, list.sports[0], list.season, list.year].join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

// One group per season and year, in the order the lists are recorded.
function divisionGroups(lists) {
  const groups = [];
  for (const list of lists) {
    const label = divisionSeasonLabel(list);
    let group = groups.find(item => item.label === label);
    if (!group) groups.push(group = { label, teams: [] });
    group.teams.push({ label: divisionTeamLabel(list, lists), list });
  }
  return groups;
}

// Everything the division pop-up shows for one list: each division with every team in it, in the
// list's own order. An entry names one school or several ("brick-township/brick-memorial" is one team
// line naming both); each school gets its name and page. A printed name is shown as is, with no link.
function divisionBreakdown(list, schools) {
  const entries = Object.entries(list.divisions || {});
  const team = entry => {
    const slugs = divisionEntrySchools(entry, schools);
    if (!slugs.length) return { name: entry, schools: [] };
    const named = slugs.map(slug => ({ slug, name: schools[slug].name }));
    return { name: named.map(school => school.name).join(' / '), schools: named };
  };
  const divisions = entries.map(([name, members]) => ({
    name,
    members: list.complete ? members.map(team) : null,
  }));
  const teams = list.complete ? entries.reduce((total, [, members]) => total + members.length, 0) : 0;
  let summary;
  if (!entries.length) summary = 'Divisions are not copied here yet. The saved list has them all.';
  else if (!list.complete) summary = 'Division names only. The saved list has the schools.';
  else if (!list.allDivisions) summary = 'Only some divisions are copied here. The saved list has them all.';
  else summary = 'All ' + entries.length + (entries.length === 1 ? ' division, ' : ' divisions, ') + teams + ' teams.';
  return { divisions, summary, notes: list.notes || [], reviewed: list.reviewed };
}

// Tournament tiles on the Information page: the same sports and seasons as the division lists. A sport with its
// own page (data/sport-pages.js) links there; any other sport lists its saved tournament files. A file names its
// sport; when its title also says Boys or Girls it belongs to that team only, otherwise to every team in the sport.
// Sports with division lists but no conference tournament: no tile, no sport page and no editor entry. Another
// conference changes this one line.
const sportsWithoutTournament = ['football'];

function tournamentSportSlug(label) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// One list per team: this school year's, else the latest earlier one, else the first coming one. Tournament tiles
// and sport pages use it, so publishing next year's divisions doesn't add a second year of tiles.
function currentDivisionLists(lists, today = new Date()) {
  const thisYear = today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1;
  const schoolYear = list => list.season === 'Spring' ? list.year - 1 : list.year;
  const team = list => [...list.genders, list.sports[0], list.season].join('|');
  const best = new Map();
  for (const list of lists) {
    const held = best.get(team(list));
    const rank = item => schoolYear(item) <= thisYear ? schoolYear(item) : -schoolYear(item) - 10000;
    if (!held || rank(list) > rank(held)) best.set(team(list), list);
  }
  return lists.filter(list => best.get(team(list)) === list);
}

function tournamentTileGroups(lists, records, pages = {}) {
  return divisionGroups(currentDivisionLists(lists)).map(group => ({
    label: group.label,
    tiles: group.teams.filter(team => !sportsWithoutTournament.includes(tournamentSportSlug(team.label))).map(team => {
      const slug = tournamentSportSlug(team.label);
      const genders = (team.list.genders ?? []).map(gender => gender.toLowerCase());
      // The sport may be typed as "Basketball", "Boys Basketball" or "boys' basketball"; the gender can be in the
      // sport or the title.
      const sports = (team.list.sports ?? []).map(sport => sport.toLowerCase());
      const files = records.filter(record => {
        const typed = String(record.sport ?? '').toLowerCase().replace(/’/g, "'");
        if (!sports.includes(typed.replace(/\b(boys|girls)'?\s*/g, '').trim())) return false;
        const named = (typed + ' ' + String(record.title)).match(/\b(boys|girls)\b/i)?.[1].toLowerCase();
        return !named || !genders.length || genders.includes(named);
      });
      return { label: team.label, slug, page: Boolean(pages[slug]), files };
    }),
  }));
}
