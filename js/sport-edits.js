// Conference office changes to sport pages, published from the staff Website updates tab (page "sports"). Only sports
// the office has changed are stored, each as its full list of tournaments; a sport nobody changed keeps the history
// built into data/sport-pages.js. Public pages apply the published changes once they load, then redraw.

// The bracket buttons a season shows, in order. A bracket can have a website (links.bracket, such as NJ.com or
// TrackWrestling) and a PDF (links.bracketPdf, or a saved bracket file for the season); each has its own button. The
// public sport page puts the website in its header band as "Live bracket" (NJ.com has the only live scores for now)
// and the PDF in the page; the staff editor shows both under "Visitors will see".
function sportBracketButtons(links = {}, savedPdf = '') {
  const isSite = /^https?:/i.test(links.bracket ?? '');
  const site = isSite ? links.bracket : '';
  const pdf = links.bracketPdf || (!isSite && links.bracket) || savedPdf || '';
  const buttons = [];
  if (site) buttons.push({ kind: 'site', label: links.bracketLabel || 'Live bracket', href: site, external: true });
  if (pdf) buttons.push({ kind: 'pdf', label: site ? 'Bracket (PDF)' : 'Bracket', href: pdf, external: false });
  return buttons;
}

// Text, trimmed to a sensible length; anything else becomes ''.
function sportEditText(value, max = 200) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

// Only web addresses and on-site paths become links (document.html?doc=…, assets/…); anything else is dropped.
function sportEditHref(value) {
  const href = sportEditText(value, 600);
  if (/^https?:\/\/[^\s]+$/i.test(href)) return href;
  if (/^[a-z0-9_./?=&%-]+$/i.test(href) && !href.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
  return '';
}

const sportEditDate = value => /^\d{4}(-\d{2}-\d{2})?$/.test(value ?? '') ? value : '';
const sportEditSeed = value => Number.isInteger(value) && value > 0 && value < 100 ? value : undefined;

// A school as a result names it: a directory slug or printed name, or { school, name, key } for an older name.
function sportEditSchool(value) {
  if (value && typeof value === 'object') {
    const school = { school: sportEditText(value.school, 80), name: sportEditText(value.name, 80), key: sportEditText(value.key, 80) };
    for (const field of Object.keys(school)) if (!school[field]) delete school[field];
    return school.school || school.name ? school : '';
  }
  return sportEditText(value, 80);
}

// One past year: a result, or a note for a year not held. Unknown fields are dropped.
function sportEditRow(row) {
  if (!row || typeof row !== 'object') return null;
  const season = sportEditText(row.season, 20);
  if (!/^\d{4}/.test(season)) return null;
  const clean = { season };
  const champion = sportEditSchool(row.champion);
  if (champion) clean.champion = champion;
  for (const field of ['coChampion', 'runnerUp', 'coRunnerUp']) {
    const school = sportEditSchool(row[field]);
    if (school) clean[field] = school;
  }
  for (const field of ['score', 'highlight', 'detail', 'site']) {
    const text = sportEditText(row[field], 160);
    if (text) clean[field] = text;
  }
  for (const field of ['championSeed', 'runnerUpSeed']) if (sportEditSeed(row[field])) clean[field] = row[field];
  const date = sportEditDate(row.date);
  if (date) clean.date = date;
  // A past year's own links (its bracket, a video of the final, coverage), shown beside that year's final.
  const links = {};
  for (const field of ['bracket', 'bracketPdf', 'watch', 'coverage']) {
    const href = sportEditHref(row.links?.[field]);
    if (href) links[field] = href;
  }
  const label = sportEditText(row.links?.bracketLabel, 60);
  if (label && /^https?:/i.test(links.bracket ?? '')) links.bracketLabel = label;
  if (Object.keys(links).length) clean.links = links;
  if (Array.isArray(row.individuals)) {
    const individuals = row.individuals.filter(Array.isArray).slice(0, 40).map(([event, name, school, time, note]) => {
      const entry = [sportEditText(event, 40), sportEditText(name, 160), sportEditSchool(school)];
      if (sportEditText(time, 20) || sportEditText(note, 40)) entry.push(sportEditText(time, 20) || null);
      if (sportEditText(note, 40)) entry.push(sportEditText(note, 40));
      return entry;
    }).filter(([event, , school]) => event && school);
    if (individuals.length) clean.individuals = individuals;
  }
  if (!clean.champion && !clean.individuals) {
    const note = sportEditText(row.note, 120);
    if (!note) return null;
    clean.note = note;
  }
  return clean;
}

// This season, as the office enters it: dates, site, and the Regulations and Bracket links.
function sportEditCurrent(current) {
  if (!current || typeof current !== 'object') return null;
  const season = sportEditText(current.season, 10);
  if (!/^\d{4}$/.test(season)) return null;
  const clean = { season };
  // Whether its dates follow the Quick Chart (js/tournament-chart-dates.js); false is the office's choice not to.
  if (typeof current.fromChart === 'boolean') clean.fromChart = current.fromChart;
  for (const field of ['start', 'end', 'seedingDate']) {
    const date = sportEditDate(current[field]);
    if (date && date.length === 10) clean[field] = date;
  }
  for (const [field, max] of [['site', 120], ['finalSite', 120], ['formatNote', 400], ['weatherNote', 400]]) {
    const text = sportEditText(current[field], max);
    if (text) clean[field] = text;
  }
  const links = {};
  for (const field of ['regulations', 'bracket', 'bracketPdf', 'seeding', 'watch', 'coverage']) {
    const href = sportEditHref(current.links?.[field]);
    if (href) links[field] = href;
  }
  const label = sportEditText(current.links?.bracketLabel, 60);
  if (label && /^https?:/i.test(links.bracket ?? '')) links.bracketLabel = label;
  if (Object.keys(links).length) clean.links = links;
  if (Array.isArray(current.keyDates)) {
    const keyDates = current.keyDates.slice(0, 8).map(item => ({ label: sportEditText(item?.label, 60), date: sportEditDate(item?.date),
      detail: sportEditText(item?.detail, 160), href: sportEditHref(item?.href), linkText: sportEditText(item?.linkText, 60) }))
      .filter(item => item.label && item.date)
      .map(item => Object.fromEntries(Object.entries(item).filter(([, value]) => value)));
    if (keyDates.length) clean.keyDates = keyDates;
  }
  if (Array.isArray(current.schedule)) {
    const schedule = current.schedule.slice(0, 6).map(day => ({ day: sportEditText(day?.day, 60),
      items: (Array.isArray(day?.items) ? day.items : []).slice(0, 20).filter(Array.isArray)
        .map(([time, what]) => [sportEditText(time, 20), sportEditText(what, 120)]).filter(([time, what]) => time && what) }))
      .filter(day => day.day && day.items.length);
    if (schedule.length) clean.schedule = schedule;
  }
  return clean;
}

// One tournament tab. Its identity and wording come from the office's copy; history rows and this season are cleaned.
function sportEditTournament(tournament) {
  if (!tournament || typeof tournament !== 'object') return null;
  const key = sportEditText(tournament.key, 40).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const name = sportEditText(tournament.name, 80);
  if (!key || !name) return null;
  const clean = { key, name, short: sportEditText(tournament.short, 40) || name };
  if (['final', 'points'].includes(tournament.format)) clean.format = tournament.format;
  if (['mvp', 'team', 'individuals'].includes(tournament.honors)) clean.honors = tournament.honors;
  if (tournament.singleEvent === true) clean.singleEvent = true;
  // Golf's words for its score and course (scoreLabel, scoreUnit, siteLabel) stay with the office's copy too.
  for (const [field, max] of [['about', 400], ['recordsNote', 300], ['scoreLabel', 40], ['scoreUnit', 40], ['siteLabel', 40]]) {
    const text = sportEditText(tournament[field], max);
    if (text) clean[field] = text;
  }
  if (tournament.individualWords && typeof tournament.individualWords === 'object') {
    const words = {};
    for (const field of ['heading', 'headingMany', 'people', 'title', 'titles', 'bySchool', 'repeat', 'classes']) {
      const text = sportEditText(tournament.individualWords[field], 40);
      if (text) words[field] = text;
    }
    if (tournament.individualWords.showCount === false) words.showCount = false;
    if (Object.keys(words).length) clean.individualWords = words;
  }
  const current = sportEditCurrent(tournament.current);
  if (current) clean.current = current;
  const seen = new Set();
  clean.history = (Array.isArray(tournament.history) ? tournament.history : []).map(sportEditRow).filter(Boolean)
    .filter(row => !seen.has(row.season) && seen.add(row.season))
    .sort((a, b) => b.season.localeCompare(a.season));
  if (Array.isArray(tournament.records)) {
    const records = tournament.records.slice(0, 40).map(record => ({ event: sportEditText(record?.event, 60), time: sportEditText(record?.time, 20),
      holder: sportEditText(record?.holder, 160), school: sportEditSchool(record?.school), date: sportEditDate(record?.date) }))
      .filter(record => record.event && record.time)
      .map(record => Object.fromEntries(Object.entries(record).filter(([, value]) => value)));
    if (records.length) clean.records = records;
  }
  return clean;
}

// Only well-formed sports, each with at least one tournament.
function cleanSportEdits(content) {
  const sports = content?.sports;
  if (!sports || typeof sports !== 'object' || Array.isArray(sports)) return {};
  const clean = {};
  for (const [slug, sport] of Object.entries(sports)) {
    if (!/^[a-z0-9-]{1,60}$/.test(slug) || !sport || typeof sport !== 'object') continue;
    const tournaments = (Array.isArray(sport.tournaments) ? sport.tournaments : []).map(sportEditTournament).filter(Boolean)
      .filter((tournament, index, list) => list.findIndex(item => item.key === tournament.key) === index);
    if (!tournaments.length) continue;
    clean[slug] = { name: sportEditText(sport.name, 60), season: sportEditText(sport.season, 20), tournaments };
    for (const field of ['name', 'season']) if (!clean[slug][field]) delete clean[slug][field];
  }
  return clean;
}

// Puts each changed sport in place of the built-in one (in place, so pages holding the object see it). Returns how
// many sports changed. A changed sport keeps its built-in name and season unless the office gave new ones.
function applySportEdits(pages, content) {
  const edits = cleanSportEdits(content);
  for (const [slug, sport] of Object.entries(edits)) {
    pages[slug] = { name: sport.name ?? pages[slug]?.name, season: sport.season ?? pages[slug]?.season, tournaments: sport.tournaments };
    if (!pages[slug].name) delete pages[slug].name;
    if (!pages[slug].season) delete pages[slug].season;
  }
  return Object.keys(edits).length;
}

// The published changes, or null when there are none or they can't load (the built-in history then stays).
async function loadPublishedSportEdits() {
  if (typeof shoreSupabase === 'undefined') return null;
  try {
    const response = await fetch(new URL('/rest/v1/rpc/read_site_page', shoreSupabase.url), {
      method: 'POST',
      headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey,
        'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: 'sports' }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

// For public pages: apply what is published, then tell the page to redraw anything it already drew.
function startPublicSportEdits() {
  if (typeof shoreSportPages === 'undefined') return;
  loadPublishedSportEdits().then(content => {
    if (content && applySportEdits(shoreSportPages, content)) window.dispatchEvent(new CustomEvent('shore:sports-updated'));
  });
}
