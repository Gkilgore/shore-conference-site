// Builds subscription links and the one-time PDF from the family's chosen calendar, with no login required.
// With a school chosen, the choice is one of that school's own teams (the teams it has posted), so the calendar asks for
// exactly the sport, team and level the school saved. The conference calendar with no school picks by sport, boys or
// girls, and level.
(() => {
  const form = document.getElementById('subscription-filters');
  const fields = form.elements;
  const status = document.getElementById('subscription-status');
  const retry = document.getElementById('subscription-retry');
  retry.onclick = update;
  const actions = document.getElementById('subscription-actions');
  const link = document.getElementById('subscription-url');
  const copyStatus = document.getElementById('subscription-copy-status');
  const query = new URLSearchParams(location.search);
  let search = (query.get('search') ?? '').trim().slice(0, 100);
  if (search) {
    const clear = document.getElementById('subscription-clear-search');
    clear.textContent = 'Clear search “' + search + '”';
    clear.hidden = false;
    clear.onclick = () => {
      search = '';
      clear.hidden = true;
      fields.scope.focus();
      update();
    };
  }
  const seasonOrder = ['Fall', 'Winter', 'Spring'];
  let requestNumber = 0;
  // The calendar shown now (only the chosen team's games), for the one-time PDF copy.
  let shown = null;
  // Each calendar (school, or conference) is loaded once with every team, then narrowed here.
  const loadedCalendars = new Map();
  const schools = typeof shoreSchools !== 'undefined' ? shoreSchools : {};
  for (const [slug, school] of Object.entries(schools).sort((a, b) => a[1].name.localeCompare(b[1].name))) {
    fields.school.add(new Option(school.name, slug));
  }
  fields.scope.value = query.get('scope') === 'conference' ? 'conference' : 'school';
  if (query.has('school')) fields.school.value = query.get('school');
  // A link from a school or conference calendar may name a sport, boys or girls, and a level; they pick the team.
  let wanted = Object.fromEntries(['sport', 'gender', 'level'].filter(name => query.get(name)).map(name => [name, query.get(name)]));
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('change', event => {
    // A new calendar or school starts from all of its teams.
    if (['scope', 'school'].includes(event.target.name)) {
      wanted = {};
      fields.team.value = fields.sport.value = fields.gender.value = '';
      fields.level.value = 'Varsity';
    }
    update();
  });

  // "Boys Varsity Basketball", without repeating Boys when the school saved the sport as "Boys Basketball".
  const teamName = team => [team.gender, team.level,
    String(team.sport ?? '').replace(new RegExp('^' + (team.gender ?? '') + ' ', 'i'), '')].filter(Boolean).join(' ');
  const teamValue = team => JSON.stringify([team.sport, team.gender, team.level]);

  // The chosen school's teams: those it has posted, and any team with games on this calendar.
  function schoolTeams(loaded, school) {
    const teams = new Map();
    const add = (team, season) => {
      if (!team?.sport || !team.gender || !team.level) return;
      const value = JSON.stringify([sportKey(team.sport), team.gender, team.level]);
      if (!teams.has(value)) teams.set(value, { sport: team.sport, gender: team.gender, level: team.level, season: season ?? team.season ?? '' });
    };
    for (const group of loaded.seasons ?? []) for (const team of group.teams ?? []) add(team, group.season);
    for (const event of loaded.events ?? []) {
      if (school && !(event.schools ?? [event.school]).includes(school)) continue;
      for (const gender of event.genders ?? [event.gender]) add({ ...event, gender });
    }
    return [...teams.values()];
  }

  // The Team list, grouped by season, each team named as the school does.
  function fillTeams(teams) {
    const keep = fields.team.value;
    const groups = [...seasonOrder, ''].map(season => {
      const inSeason = teams.filter(team => (seasonOrder.includes(team.season) ? team.season : '') === season)
        .sort((a, b) => teamName(a).localeCompare(teamName(b)));
      if (!inSeason.length) return null;
      const group = document.createElement('optgroup');
      group.label = season || 'Other teams';
      group.append(...inSeason.map(team => new Option(teamName(team), teamValue(team))));
      return group;
    }).filter(Boolean);
    fields.team.replaceChildren(new Option(teams.length ? 'All teams' : 'No teams posted yet', ''), ...groups);
    const choice = teams.find(team => teamValue(team) === keep) ??
      (Object.keys(wanted).length ? onlyMatch(teams, wanted) : null);
    fields.team.value = choice ? teamValue(choice) : '';
  }
  // The one team a link's sport, boys or girls, and level point to; none when they fit several teams or none.
  function onlyMatch(teams, choice) {
    const fits = teams.filter(team => (!choice.sport || sportKey(team.sport) === sportKey(choice.sport)) &&
      (!choice.gender || team.gender === choice.gender) && (!choice.level || team.level === choice.level));
    return fits.length === 1 ? fits[0] : null;
  }

  // The conference's sports, from its games, each named once without Boys or Girls.
  function fillSports(events) {
    const names = new Map();
    for (const event of events) {
      const key = sportKey(event.sport);
      if (key && !names.has(key)) names.set(key, String(event.sport).trim().replace(/^(Boys|Girls|Coed) /i, ''));
    }
    const keep = fields.sport.value || wanted.sport || '';
    const list = [...names.values()].sort();
    fields.sport.replaceChildren(new Option('All sports', ''), ...list.map(name => new Option(name, name)));
    fields.sport.value = list.find(name => sportKey(name) === sportKey(keep)) ?? '';
    if (!fields.gender.value && wanted.gender) fields.gender.value = wanted.gender;
    // The conference Level starts on Varsity, so a link's level replaces it.
    if (wanted.level && [...fields.level.options].some(option => option.value === wanted.level)) fields.level.value = wanted.level;
  }

  // One-time copy: a PDF of the chosen team's games, with the school's logo and colors when one school's calendar is
  // chosen (the conference's otherwise). Home/Away is read from the chosen school's side.
  const download = document.getElementById('download-calendar');
  const downloadStatus = document.getElementById('download-status');
  download.onclick = async () => {
    if (!shown) return;
    const slug = fields.scope.value === 'school' ? fields.school.value : '';
    const school = Object.hasOwn(schools, slug) ? schools[slug] : null;
    // The PDF opens in a new tab so this page stays open; the tab is opened now, while the click still counts.
    const tab = openSchedulePdfTab();
    download.disabled = true;
    downloadStatus.textContent = 'Making the PDF…';
    try {
      const chosen = Object.hasOwn(schools, fields.school.value) ? fields.school.value : '';
      const result = await downloadSchedulePdf(shown, { tab, filters: { school: chosen, ...shown.choice }, school: chosen,
        schoolName: schools[chosen]?.name ?? '', title: shown.name, logo: school?.logo ?? 'assets/logos/shore-conference.svg',
        ...(school && typeof readableInk === 'function' ? { color: school.color, ink: readableInk(school.color) } : {}) });
      downloadStatus.textContent = result === 'opened' ? 'The PDF opened in a new tab.' : 'PDF downloaded.';
    } catch {
      tab?.close();
      downloadStatus.textContent = 'The PDF could not be made. Check your connection and try again.';
    } finally {
      download.disabled = false;
    }
  };
  document.getElementById('copy-subscription').onclick = async () => {
    try { await navigator.clipboard.writeText(link.value); copyStatus.textContent = 'Link copied.'; }
    catch { link.focus(); link.select(); copyStatus.textContent = 'Select the link above and copy it.'; }
  };

  // The band shows the conference by default. One school's calendar fills it with that school's colors and logo.
  function applyTheme() {
    if (typeof readableInk !== 'function' || !document.querySelector) return;
    const slug = fields.scope.value === 'school' ? fields.school.value : '';
    const school = Object.hasOwn(schools, slug) ? schools[slug] : null;
    const band = document.getElementById('subscribe-band');
    const logo = document.getElementById('subscribe-logo');
    const back = document.getElementById('subscribe-back');
    const title = document.getElementById('subscribe-title');
    const style = document.documentElement.style;
    const colors = school ? { '--school-color': school.color, '--school-accent': school.accent,
      '--school-ink': readableInk(school.color), '--accent-ink': readableInk(school.accent) } : {};
    for (const name of ['--school-color', '--school-accent', '--school-ink', '--accent-ink']) {
      if (school) style.setProperty(name, colors[name]);
      else style.removeProperty(name);
    }
    document.documentElement.classList.toggle('school-page', Boolean(school));
    logo.src = school?.logo ?? 'assets/logos/shore-conference.svg';
    setPageIcon(logo.src);
    buildLogoWall(band, logo.src, 9, 26, school?.logoBackground);
    back.hidden = false;
    if (school) {
      const name = document.createElement('em');
      name.textContent = school.name;
      title.replaceChildren('Subscribe to ', name);
      back.href = 'school.html?school=' + encodeURIComponent(slug);
      back.textContent = 'Back to schedule';
    } else {
      title.textContent = 'Subscribe to a calendar';
      back.href = 'calendar.html';
      back.textContent = 'Back to conference calendar';
    }
    document.getElementById('subscribe-intro').textContent = (school ? 'Add ' + school.name + ' games to your calendar app.'
      : 'Add games to your calendar app.') + ' Changes show up on their own.';
  }

  async function update() {
    retry.hidden = true;
    applyTheme();
    const request = ++requestNumber;
    actions.hidden = true;
    shown = null;
    copyStatus.textContent = '';
    downloadStatus.textContent = '';
    const conference = fields.scope.value === 'conference';
    const school = Object.hasOwn(schools, fields.school.value) ? fields.school.value : '';
    // Keep an optional school filter for conference subscriptions entered from the conference page.
    document.getElementById('subscription-school-label').firstChild.textContent = conference ? 'School (optional)' : 'School';
    fields.school.options[0].textContent = conference ? 'All schools' : 'Choose a school';
    // A school's own teams when a school is chosen; sport, boys or girls, and level for the whole conference.
    const byTeam = Boolean(school);
    document.getElementById('subscription-team-label').hidden = !byTeam;
    for (const name of ['sport', 'gender', 'level']) document.getElementById('subscription-' + name + '-label').hidden = byTeam || !conference;
    if (!conference && !school) { status.textContent = 'Choose a school.'; return; }
    status.textContent = 'Checking this calendar…';
    try {
      const base = { scope: fields.scope.value, ...(school ? { school } : {}) };
      // The conference calendar is varsity unless a level is asked for, so it is loaded with every level and narrowed
      // here like the other choices.
      const load = conference ? { ...base, level: 'All' } : base;
      const key = JSON.stringify(load);
      if (!loadedCalendars.has(key)) loadedCalendars.set(key, loadPublicCalendar(load).catch(error => { loadedCalendars.delete(key); throw error; }));
      const loaded = await loadedCalendars.get(key);
      if (request !== requestNumber) return;
      let choice = {};
      if (byTeam) {
        fillTeams(schoolTeams(loaded, school));
        if (fields.team.value) {
          const [sport, gender, level] = JSON.parse(fields.team.value);
          choice = { sport, gender, level };
        }
      } else {
        fillSports(loaded.events ?? []);
        for (const name of ['sport', 'gender', 'level']) if (fields[name].value) choice[name] = fields[name].value;
      }
      wanted = {};
      if (search) choice.search = search;
      const options = { ...base, ...choice };
      history.replaceState(null, '', '?' + new URLSearchParams(options));
      // The chosen team's games. The sport matches however the school typed it, as the calendar function does.
      // A conference calendar with no level chosen (a school's, before picking a team) holds varsity, as its feed does.
      const level = choice.level ?? (conference ? 'Varsity' : '');
      const events = (loaded.events ?? []).filter(event => (!choice.sport || sportKey(event.sport) === sportKey(choice.sport)) &&
        (!choice.gender || event.gender === choice.gender || event.genders?.includes(choice.gender)) &&
        (!level || level === 'All' || event.level === level) && !event.moved_to &&
        (!search || ((event.title ?? '') + ' ' + (event.location ?? '')).toLowerCase().includes(search.toLowerCase())));
      const name = [school ? schools[school].name : 'Shore Conference',
        ...(byTeam && fields.team.value ? [teamName(choice)]
          : [choice.gender, choice.level === 'All' ? 'All levels' : choice.level, choice.sport]),
        search && '“' + search + '”'].filter(Boolean).join(' \u00b7 ');
      const url = calendarFeedUrl(options);
      link.value = url;
      document.getElementById('subscribe-apple').href = url.replace(/^https?:/, 'webcal:');
      document.getElementById('subscribe-google').href = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(url);
      shown = { ...loaded, name, events, choice };
      document.getElementById('subscription-name').textContent = name;
      // How many games this calendar holds, split into played and still to come.
      const total = events.length;
      // Game times are Eastern with no zone attached, so compare by day: today's games count as upcoming.
      const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
      const upcoming = events.filter(event => String(event.start).slice(0, 10) >= day).length;
      status.textContent = !total ? 'No games posted yet. Subscribe now and they’ll show up when they are.'
        : total + (total === 1 ? ' game: ' : ' games: ') + upcoming + ' upcoming, ' + (total - upcoming) + ' past.';
      actions.hidden = false;
    } catch (error) {
      if (request !== requestNumber) return;
      status.textContent = error.status === 404 ? error.message : 'The calendar could not load.';
      retry.hidden = error.status === 404;
    }
  }
  if (query.get('school') && !Object.hasOwn(schools, query.get('school'))) {
    actions.hidden = true;
    status.textContent = 'School not found. Choose a school above.';
    return;
  }
  update();
})();
