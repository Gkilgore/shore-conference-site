// Builds subscription and download URLs from the family's selected calendar, with no login required.
(() => {
  const form = document.getElementById('subscription-filters');
  const fields = form.elements;
  const status = document.getElementById('subscription-status');
  const actions = document.getElementById('subscription-actions');
  const link = document.getElementById('subscription-url');
  const copyStatus = document.getElementById('subscription-copy-status');
  const query = new URLSearchParams(location.search);
  let requestNumber = 0;
  // The calendar shown now, for the one-time PDF copy.
  let shown = null;
  const schools = typeof shoreSchools !== 'undefined' ? shoreSchools : {};
  for (const [slug, school] of Object.entries(schools).sort((a, b) => a[1].name.localeCompare(b[1].name))) {
    fields.school.add(new Option(school.name, slug));
  }
  const sports = [...new Set(Object.values(sportSeasons).flat().map(sport => sport.replace(/^(Boys|Girls) /, '')))];
  if (query.get('sport') && query.get('sport').length <= 100) sports.push(query.get('sport'));
  for (const sport of [...new Set(sports)].sort()) fields.sport.add(new Option(sport, sport));
  fields.scope.value = query.get('scope') === 'conference' ? 'conference' : 'school';
  for (const name of ['school', 'sport', 'gender', 'level', 'search']) {
    if (query.has(name)) fields[name].value = query.get(name);
  }
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('change', update);
  let searchTimer;
  fields.search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(update, 300); });
  // One-time copy: a PDF of the games shown, with the school's logo and colors when one school's calendar is chosen
  // (the conference's otherwise). Home/Away is read from the chosen school's side.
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
      // The choices on screen now, so the PDF holds exactly the team that is selected.
      const filters = { school: chosen };
      for (const name of ['sport', 'gender', 'level', 'search']) if (fields[name].value.trim()) filters[name] = fields[name].value.trim();
      const result = await downloadSchedulePdf(shown, { tab, filters, school: chosen, schoolName: schools[chosen]?.name ?? '',
        logo: school?.logo ?? 'assets/logos/shore-conference.svg',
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
    back.hidden = !school;
    if (school) {
      const name = document.createElement('em');
      name.textContent = school.name;
      title.replaceChildren('Subscribe to ', name);
      back.href = 'school.html?school=' + encodeURIComponent(slug);
      back.textContent = 'Back to schedule';
    } else title.textContent = 'Subscribe to a calendar';
    document.getElementById('subscribe-intro').textContent = (school ? 'Add ' + school.name + ' games to your calendar app.'
      : 'Add games to your calendar app.') + ' Changes show up on their own.';
  }

  // The Sport list: the sports this calendar has games in, each once, named without Boys or Girls ("Basketball"). With
  // no games yet, every conference sport is offered. A chosen sport stays in the list.
  const allSports = [...fields.sport.options].slice(1).map(option => option.value);
  function fillSports(events) {
    const names = new Map();
    for (const event of events) {
      const key = sportKey(event.sport);
      if (key && !names.has(key)) names.set(key, String(event.sport).trim().replace(/^(Boys|Girls|Coed|Men['\u2019]?s|Women['\u2019]?s) /i, ''));
    }
    const chosen = fields.sport.value;
    const list = names.size ? [...names.values()] : allSports;
    if (chosen && !list.some(name => sportKey(name) === sportKey(chosen))) list.push(chosen);
    fields.sport.replaceChildren(new Option('All sports', ''), ...[...new Set(list)].sort().map(name => new Option(name, name)));
    fields.sport.value = list.find(name => sportKey(name) === sportKey(chosen)) ?? '';
  }

  async function update() {
    applyTheme();
    const request = ++requestNumber;
    actions.hidden = true;
    shown = null;
    copyStatus.textContent = '';
    downloadStatus.textContent = '';
    const conference = fields.scope.value === 'conference';
    // Keep an optional school filter for conference subscriptions entered from the conference page.
    document.getElementById('subscription-school-label').firstChild.textContent = conference ? 'School (optional)' : 'School';
    fields.school.options[0].textContent = conference ? 'All schools' : 'Choose a school';
    if (!conference && !fields.school.value) { status.textContent = 'Choose a school to get started.'; return; }
    const options = { scope: fields.scope.value };
    for (const name of ['school', 'sport', 'gender', 'level', 'search']) {
      if (fields[name].value) options[name] = fields[name].value;
    }
    history.replaceState(null, '', '?' + new URLSearchParams(options));
    status.textContent = 'Checking this calendar…';
    try {
      // Every sport for this school and team is loaded, then narrowed to the chosen sport here, matching however the
      // school typed its name ("Boys Basketball" is Basketball). The Sport list then shows the sports that have games.
      const { sport, ...everySport } = options;
      const loaded = await loadPublicCalendar(everySport);
      if (request !== requestNumber) return;
      fillSports(loaded.events);
      const schedule = sport ? { ...loaded, name: loaded.name + ' \u00b7 ' + sport,
        events: loaded.events.filter(event => sportKey(event.sport) === sportKey(sport)) } : loaded;
      const url = calendarFeedUrl(options);
      link.value = url;
      document.getElementById('subscribe-apple').href = url.replace(/^https?:/, 'webcal:');
      document.getElementById('subscribe-google').href = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(url);
      shown = schedule;
      document.getElementById('subscription-name').textContent = schedule.name;
      // How many games this calendar holds, split into played and still to come.
      const total = schedule.events.length;
      // Game times are Eastern with no zone attached, so compare by day: today's games count as upcoming.
      const today = new Date();
      const day = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
      const upcoming = schedule.events.filter(event => String(event.start).slice(0, 10) >= day).length;
      status.textContent = !total ? 'No games posted yet. Subscribe now and they’ll show up when they are.'
        : total + (total === 1 ? ' game: ' : ' games: ') + upcoming + ' upcoming, ' + (total - upcoming) + ' past.';
      actions.hidden = false;
    } catch (error) {
      if (request === requestNumber) status.textContent = error.status === 404
        ? error.message : 'Subscriptions are temporarily unavailable. Refresh to try again.';
    }
  }
  if (query.get('school') && !Object.hasOwn(schools, query.get('school'))) {
    actions.hidden = true;
    status.textContent = 'School not found. Choose a school from the directory.';
    return;
  }
  update();
})();
