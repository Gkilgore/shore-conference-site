// Groups and labels the division lists for the Information page. No page access, so tests can run it.
// Named for division lists: js/team-info.js has its own seasonLabel(season, year), and pages load both.
function divisionSeasonLabel(list) {
  return list.season === 'Winter' ? 'Winter ' + list.year + '–' + String(list.year + 1).slice(2) : list.season + ' ' + list.year;
}

// "Boys Soccer" when a sport has lists for more than one team (Girls Volleyball in the fall, Boys in the spring),
// plain "Football" when it has one. Another year's list for the same team doesn't count, so the label (and the sport
// page address made from it) stays the same from year to year.
function divisionTeamLabel(list, lists) {
  const sport = list.sports[0];
  const teams = new Set(lists.filter(other => other.sports[0] === sport).map(other => other.genders.join('/') + '|' + other.season));
  const shared = teams.size > 1;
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
  let summary = '';
  // A sport whose list the conference has not posted yet has no source to point to (Bowling, December 2026).
  if (!entries.length) summary = list.url ? 'Division list unavailable. See the source list.' : 'The conference has not posted these divisions yet.';
  else if (!list.complete) summary = 'Schools not listed. See the source list.';
  else if (!list.allDivisions) summary = 'Partial division list. See the source list.';
  return { divisions, summary, notes: list.notes || [], reviewed: list.reviewed };
}

// Tournament tiles on the Information page: the same sports and seasons as the division lists. A sport with its
// own page (data/sport-pages.js) links there; any other sport lists its saved tournament files. A file names its
// sport; when its title also says Boys or Girls it belongs to that team only, otherwise to every team in the sport.
// Sports with division lists but no conference tournament: no tile, no sport page and no editor entry. Another
// conference changes this one line.
// Sports with no Shore Conference Tournament, so no tile on Tournaments: football, and flag football for now (Alexa,
// December 21, 2026).
const sportsWithoutTournament = ['football', 'flag-football'];

function tournamentSportSlug(label) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// The lists the public site shows: one per team and season, the newest published. Publishing Fall 2027 replaces
// Fall 2026 on the Divisions page, while Winter and Spring keep their lists until their new year is published.
function liveDivisionLists(lists) {
  const team = list => [...list.genders, list.sports[0], list.season].join('|');
  const newest = new Map();
  for (const list of lists) if (!newest.has(team(list)) || list.year > newest.get(team(list)).year) newest.set(team(list), list);
  return lists.filter(list => newest.get(team(list)) === list);
}

// The public Divisions page's groups: the live lists, always Fall, then Winter, then Spring, whatever year each
// season's live list is from (Fall 2027 can be live beside Winter 2026–27 and Spring 2027).
function liveDivisionGroups(lists) {
  const seasons = ['Fall', 'Winter', 'Spring'];
  return divisionGroups(liveDivisionLists(lists))
    .sort((a, b) => seasons.indexOf(a.teams[0].list.season) - seasons.indexOf(b.teams[0].list.season));
}

// The live list that replaced this one (the same team and season, a later year), or the list itself when it is live.
function liveDivisionListFor(list, lists) {
  const team = item => [...item.genders, item.sports[0], item.season].join('|');
  return liveDivisionLists(lists).find(item => team(item) === team(list)) ?? list;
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
// Filter the visible season groups in place so a division button keeps its dialog and focus target.
function setupSportSearch(host) {
  const input = document.getElementById('sport-search');
  if (!input) return () => {};
  const count = document.getElementById('sport-search-count');
  const clear = document.getElementById('sport-search-clear');
  input.closest('.sport-search').hidden = false;
  function filter() {
    const terms = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let matches = 0;
    for (const group of host.querySelectorAll('.season-tiles')) {
      const heading = group.previousElementSibling;
      let visible = 0;
      for (const tile of group.children) {
        const name = (heading.textContent + ' ' + tile.firstElementChild.textContent).toLowerCase();
        tile.hidden = !terms.every(term => name.includes(term));
        if (!tile.hidden) visible++;
      }
      heading.hidden = group.hidden = visible === 0;
      matches += visible;
    }
    count.textContent = !terms.length ? '' : matches ? matches + (matches === 1 ? ' result' : ' results') : 'No sports match your search.';
    clear.hidden = !terms.length;
  }
  input.addEventListener('input', filter);
  clear.addEventListener('click', () => {
    input.value = '';
    filter();
    input.focus();
  });
  return focusedTile => {
    filter();
    if (focusedTile) {
      const replacement = document.getElementById(focusedTile);
      (replacement && !replacement.hidden ? replacement : input).focus({ preventScroll: true });
    }
  };
}
