// Shows a school's sports by year. Its NJ.com links are plain links, like a sport page's Live bracket:
// js/outside-links.js opens them in the shared viewer over the page.
// A sport offered with no year applies to the current school year and the years after it, so a team whose next
// season is posted still shows in that year's list.
function schoolSportsForYear(mappings, year, currentYear) {
  const chosen = new Map();
  for (const row of mappings.offerings) {
    if (row.school_id !== mappings.school.school_id) continue;
    if (row.academic_year_start === year ||
      (row.academic_year_start === null && year >= currentYear && !chosen.has(row.sport_key))) {
      chosen.set(row.sport_key, row);
    }
  }
  return mappings.sports.flatMap(sport => {
    const offering = chosen.get(sport.sport_key);
    return offering?.offered === true ? [{ sport, offering }] : [];
  }).sort((a, b) => a.sport.sport.localeCompare(b.sport.sport) || a.sport.gender.localeCompare(b.sport.gender));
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

function renderSchoolSports(directory, teams, school, year, sample, linkYear = () => year) {
  const groups = [];
  for (const season of seasonOrder) {
    const listed = teams.filter(({ sport }) => sport.season === season);
    if (!listed.length) continue;
    const group = document.createElement('section');
    group.className = 'team-season';
    const heading = document.createElement('h3');
    heading.textContent = season;
    const list = document.createElement('ul');
    list.className = 'team-tiles';
    for (const { sport, offering } of listed) {
      const row = document.createElement('li');
      const link = document.createElement('a');
      const name = [sport.gender, sport.sport].filter(Boolean).join(' ');
      link.className = 'team-tile-name';
      const icon = typeof createSportIcon === 'function' ? createSportIcon(sport.sport) : null;
      if (icon) link.append(icon);
      else {
        const initial = document.createElement('span');
        initial.className = 'sport-icon';
        initial.setAttribute('aria-hidden', 'true');
        initial.textContent = sport.sport.charAt(0);
        link.append(initial);
      }
      link.append(name);
      link.href = schoolSportAddress(school.school_id, linkYear(sport), sport.sport_key, sample);
      row.append(link);
      const coverage = njcomCoverageLink(school, sport, offering, year);
      if (coverage) {
        const news = schoolCoverageAnchor(coverage, name);
        news.className = 'button secondary team-tile-news';
        row.append(news);
      }
      const division = schoolTeamDivision(school, sport, year);
      if (division) {
        const tag = document.createElement('a');
        tag.className = 'team-tile-division';
        tag.href = division.href;
        const label = document.createElement('span');
        label.textContent = 'Division';
        tag.append(label, division.name);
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
        row.append(tag);
      }
      list.append(row);
    }
    group.append(heading, list);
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
    const coverage = team && njcomCoverageLink(mappings.school, team.sport, team.offering, viewedYear);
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
