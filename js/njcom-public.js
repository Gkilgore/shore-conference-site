// Shows a school's sports by year. Its NJ.com links are plain links, like a sport page's Live bracket:
// js/outside-links.js opens them in the shared viewer over the page.
// A sport offered with no year applies to the current school year and the years after it, so a team whose next
// season is posted still shows in that year's list. Each team also carries its newest listed season before this one
// (previous), for when its page for this year isn't on NJ.com yet.
function schoolSportsForYear(mappings, year, currentYear) {
  const chosen = new Map();
  const previous = new Map();
  for (const row of mappings.offerings) {
    if (row.school_id !== mappings.school.school_id) continue;
    if (row.academic_year_start === year ||
      (row.academic_year_start === null && year >= currentYear && !chosen.has(row.sport_key))) {
      chosen.set(row.sport_key, row);
    }
    if (Number.isInteger(row.academic_year_start) && row.academic_year_start < year && row.offered === true &&
      !(previous.get(row.sport_key)?.academic_year_start > row.academic_year_start)) previous.set(row.sport_key, row);
  }
  return mappings.sports.flatMap(sport => {
    const offering = chosen.get(sport.sport_key);
    return offering?.offered === true ? [{ sport, offering, previous: previous.get(sport.sport_key) ?? null }] : [];
  }).sort((a, b) => a.sport.sport.localeCompare(b.sport.sport) || a.sport.gender.localeCompare(b.sport.gender));
}

// A team's NJ.com link for a school year. When NJ.com has no page listed for that year (spring teams until NJ.com
// opens the new season), it opens the team's most recent season page instead of the school's NJ.com homepage.
function schoolTeamCoverage(school, { sport, offering, previous }, year) {
  const coverage = njcomCoverageLink(school, sport, offering, year);
  if (!coverage || coverage.url !== njcomSchoolUrl(school) || !previous) return coverage;
  const url = njcomSportUrl(school, sport, previous, previous.academic_year_start);
  if (!url) return coverage;
  const season = previous.academic_year_start + '–' + String(previous.academic_year_start + 1).slice(-2);
  return { url, label: 'View ' + season + ' on NJ.com', season };
}

function schoolSportAddress(school, year, team, sample) {
  const query = new URLSearchParams({ school, year: String(year) });
  if (team) query.set('team', team);
  if (sample) query.set('sample', '1');
  return 'school.html?' + query + (team ? '#school-calendar' : '#school-sports');
}

function schoolCoverageAnchor(coverage, teamName) {
  const link = document.createElement('a');
  link.href = coverage.url;
  const team = document.createElement('span');
  team.className = 'visually-hidden';
  team.textContent = ' for ' + teamName;
  link.append(coverage.label, team);
  return link;
}

// The team's division, read from the division lists (and any realignment the conference office has published),
// so a change to the lists shows here with no edit to this page. Nothing is shown when the lists don't place the team.
function schoolTeamDivision(school, sport, year) {
  if (typeof teamDivision !== 'function' || typeof shoreConferenceResources === 'undefined') return null;
  try {
    const result = teamDivision({ school: school.school_id, sport: sport.sport, gender: sport.gender, level: 'Varsity', date: year + '-09-01' });
    if (result.state !== 'assigned') return null;
    const key = typeof divisionListKey === 'function' ? divisionListKey(result.list) : '';
    return { name: result.division, key,
      href: key ? 'divisions.html?team=' + encodeURIComponent(key) + '&division=' + encodeURIComponent(result.division) : 'divisions.html' };
  } catch {
    return null;
  }
}

// The division pop-up on a school page, made the first time a Division line is clicked (js/division-dialog.js).
let schoolDivisionDialog = null;

// One of the team's posted games (any level). A combined Boys & Girls entry belongs to both teams.
function schoolTeamGame(game, sport) {
  return Boolean(game.start) && typeof sportKey === 'function' && sportKey(game.sport) === sportKey(sport.sport) &&
    (!sport.gender || game.gender === sport.gender || Boolean(game.genders?.includes(sport.gender)));
}
// The school year a team's link opens: the year of its next posted game when that is a later year than the one
// listed, so posting next season's schedule moves the team's link to it. Otherwise the listed year.
function schoolTeamYear(events, sport, year, today) {
  const next = (events ?? []).filter(game => schoolTeamGame(game, sport))
    .map(game => game.start.slice(0, 10)).filter(date => date >= today).sort()[0];
  const nextYear = next ? njcomAcademicYear(next) : null;
  return nextYear > year ? nextYear : year;
}

function schoolHiddenText(text) {
  const span = document.createElement('span');
  span.className = 'visually-hidden';
  span.textContent = text;
  return span;
}

// A label in a season's header row. Screen readers skip the row: each link says what it is.
function schoolColumnLabel(text) {
  const label = document.createElement('span');
  label.className = 'team-column-label';
  label.textContent = text;
  return label;
}

function schoolDivisionAnchor(division) {
  const tag = document.createElement('a');
  tag.className = 'team-division-link';
  tag.href = division.href;
  tag.append(schoolHiddenText('Division '), division.name);
  // Opens the sport's divisions in a pop-up over the Teams tab, so closing it leaves the visitor here. The link
  // still goes to the Divisions page for a new tab (Ctrl or middle click) or if the pop-up can't open.
  if (division.key && typeof startDivisionDialog === 'function') {
    tag.setAttribute('aria-haspopup', 'dialog');
    tag.addEventListener('click', event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      schoolDivisionDialog ??= startDivisionDialog();
      if (schoolDivisionDialog.openByKey(division.key, division.name, tag)) event.preventDefault();
    });
  }
  return tag;
}

// A plain See on NJ.com link (just NJ.com where a row is narrow). It opens the team's own NJ.com page, its most recent
// season's page, or, when NJ.com has none, the school's; the hidden words say which, and also title the viewer it
// opens in.
function schoolCoverageLink(coverage, school, name) {
  const schoolPage = coverage.url === njcomSchoolUrl(school);
  const link = document.createElement('a');
  link.href = coverage.url;
  link.className = 'team-coverage-link';
  link.title = schoolPage ? 'The school’s NJ.com page'
    : coverage.season ? 'The team’s ' + coverage.season + ' NJ.com page' : 'The team’s NJ.com page';
  const see = document.createElement('span');
  see.className = 'team-see';
  see.textContent = 'See on\u00a0'; // A plain space would be dropped at the end of the link's first part.
  const note = schoolPage ? ' (school page)' : coverage.season ? ' (' + coverage.season + ' season)' : '';
  link.append(schoolHiddenText(name + ': '), see, 'NJ.com', ...(note ? [schoolHiddenText(note)] : []));
  return link;
}

// Each season is a table: a bar with the season's name, a header row labelling the columns, then one line per team.
// A column shows only when some team has something in it, and every line keeps its cells (empty or not) so the
// columns line up.
function renderSchoolSports(directory, teams, school, year, sample, linkYear = () => year) {
  const rows = teams.map(team => ({ sport: team.sport, name: [team.sport.gender, team.sport.sport].filter(Boolean).join(' '),
    division: schoolTeamDivision(school, team.sport, year), coverage: schoolTeamCoverage(school, team, year) }));
  const columns = [rows.some(row => row.division) && 'Division', rows.some(row => row.coverage) && 'NJ.com'].filter(Boolean);
  directory.className = ['school-teams', columns.includes('Division') && 'has-division',
    columns.includes('NJ.com') && 'has-coverage'].filter(Boolean).join(' ');
  const groups = [];
  for (const season of seasonOrder) {
    const listed = rows.filter(({ sport }) => sport.season === season);
    if (!listed.length) continue;
    const group = document.createElement('section');
    group.className = 'team-season';
    const heading = document.createElement('h3');
    heading.className = 'team-season-name';
    heading.textContent = season;
    // Wide screens show the teams in two columns, so the header row repeats its labels over the second one. The link
    // column needs no label: its links say NJ.com.
    const head = document.createElement('div');
    head.className = 'team-head';
    head.setAttribute('aria-hidden', 'true');
    for (const repeat of [false, true]) {
      const line = document.createElement('div');
      line.className = repeat ? 'team-line team-line-repeat' : 'team-line';
      line.append(schoolColumnLabel('Team'), ...columns.map(column =>
        column === 'Division' ? schoolColumnLabel('Division') : document.createElement('span')));
      head.append(line);
    }
    const list = document.createElement('ul');
    list.className = 'team-rows';
    // Two columns read down, then across; the first column takes the extra team.
    list.style?.setProperty('--rows', String(Math.ceil(listed.length / 2)));
    for (const { sport, name, division, coverage } of listed) {
      const row = document.createElement('li');
      row.className = 'team-line';
      const link = document.createElement('a');
      link.className = 'team-schedule-link';
      link.textContent = name;
      link.setAttribute('aria-label', name + ' schedule');
      link.href = schoolSportAddress(school.school_id, linkYear(sport), sport.sport_key, sample);
      row.append(link);
      if (columns.includes('Division')) row.append(division ? schoolDivisionAnchor(division) : document.createElement('span'));
      if (columns.includes('NJ.com')) row.append(coverage ? schoolCoverageLink(coverage, school, name) : document.createElement('span'));
      list.append(row);
    }
    group.append(heading, head, list);
    groups.push(group);
  }
  directory.replaceChildren(...groups);
  if (!groups.length) directory.textContent = 'No sports listed for this school year.';
}

function schoolSportInView(teams, view) {
  if (!view?.sport || (view.level && view.level !== 'Varsity')) return null;
  const namedGender = view.sport.match(/^(Boys|Girls|Coed) /i)?.[1];
  if (namedGender && view.gender && namedGender.toLowerCase() !== view.gender.toLowerCase()) return null;
  const gender = view.gender || namedGender;
  const matches = teams.filter(({ sport }) => sportKey(sport.sport) === sportKey(view.sport) &&
    (!gender || sport.gender.toLowerCase() === gender.toLowerCase()));
  return matches.length === 1 ? matches[0] : null;
}

// events: a promise of the school's posted games (js/school.js). Team links and the year menu follow them, so a
// newly posted season shows without any other change.
async function startSchoolCoverage(schoolId, { sample, events: eventsReady = Promise.resolve([]) }) {
  const currentYear = njcomAcademicYear(new Date());
  const today = new Date().toLocaleDateString('en-CA');
  const query = new URLSearchParams(location.search);
  const requestedYear = Number(query.get('year'));
  let year = Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2200 ? requestedYear : currentYear;
  let events = [];
  const section = document.getElementById('school-sports');
  const select = document.getElementById('school-sports-year');
  const selected = document.getElementById('njcom-team');
  let view, mappings, lastYear, teams;

  function draw() {
    if (!mappings?.school) return;
    const viewedYear = view?.date ? njcomAcademicYear(view.date) : year;
    if (viewedYear !== lastYear) {
      teams = schoolSportsForYear(mappings, viewedYear, currentYear);
      const years = [...new Set([currentYear, viewedYear, ...mappings.offerings.filter(row => row.offered)
        .map(row => row.academic_year_start).filter(Number.isInteger),
        ...events.map(game => game.start && njcomAcademicYear(game.start.slice(0, 10))).filter(Number.isInteger)])].sort((a, b) => b - a);
      select.replaceChildren(...years.map(start => new Option(start + '–' + String(start + 1).slice(-2), String(start))));
      select.value = String(viewedYear);
      renderSchoolSports(document.getElementById('school-sports-list'), teams, mappings.school, viewedYear, sample,
        sport => viewedYear === currentYear ? schoolTeamYear(events, sport, viewedYear, today) : viewedYear);
      lastYear = viewedYear;
    }
    const team = schoolSportInView(teams, view);
    const coverage = team && schoolTeamCoverage(mappings.school, team, viewedYear);
    selected.replaceChildren();
    selected.hidden = !coverage;
    if (coverage) {
      const label = document.createElement('span');
      label.className = 'team-info-label';
      label.textContent = 'Coverage';
      const link = schoolCoverageAnchor(coverage, [team.sport.gender, team.sport.sport].filter(Boolean).join(' '));
      link.id = 'njcom-selected-link';
      link.className = 'button secondary';
      selected.append(label, link);
    }
  }
  window.addEventListener('shore:calendar-view', ({ detail }) => { view = detail; draw(); });
  // The conference office's published division changes arrive after the page loads; redraw the team rows with them.
  window.addEventListener('shore:divisions-updated', () => { lastYear = undefined; draw(); });
  [mappings, events] = await Promise.all([loadNjcomMappings(schoolId, { sample }),
    Promise.resolve(eventsReady).then(list => Array.isArray(list) ? list : [], () => [])]);
  if (!mappings?.school || mappings.school.school_id !== schoolId) return null;
  const home = njcomSchoolUrl(mappings.school);
  if (home) {
    const link = document.getElementById('njcom-home');
    link.href = home;
    link.hidden = false;
  }
  let requested = schoolSportsForYear(mappings, year, currentYear).find(({ sport }) => sport.sport_key === query.get('team'));
  // A link to a team's season with no posted games (year=2026 for a team whose first posted games are in 2027–28,
  // e.g. one saved before the new schedule went up) opens the team's next posted season instead. A season that has
  // games, even finished ones, opens as asked.
  if (requested && year === currentYear) {
    const next = schoolTeamYear(events, requested.sport, year, today);
    const played = events.some(game => schoolTeamGame(game, requested.sport) && njcomAcademicYear(game.start.slice(0, 10)) === year);
    const moved = next !== year && !played &&
      schoolSportsForYear(mappings, next, currentYear).find(({ sport }) => sport.sport_key === requested.sport.sport_key);
    if (moved) { year = next; requested = moved; }
  }
  view ??= requested?.sport;
  section.hidden = !mappings.offerings.some(row => row.school_id === schoolId && row.offered);
  select.addEventListener('change', () => {
    const nextYear = Number(select.value);
    const team = schoolSportInView(schoolSportsForYear(mappings, nextYear, currentYear), view);
    location.assign(schoolSportAddress(schoolId, nextYear, team?.sport.sport_key, sample));
  });
  draw();
  return { year, sport: requested?.sport.sport, gender: requested?.sport.gender, season: requested?.sport.season };
}
