// Site admins check NJ.com mappings from Website updates in the Conference office view.
const njcomTables = { school: 'njcom_school_links', sport: 'njcom_sport_links', offering: 'njcom_school_sports' };

// An update affects only the version the editor opened. A first save uses insert so concurrent adds cannot overwrite.
async function saveNjcomMapping(client, kind, row, previous) {
  const table = client.from(njcomTables[kind]);
  const request = previous ? table.update(row).eq('revision', previous.revision) : table.insert(row);
  const { data, error } = await request.select('revision').maybeSingle();
  if (error?.code === '23505' || (!error && !data)) throw new Error('This mapping changed. Reopen NJ.com coverage to review it.');
  if (error) throw new Error(error.message || 'The mapping could not be saved.');
}

function startStaffNjcom(client, schools) {
  const el = name => document.getElementById('njcom-' + name);
  const tab = document.getElementById('website-tab-njcom');
  const panel = document.getElementById('website-njcom-editor');
  // The other Website updates sections (Tournaments has its own tab now).
  const others = ['about', 'history', 'hall-of-fame', 'documents'];
  const listeners = new AbortController();
  const listen = (element, event, fn) => element.addEventListener(event, fn, { signal: listeners.signal });
  const say = message => { el('status').textContent = message; };
  const schoolId = () => el('school').value;
  const key = () => el('sport').value;
  const kind = () => el('kind').value;
  const year = () => el('year').value === '' ? null : Number(el('year').value);
  const states = { verified: 'Verified', candidate: 'Needs checking', missing: 'Missing' };
  let allowed = false, generation = 0, saving = false, schoolLoaded = false;
  let schoolRows = [], sportRows = [], offerings = [];
  const schoolRow = () => schoolRows.find(row => row.school_id === schoolId());
  const sportRow = () => sportRows.find(row => row.sport_key === key());
  const selectedRow = () => kind() === 'school' ? schoolRow() : kind() === 'sport' ? sportRow()
    : offerings.find(row => row.sport_key === key() && row.academic_year_start === year());
  const shown = token => token === generation && allowed && !panel.hidden;
  const stateLabel = row => states[row?.verification_status] || states.missing;
  const teamLabel = row => [row.gender, row.sport, row.season].join(' · ');

  function fillSchools() {
    const search = el('search').value.trim().toLowerCase();
    const prior = schoolId();
    const matches = schools().filter(s => s.is_conference_member && s.name.toLowerCase().includes(search));
    el('school').replaceChildren(...matches.map(s =>
      new Option(s.name + ' · ' + stateLabel(schoolRows.find(row => row.school_id === s.slug)), s.slug)));
    if (matches.some(s => s.slug === prior)) el('school').value = prior;
  }
  function fillSports(selected = key()) {
    const options = sportRows.map(row => new Option(teamLabel(row) + ' · ' + stateLabel(row), row.sport_key));
    if (kind() === 'sport') options.push(new Option('Add a sport mapping…', ''));
    el('sport').replaceChildren(...options);
    if (options.some(option => option.value === selected)) el('sport').value = selected;
  }
  function draw() {
    const mode = kind();
    el('sport-picker').hidden = mode === 'school';
    el('year-picker').hidden = el('offered-field').hidden = mode !== 'offering';
    el('slug-field').hidden = mode === 'offering';
    el('override-field').hidden = mode === 'sport';
    el('new-sport').hidden = mode !== 'sport' || Boolean(key());
    const unavailable = mode === 'offering' && (!schoolRow() || !sportRow());
    el('form').hidden = unavailable || !schoolLoaded || (mode !== 'sport' && !schoolId());
    const row = selectedRow();
    const help = mode === 'sport' ? 'This mapping is shared by every school.' : mode === 'offering'
      ? 'Choose a year to check its team page. Leave the year empty to set the usual offering.'
      : schoolId() ? new Set(offerings.filter(row => row.offered).map(row => row.sport_key)).size + ' sports listed for this school.' : '';
    el('summary').textContent = unavailable ? 'Save the school homepage and conference sport mapping first.'
      : !schoolId() && mode !== 'sport' ? 'No schools match your search.' : help;
    el('slug').value = row?.njcom_slug || '';
    el('override').value = row?.homepage_override || row?.url_override || '';
    el('state').value = row?.verification_status || 'missing';
    el('enabled').checked = row?.enabled || false;
    el('offered').checked = row?.offered ?? true;
    el('years').replaceChildren();
    if (mode === 'offering') {
      for (const item of offerings.filter(item => item.sport_key === key()).sort((a,b) => b.academic_year_start - a.academic_year_start)) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button secondary';
        button.textContent = (item.academic_year_start == null ? 'All years' : item.academic_year_start + '–' + (item.academic_year_start + 1)) +
          ' · ' + stateLabel(item);
        button.onclick = () => { el('year').value = item.academic_year_start ?? ''; draw(); };
        el('years').append(button);
      }
    }
    preview();
  }

  function readRow() {
    const common = { verification_status: el('state').value, enabled: el('enabled').checked };
    const slug = el('slug').value.trim() || null;
    const override = el('override').value.trim();
    if (kind() !== 'offering' && slug && !njcomValidSlug(slug))
      throw new Error('Use the NJ.com identifier from the address, with lowercase letters, numbers or hyphens.');
    if (kind() === 'school') {
      const url = override ? njcomSafeUrl(override, 'school') : null;
      if (override && !url) throw new Error('Enter an NJ.com school homepage URL.');
      if (common.verification_status === 'verified' && !slug && !url) throw new Error('Enter the verified school identifier or homepage.');
      return { ...common, school_id: schoolId(), njcom_slug: slug, homepage_override: url };
    }
    if (kind() === 'sport') {
      const existing = sportRow();
      const sport = existing?.sport || el('sport-name').value.trim();
      const gender = existing?.gender || el('gender').value;
      const season = existing?.season || el('season').value;
      // This key identifies our team's sport, gender and season. The NJ.com identifier is always entered separately.
      const sportKey = key() || [gender, sport, season].join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
      if (!sport) throw new Error('Enter the sport name.');
      if (!slug && common.verification_status === 'verified') throw new Error('Enter the verified NJ.com sport identifier.');
      return { ...common, sport_key: sportKey, sport, gender, season, njcom_slug: slug };
    }
    const start = year();
    if (el('year').validity.badInput || start !== null && (!Number.isInteger(start) || start < 2000 || start > 2200))
      throw new Error('Enter a starting year between 2000 and 2200.');
    const url = override ? njcomSafeUrl(override, 'sport') : null;
    if (override && (!url || !start || !url.endsWith('/season/' + start + '-' + (start + 1))))
      throw new Error('Use the NJ.com team URL for the selected school year.');
    return { ...common, school_id: schoolId(), sport_key: key(), offered: el('offered').checked, academic_year_start: start, url_override: url };
  }

  function preview() {
    let url = null;
    try {
      const row = readRow();
      // Testing a candidate is how the editor checks its identity. The public still uses the saved verification state.
      const check = record => ({ ...record, enabled: true, verification_status: 'verified' });
      const school = check(kind() === 'school' ? row : schoolRow());
      const sport = check(kind() === 'sport' ? row : sportRow());
      const start = year() || njcomAcademicYear(new Date());
      const offering = check({ ...(kind() === 'offering' ? row : {}), school_id: schoolId(),
        sport_key: sport.sport_key, offered: true, academic_year_start: start });
      url = kind() === 'school' ? njcomSchoolUrl(school) : njcomSportUrl(school, sport, offering, start);
    } catch { /* Incomplete fields have no test link. */ }
    const link = el('preview');
    link.hidden = !url;
    if (url) link.href = url;
    else link.removeAttribute('href');
  }

  async function loadSchool() {
    const token = ++generation;
    schoolLoaded = false;
    offerings = [];
    draw();
    try {
      const result = schoolId() ? await client.from('njcom_school_sports').select('*').eq('school_id', schoolId()) : {data: []};
      if (!shown(token)) return;
      if (result.error) throw result.error;
      offerings = result.data;
      schoolLoaded = true;
      draw();
      el('controls').hidden = false;
      say('');
    } catch { if (shown(token)) say('Could not load the school mappings. Reopen NJ.com coverage to try again.'); }
  }
  async function open() {
    if (!allowed) return;
    const token = ++generation;
    for (const name of others) {
      document.getElementById('website-tab-' + name).removeAttribute('aria-current');
      document.getElementById('website-' + name + '-editor').hidden = true;
    }
    panel.hidden = false;
    tab.setAttribute('aria-current', 'true');
    el('title').focus();
    el('controls').hidden = true;
    say('Loading mappings…');
    try {
      const [s, t] = await Promise.all([client.from('njcom_school_links').select('*'), client.from('njcom_sport_links').select('*').order('sport')]);
      if (!shown(token)) return;
      if (s.error || t.error) throw s.error || t.error;
      schoolRows = s.data;
      sportRows = t.data;
      const names = new Set(shoreConferenceResources.divisionLists.flatMap(list => list.sports));
      for (const row of sportRows) names.add(row.sport);
      el('sport-names').replaceChildren(...[...names].sort().map(name => new Option(name, name)));
      fillSchools();
      fillSports();
      await loadSchool();
    } catch { if (shown(token)) say('NJ.com settings could not load. Check that the coverage tables are available, then reopen this section.'); }
  }
  function close() {
    ++generation;
    tab.removeAttribute('aria-current');
    panel.hidden = true;
  }
  listen(tab, 'click', open);
  for (const name of others) listen(document.getElementById('website-tab-' + name), 'click', close);
  listen(el('search'), 'input', () => {
    const prior = schoolId();
    fillSchools();
    if (prior !== schoolId()) loadSchool();
  });
  listen(el('school'), 'change', loadSchool);
  listen(el('kind'), 'change', () => { fillSports(); draw(); });
  listen(el('sport'), 'change', draw);
  listen(el('year'), 'input', draw);
  listen(el('form'), 'input', preview);
  listen(el('form'), 'submit', async event => {
    event.preventDefault();
    if (!allowed || panel.hidden || el('controls').hidden || el('form').hidden || saving) return;
    const token = generation;
    const mode = kind();
    let row;
    try {
      row = readRow();
      saving = true;
      el('save').disabled = true;
      await saveNjcomMapping(client, mode, row, selectedRow());
      if (!shown(token)) return;
      await open();
      if (!allowed || panel.hidden || el('controls').hidden) return;
      if (mode === 'sport' && kind() === mode) {
        fillSports(row.sport_key);
        draw();
      }
      say('Mapping saved.');
    } catch (error) { if (shown(token)) say(error.message || 'Could not save this mapping.'); }
    finally { saving = false; el('save').disabled = false; }
  });
  return {
    setAccess(value) {
      allowed = value;
      tab.hidden = !value;
      if (!value && !panel.hidden) {
        close();
        document.getElementById('website-tab-about').click();
      }
    },
    stop() { allowed = false; tab.hidden = true; close(); listeners.abort(); },
  };
}
