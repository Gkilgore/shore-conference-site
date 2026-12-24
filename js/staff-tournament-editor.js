// The Tournaments tab (conference office view): conference admins keep each sport's tournament pages up to date.
//   1. Pick a sport, then its tournament (SCT, Coaches Cup, Kim Cole Cup).
//   2. This season: dates (the championship's come from the Quick Chart), site and the Bracket buttons (upload a PDF, or give the bracket a website). Rules are for
//      staff only, so they are uploaded in AD Resources → SCT Rules and Regulations, not here.
//   3. Add a result: the year's champion, runner-up and score, or its individual champions; or mark a year not held.
//   4. Past champions: every year, each with Edit and Delete.
// Changes save as a private draft of the "sports" site page ({ sports: { <slug>: { tournaments } } }); Publish
// changes makes them public; Undo steps back; versions can be restored. A sport nobody changed keeps its built-in
// history from data/sport-pages.js. PDFs upload to conference documents straight away; the bracket buttons that
// point to them go public with the next Publish.

// The school year a tournament season falls in: fall 2026 is 2026-27; winter and spring 2027 are 2026-27.
function tournamentSchoolYear(season, seasonName) {
  const year = Number(season);
  const start = /fall/i.test(seasonName ?? '') ? year : year - 1;
  return start + '-' + String((start + 1) % 100).padStart(2, '0');
}

// What a new result needs before it can be saved, one sentence each. An empty list means it can be saved.
function tournamentResultProblems(result, honors) {
  const problems = [];
  if (!/^\d{4}$/.test(result.season ?? '')) problems.push('Enter the year, like 2027.');
  if (result.note !== undefined) {
    if (!result.note.trim()) problems.push('Say why there was no tournament, like “COVID-19”.');
    return problems;
  }
  const hasIndividuals = honors === 'individuals' && (result.individuals ?? []).length;
  if (!result.champion && !hasIndividuals) problems.push('Choose the champion.');
  if (result.champion && result.champion === result.runnerUp) problems.push('The champion and runner-up must be different.');
  return problems;
}

// chart: the published Quick Chart; ensureChart loads it; openChart shows it in AD Resources.
function startStaffTournamentEditor(client, { chart = () => null, ensureChart = async () => {}, openChart = () => {} } = {}) {
  const slug = 'sports';
  const get = id => document.getElementById(id);
  const editor = get('website-tournaments-editor');
  const body = get('tournaments-editor-body');
  const status = get('tournaments-status');
  const confirmBox = get('tournaments-confirm');
  const publishButton = get('tournaments-publish');
  const undoButton = get('tournaments-undo');
  const discardButton = get('tournaments-discard');
  const versions = get('tournaments-versions');
  const versionList = get('tournaments-version-list');
  if (!editor || typeof shoreSportPages === 'undefined' || typeof cleanSportEdits !== 'function') return { load() {}, open() {}, stop() {}, followChart: async () => '' };

  const missingSetup = 'Tournament changes need a database update before they can be saved. Ask the site admin to apply it.';
  const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const copy = value => JSON.parse(JSON.stringify(value));
  const schools = typeof shoreSchools !== 'undefined' ? shoreSchools : {};
  const builtIn = copy(shoreSportPages);
  // A new sport starts with the conference's main tournament (data/sport-pages.js can name it differently).
  const firstTournament = typeof sportDefaultTournament !== 'undefined' ? sportDefaultTournament
    : { key: 'sct', name: 'Shore Conference Tournament', short: 'SCT' };
  const honorsChoices = [['', 'None'], ['mvp', 'An MVP each year'], ['team', 'An all-tournament team'],
    ['individuals', 'Individual champions or event winners (a row per weight class or event)']];
  let edits = {};            // Changed sports only, by slug.
  let page = null;
  let ready = false;
  let hasDraft = false;
  let selected = null;       // { slug, label, seasonName }
  let tournamentKey = null;
  let editing = null;        // The season of the past result loaded into the form, if any.
  let showAllHistory = false;
  let settingsOpen = null;   // 'new' while adding a tournament, 'edit' while changing the open one's settings.
  let undoStack = [];
  let saveTimer = null;
  let loaded = false;
  let active = true;

  const say = text => { status.textContent = text; };
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const button = (text, onClick, className = 'button secondary') => {
    const element = node('button', text, className);
    element.type = 'button';
    element.onclick = onClick;
    return element;
  };
  const field = (label, control, hint) => {
    const wrap = node('label', '', 'tournament-field');
    wrap.append(node('span', label), control);
    if (hint) wrap.append(node('small', hint, 'staff-hint'));
    return wrap;
  };
  const input = (value = '', attributes = {}) => Object.assign(node('input'), { value, ...attributes });
  const schoolName = value => {
    if (!value) return '';
    if (typeof value === 'object') return value.name ?? schools[value.school]?.name ?? value.key ?? '';
    return schools[value]?.name ?? value;
  };

  // ----- Opening: the conference office's Tournaments tab loads the page the first time it opens -----
  function open() {
    if (!loaded) load();
    Promise.resolve(ensureChart()).then(() => { if (active && !selected) render(); });
  }

  // ----- Loading, and what a sport holds now -----
  async function load() {
    loaded = true;
    say('Loading the tournaments…');
    const { data, error } = await client.rpc('read_site_page_draft', { p_slug: slug });
    if (!active) return;
    ready = !error;
    page = error ? null : data;
    hasDraft = Boolean(page?.draft);
    edits = cleanSportEdits(page?.draft ?? page?.published ?? { sports: {} });
    undoStack = [];
    describe();
    render();
  }

  function describe() {
    if (!ready) return say(missingSetup + ' You can try changes here, but nothing will be saved.');
    const when = value => value ? stamp.format(new Date(value)) : '';
    say(hasDraft ? 'You have changes that are not published yet (draft saved ' + when(page.draft_updated_at) + ').'
      : page?.published_at ? 'Showing the published tournaments (published ' + when(page.published_at) + ').'
      : 'Showing the tournaments as built into the site. Nothing has been changed from here yet.');
  }

  // A sport as it stands: the office's change, or the built-in history, or an empty SCT for a new sport.
  function sportNow(choice) {
    const sport = edits[choice.slug] ?? builtIn[choice.slug];
    if (sport) return copy(sport);
    return { name: choice.label, season: choice.seasonName, tournaments: [{ ...firstTournament, history: [] }] };
  }

  // Every change goes through here: remember the old state for Undo, apply to the open sport, redraw, save.
  function change(apply) {
    undoStack.push(copy(edits));
    if (undoStack.length > 50) undoStack.shift();
    const sport = sportNow(selected);
    apply(sport, sport.tournaments.find(item => item.key === tournamentKey));
    edits[selected.slug] = { name: sport.name ?? selected.label, season: sport.season ?? selected.seasonName, tournaments: sport.tournaments };
    render();
    saveSoon();
  }

  // ----- Drawing -----
  function render() {
    publishButton.disabled = !ready || !hasDraft;
    // Yellow only while something here is not public yet.
    document.getElementById('tournaments-banner').classList.toggle('has-changes', hasDraft || undoStack.length > 0);
    discardButton.disabled = !ready || (!hasDraft && !undoStack.length);
    undoButton.disabled = !undoStack.length;
    if (selected) drawSport();
    else drawPicker();
    renderVersions();
  }

  // Every sport by season, like the public Tournaments page; changed ones are marked.
  function drawPicker() {
    const groups = tournamentTileGroups(shoreConferenceResources.divisionLists, [], {});
    body.replaceChildren(node('p', 'Choose a sport to update its season, add a result, or fix past champions.', 'staff-hint'),
      ...groups.flatMap(group => {
        const buttons = node('div', '', 'division-teams');
        buttons.append(...group.tiles.map(tile => {
          const pick = button(tile.label, () => {
            selected = { slug: tile.slug, label: tile.label, seasonName: group.label.split(' ')[0] };
            showAllHistory = false;
            settingsOpen = null;
            tournamentKey = sportNow(selected).tournaments[0].key;
            editing = null;
            render();
            get('website-tournaments-title').focus();
          });
          if (edits[tile.slug]) pick.append(node('small', 'Changed', 'divisions-changed'));
          const sport = sportNow({ slug: tile.slug, label: tile.label });
          if (sport.tournaments.some(({ key, current }) => {
            const dates = current && !current.sample && tournamentChartDates(chart(), sport.name, key, current.season);
            return dates && ((current.start ?? '') !== dates.start || (current.end ?? '') !== dates.end);
          })) pick.append(node('small', 'Dates differ from Quick Chart', 'divisions-changed'));
          return pick;
        }));
        return [node('h3', group.label, 'eyebrow'), buttons];
      }));
    body.parentElement.classList.remove('is-editing-sport');
  }

  function drawSport() {
    const sport = sportNow(selected);
    const tournament = sport.tournaments.find(item => item.key === tournamentKey) ?? sport.tournaments[0];
    tournamentKey = tournament.key;
    const head = node('div', '', 'tournament-editor-head');
    const back = button('Choose another sport', () => { selected = null; render(); get('website-tournaments-title').focus(); });
    const view = node('a', 'See the public page', 'button secondary');
    view.href = 'sport.html?sport=' + encodeURIComponent(selected.slug);
    view.target = '_blank';
    view.rel = 'noopener';
    view.append(node('span', ' (opens in a new tab)', 'visually-hidden'));
    head.append(node('h3', sport.name ?? selected.label), back, view);

    // The sport's tournaments, by their own names, and adding one under any name.
    const chooser = node('div', '', 'tournament-chooser');
    chooser.append(node('h4', sport.tournaments.length > 1 ? 'Choose a tournament' : 'Tournament'));
    const tabs = node('div', '', 'tournament-editor-tabs');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Tournaments for ' + (sport.name ?? selected.label));
    for (const item of sport.tournaments) {
      const pick = button(item.name, () => { tournamentKey = item.key; editing = null; settingsOpen = null; render(); },
        'button ' + (item.key === tournamentKey ? 'dark' : 'secondary'));
      pick.setAttribute('aria-pressed', String(item.key === tournamentKey));
      tabs.append(pick);
    }
    tabs.append(button('+ Add a tournament', () => { settingsOpen = settingsOpen === 'new' ? null : 'new'; render(); }, 'button secondary tournament-add'));
    chooser.append(tabs);

    // Which tournament every card below changes, said plainly, with its settings one click away.
    const strip = node('div', '', 'tournament-current');
    const which = node('p');
    which.append('You are editing: ', node('strong', tournament.name), ' · ' + (sport.name ?? selected.label));
    strip.append(which, button(settingsOpen === 'edit' ? 'Close settings' : 'Tournament settings',
      () => { settingsOpen = settingsOpen === 'edit' ? null : 'edit'; render(); }));

    const parts = [head, chooser];
    if (settingsOpen === 'new') parts.push(settingsForm(sport, null));
    parts.push(strip);
    if (settingsOpen === 'edit') parts.push(settingsForm(sport, tournament));
    parts.push(seasonCard(sport, tournament), resultCard(sport, tournament), historyCard(tournament));
    body.replaceChildren(...parts);
    body.parentElement.classList.add('is-editing-sport');
  }

  // A tournament's name and how it works: for adding one (tournament null) or changing the open one.
  function settingsForm(sport, tournament) {
    const adding = !tournament;
    const card = node('section', '', 'staff-section tournament-card tournament-settings');
    card.append(node('h4', adding ? 'Add a tournament to ' + (sport.name ?? selected.label) : tournament.name + ' · Settings'));
    const name = input(tournament?.name ?? '', { maxLength: 80, placeholder: 'Coaches Cup' });
    const short = input(tournament && tournament.short !== tournament.name ? tournament.short : '', { maxLength: 40, placeholder: 'Same as the name' });
    const results = node('select');
    results.append(new Option('A final, with a score', 'final'), new Option('Team points, champion and runner-up', 'points'));
    results.value = tournament?.format ?? (/wrestling|swimming|track|cross country|golf|gymnastics/i.test(sport.name ?? '') ? 'points' : 'final');
    const honors = node('select');
    honors.append(...honorsChoices.map(([value, label]) => new Option(label, value)));
    honors.value = tournament?.honors ?? '';
    const about = input(tournament?.about ?? '', { maxLength: 400, placeholder: 'First played in 2024.' });
    const grid = node('div', '', 'filters tournament-fields');
    grid.append(field('Name', name, 'As visitors see it, for example Handchen Cup.'),
      field('Short name, if any', short, 'Used on buttons and banners, for example SCT.'),
      field('Results', results), field('Honors kept each year', honors));
    const aboutField = field('One line about it, if any', about, 'Shown on the public page, for example First played in 2024.');
    aboutField.classList.add('tournament-wide');
    grid.append(aboutField);
    const problem = node('p', '', 'edit-problem');
    const save = button(adding ? 'Add tournament' : 'Save settings', () => {
      const typed = name.value.replace(/\s+/g, ' ').trim();
      if (!typed) { problem.textContent = 'Type the tournament’s name.'; return; }
      if (sport.tournaments.some(item => item !== tournament && item.name.toLowerCase() === typed.toLowerCase())) {
        problem.textContent = sport.name + ' already has a tournament called ' + typed + '.';
        return;
      }
      const settings = { name: typed, short: short.value.replace(/\s+/g, ' ').trim() || typed, format: results.value,
        honors: honors.value || undefined, about: about.value.replace(/\s+/g, ' ').trim() || undefined };
      if (adding) {
        // Its address on the public page (sport.html?tournament=…) comes from the name and never changes after.
        const base = typed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tournament';
        let key = base;
        for (let n = 2; sport.tournaments.some(item => item.key === key); n++) key = base + '-' + n;
        change(next => next.tournaments.push({ key, ...settings, history: [] }));
        tournamentKey = key;
      } else {
        change((next, item) => Object.assign(item, settings));
      }
      settingsOpen = null;
      editing = null;
      render();
    }, 'button primary');
    const actions = node('div', '', 'actions');
    actions.append(save, button('Cancel', () => { settingsOpen = null; render(); }));
    if (!adding) {
      const at = sport.tournaments.findIndex(item => item.key === tournament.key);
      const move = step => change(next => {
        const list = next.tournaments;
        [list[at], list[at + step]] = [list[at + step], list[at]];
      });
      if (at > 0) actions.append(button('Move left', () => move(-1)));
      if (at < sport.tournaments.length - 1) actions.append(button('Move right', () => move(1)));
      if (sport.tournaments.length > 1) actions.append(button('Delete tournament', () => ask(
        'Delete ' + tournament.name + ' and its ' + tournament.history.length + ' past results from ' + (sport.name ?? selected.label) + '? Undo last change brings it back until you publish.',
        'Yes, delete', () => {
          change(next => { next.tournaments = next.tournaments.filter(item => item.key !== tournament.key); });
          tournamentKey = null;
          settingsOpen = null;
          render();
        })));
    }
    card.append(grid, actions, problem);
    return card;
  }

  // ----- This season -----
  function seasonCard(sport, tournament) {
    const current = tournament.current ?? {};
    const latest = Number(tournament.history.find(row => /^\d{4}/.test(row.season))?.season.slice(0, 4));
    const card = node('section', '', 'staff-section tournament-card');
    card.append(node('h4', tournament.name + ' · This season'), node('p',
      'The public page shows these before and during the tournament, then the champions again once it ends.', 'staff-hint'));
    const season = input(current.season ?? (latest ? String(latest + 1) : ''), { inputMode: 'numeric', maxLength: 4, placeholder: '2027' });
    const start = input(current.start ?? '', { type: 'date' });
    const end = input(current.end ?? '', { type: 'date' });
    const site = input(current.site ?? current.finalSite ?? '', { maxLength: 120, placeholder: 'Lakewood High School' });
    const grid = node('div', '', 'filters tournament-fields');
    grid.append(field('Year', season), field('First day', start), field('Last day', end), field('Site', site));
    // The conference championship's dates are entered once, on the Quick Chart. Ticked, they come from there and move
    // with it; unticked, this page has its own.
    const follow = input('', { type: 'checkbox' });
    const followText = node('span');
    const followLabel = node('label', '', 'tournament-check');
    followLabel.append(follow, followText);
    const chartNote = node('p', '', 'staff-hint');
    const chartRow = node('div', '', 'tournament-chart-dates');
    chartRow.append(followLabel, chartNote, button('Open the Quick Chart', () => openChart()));
    let chartDates = null;
    const showDates = () => {
      if (follow.checked && chartDates) { start.value = chartDates.start; end.value = chartDates.end; }
      start.disabled = end.disabled = Boolean(follow.checked && chartDates);
      chartNote.textContent = follow.checked ? 'To change them, change the Quick Chart. This page follows.'
        : start.value === chartDates?.start && end.value === chartDates?.end ? '' : 'The dates here don’t match the Quick Chart.';
    };
    const matchChart = () => {
      chartDates = tournamentChartDates(chart(), sport.name ?? selected.label, tournament.key, season.value.trim());
      chartRow.hidden = !chartDates;
      if (chartDates) {
        followText.textContent = ' Use the Quick Chart’s dates: ' + chartDatesText(chartDates);
        // A year entered before keeps its choice; a new one, or one with no dates yet, starts from the chart.
        follow.checked = current.season !== season.value.trim() || (!current.start && !current.end) || followsChart(current, chartDates);
      }
      showDates();
    };
    follow.onchange = start.onchange = end.onchange = showDates;
    season.onchange = matchChart;
    matchChart();
    const problem = node('p', '', 'edit-problem');
    const save = button('Save this season', () => {
      if (!/^\d{4}$/.test(season.value.trim())) { problem.textContent = 'Enter the year, like 2027.'; return; }
      if (start.value && end.value && end.value < start.value) { problem.textContent = 'The last day is before the first day.'; return; }
      problem.textContent = '';
      change((next, item) => {
        const old = item.current?.season === season.value.trim() ? item.current : {};
        item.current = { ...old, season: season.value.trim(), start: start.value || undefined, end: end.value || undefined,
          fromChart: (chartDates && follow.checked) || undefined, site: site.value.trim() || undefined, finalSite: undefined };
      });
    }, 'button primary');
    const actions = node('div', '', 'actions');
    actions.append(save);
    if (tournament.current) actions.append(button('Clear this season', () => ask(
      'Take ' + tournament.current.season + ' off the public page? Its dates, site and buttons are removed.', 'Yes, clear it',
      () => change((next, item) => { delete item.current; }))));
    card.append(grid, chartRow, actions, problem);
    if (tournament.current) card.append(regulationsBox(tournament), bracketBox(sport, tournament));
    else card.append(node('p', 'Save the season first, then add its bracket.', 'staff-hint'));
    return card;
  }

  // One way to fill a button: what it opens now (with Remove), then the controls to set it. where replaces "Button: …"
  // for a file that has no button on the public pages.
  function slotRow(title, buttonName, href, controls, onRemove, where = 'Button: ' + buttonName) {
    const row = node('div', '', 'tournament-slot');
    const head = node('div', '', 'tournament-slot-head');
    head.append(node('h6', title), node('span', where, 'tournament-slot-button'));
    const now = node('p');
    if (href) {
      const open = node('a', /^https?:/i.test(href) ? href : 'Open the PDF');
      open.href = href;
      open.target = '_blank';
      open.rel = 'noopener';
      now.append('Now: ', open, ' ', button('Remove', onRemove, 'link-button'));
    } else now.append('Nothing yet.');
    row.append(head, now, controls);
    return row;
  }

  // A PDF upload control that saves the new document's link into one button's slot.
  function uploadControl(sport, tournament, slot, buttonName, problem) {
    const file = input('', { type: 'file', accept: '.pdf,application/pdf' });
    const upload = button('Upload PDF', async () => {
      problem.textContent = '';
      const chosen = file.files[0];
      if (!chosen) { problem.textContent = 'Choose a PDF file.'; return; }
      upload.disabled = true;
      say('Uploading ' + chosen.name + '…');
      const href = await uploadPdf(sport, tournament, chosen).catch(error => { problem.textContent = error.message; return null; });
      if (!active) return;
      upload.disabled = false;
      if (!href) { say('The PDF was not uploaded.'); return; }
      change((next, item) => {
        const links = { ...(item.current.links ?? {}), [slot]: href };
        // An older bracket PDF kept in the website slot moves out of the way.
        if (slot === 'bracketPdf' && links.bracket && !/^https?:/i.test(links.bracket)) delete links.bracket;
        item.current.links = links;
      });
      say('Uploaded. The ' + buttonName + ' button goes public when you publish.');
    });
    const controls = node('div', '', 'tournament-upload');
    controls.append(field('PDF file', file), upload);
    return controls;
  }

  // Regulations: nothing uploads here, because files uploaded in this tab are public and rules are for staff only.
  // A PDF added before that changed is still listed, so it can be taken off.
  function regulationsBox(tournament) {
    const links = tournament.current.links ?? {};
    const box = node('div', '', 'tournament-file');
    box.append(node('h5', 'Regulations'),
      node('p', 'Rules are for staff only. Upload them in AD Resources, SCT Rules and Regulations.', 'staff-hint'));
    if (links.regulations) {
      box.append(slotRow('Rules and regulations PDF', '', links.regulations, '',
        () => change((next, item) => { delete item.current.links.regulations; }), 'Public in the Information archive'),
        node('p', 'To take it off the public site, delete it in Website updates, Documents.', 'staff-hint'));
    }
    return box;
  }

  // Bracket: a PDF and a live website, each on its own line with its own button, then the buttons visitors will see.
  function bracketBox(sport, tournament) {
    const links = tournament.current.links ?? {};
    const site = /^https?:/i.test(links.bracket ?? '') ? links.bracket : '';
    const pdf = links.bracketPdf || (!site && links.bracket) || '';
    const box = node('div', '', 'tournament-file');
    const problem = node('p', '', 'edit-problem');
    box.append(node('h5', 'Bracket'), node('p', 'Post a PDF, a live website, or both. Each gets its own button.', 'staff-hint'));

    box.append(slotRow('1. Bracket PDF', site ? 'Bracket (PDF)' : 'Bracket', pdf,
      uploadControl(sport, tournament, 'bracketPdf', 'Bracket', problem),
      () => change((next, item) => {
        delete item.current.links.bracketPdf;
        if (!/^https?:/i.test(item.current.links.bracket ?? '')) delete item.current.links.bracket;
      })));

    const address = input(site, { type: 'url', placeholder: 'https://www.trackwrestling.com/…' });
    const label = input(site ? links.bracketLabel ?? '' : '', { maxLength: 60, placeholder: 'Live bracket on TrackWrestling' });
    const save = button('Save website', () => {
      const href = address.value.trim();
      if (!/^https?:\/\/\S+$/i.test(href)) { problem.textContent = 'Paste the full web address, starting with https://'; return; }
      problem.textContent = '';
      change((next, item) => {
        const old = item.current.links ?? {};
        // A bracket PDF kept in this slot before moves to the PDF line, so it is not lost.
        const keptPdf = old.bracket && !/^https?:/i.test(old.bracket) ? { bracketPdf: old.bracketPdf || old.bracket } : {};
        item.current.links = { ...old, ...keptPdf, bracket: href, bracketLabel: label.value.trim() || 'Live bracket' };
      });
    });
    const siteControls = node('div', '', 'tournament-upload');
    siteControls.append(field('Web address', address), field('Button label', label, 'For example, Live bracket on TrackWrestling'), save);
    box.append(slotRow('2. Live bracket website', site ? links.bracketLabel || 'Live bracket' : 'Live bracket', site, siteControls,
      () => change((next, item) => { delete item.current.links.bracket; delete item.current.links.bracketLabel; })));

    // The bracket buttons in the public page's colors: the website maroon (it is the Live bracket button at the top
    // of the page), the PDF white.
    const preview = node('div', '', 'tournament-preview');
    const buttons = sportBracketButtons(links);
    preview.append(node('span', 'Visitors will see:', 'tournament-preview-label'));
    if (buttons.length) {
      for (const item of buttons) preview.append(node('span', item.label, 'button ' + (item.kind === 'site' ? 'primary' : 'secondary') + ' tournament-preview-button'));
    } else preview.append(node('span', 'No bracket button yet.'));
    box.append(preview, problem);
    return box;
  }

  // Uploads a bracket PDF as a public conference document and returns the link the button uses.
  async function uploadPdf(sport, tournament, file) {
    const season = tournament.current.season;
    const name = sport.name ?? selected.label;
    const label = 'Bracket';
    const fields = {
      title: season + ' ' + name + ' ' + tournament.short + ' ' + label,
      type: 'Bracket',
      sport: name,
      school_year: tournamentSchoolYear(season, sport.season ?? selected.seasonName),
      description: label + ' for the ' + season + ' ' + name + ' ' + tournament.name + '.',
      note: '',
    };
    const problems = documentUploadProblems(fields, file, Object.keys(documentTypeTabs));
    if (!problems.length && await file.slice(0, 4).text() !== '%PDF') problems.push('The file is not a PDF.');
    if (problems.length) throw new Error(problems.join(' '));
    const path = documentFilePath(fields.school_year, file.name, crypto.randomUUID().slice(0, 8));
    const stored = await client.storage.from(documentBucket).upload(path, file, { contentType: 'application/pdf', upsert: false });
    if (stored.error) throw new Error('The PDF could not be uploaded. Check your connection and try again.');
    const saved = await client.from('conference_documents').insert({ ...fields, note: null, file_path: path }).select('id').single();
    if (saved.error || !saved.data?.id) {
      await client.storage.from(documentBucket).remove([path]); // Do not leave a file nothing points to.
      throw new Error('The PDF could not be saved. Check your connection and try again.');
    }
    return 'document.html?doc=' + saved.data.id;
  }

  // ----- Add or edit a result -----
  function schoolPicker(value, allowNone) {
    const wrap = node('div', '', 'tournament-school');
    const select = node('select');
    const other = input('', { maxLength: 80, placeholder: 'Type the name as printed' });
    const plainSlug = typeof value === 'string' && schools[value];
    select.append(new Option(allowNone ? 'None' : 'Choose a school', ''));
    if (value && !plainSlug) select.append(new Option(schoolName(value) + ' (as entered)', '__keep'));
    select.append(...Object.entries(schools).sort(([, a], [, b]) => a.name.localeCompare(b.name)).map(([key, item]) => new Option(item.name, key)),
      new Option('Other: a co-op or former member…', '__other'));
    select.value = plainSlug ? value : value ? '__keep' : '';
    other.hidden = true;
    select.onchange = () => { other.hidden = select.value !== '__other'; if (!other.hidden) other.focus(); };
    wrap.append(select, other);
    wrap.read = () => select.value === '__keep' ? value : select.value === '__other' ? other.value.replace(/\s+/g, ' ').trim() : select.value;
    return wrap;
  }

  function resultCard(sport, tournament) {
    const row = editing ? tournament.history.find(item => item.season === editing) : null;
    const card = node('section', '', 'staff-section tournament-card');
    card.append(node('h4', tournament.name + ' · ' + (row ? 'Edit ' + row.season : 'Add a result')));
    const latest = Number(tournament.history.find(item => /^\d{4}/.test(item.season))?.season.slice(0, 4));
    const season = input(row?.season ?? (latest ? String(latest + 1) : ''), { inputMode: 'numeric', maxLength: 4, placeholder: '2027' });
    const notHeld = input('', { type: 'checkbox' });
    notHeld.checked = Boolean(row?.note);
    // "No tournament (COVID-19)" shows as COVID-19; any other note (like "Not awarded (COVID-19)") shows as written.
    const reason = input(row?.note ? (row.note.match(/^No tournament \((.*)\)$/)?.[1] ?? row.note) : '', { maxLength: 100, placeholder: 'COVID-19' });
    const champion = schoolPicker(row?.champion, false);
    const runnerUp = schoolPicker(row?.runnerUp, true);
    const score = input(row?.score ?? '', { maxLength: 30, placeholder: tournament.format === 'points' ? '212–180' : '58–52 or 4–3 OT' });
    const held = node('div', '', 'filters tournament-fields');
    held.append(field('Champion', champion), field('Runner-up, if known', runnerUp),
      field(tournament.format === 'points' ? 'Points, if known' : 'Score, if known', score));
    const notHeldLabel = node('label', '', 'tournament-check');
    notHeldLabel.append(notHeld, ' No tournament this year');
    const reasonField = field('Why', reason);
    const top = node('div', '', 'filters tournament-fields');
    top.append(field('Year', season), notHeldLabel, reasonField);

    // Individual champions or event winners: one row each, starting from last year's weights or events.
    let individualRows = null;
    if (tournament.honors === 'individuals') {
      const words = { heading: 'Individual champions', classes: 'Weight', ...(tournament.individualWords ?? {}) };
      // The fullest of the last three years with champions gives the weights or events to start from.
      const previous = tournament.history.filter(item => item.individuals?.length).slice(0, 3)
        .sort((a, b) => b.individuals.length - a.individuals.length)[0]?.individuals ?? [];
      const start = row?.individuals ?? previous.map(([event]) => [event, '', '']);
      individualRows = node('div', '', 'tournament-individuals');
      const table = node('div', '', 'tournament-individual-rows');
      const addRow = ([event, name, school, time, note] = ['', '', '']) => {
        const line = node('div', '', 'tournament-individual');
        const eventInput = input(event ?? '', { maxLength: 40, placeholder: words.classes === 'events' ? '100 Freestyle' : '106' });
        const nameInput = input(name ?? '', { maxLength: 160, placeholder: 'Name' });
        const schoolInput = schoolPicker(school, true);
        const timeInput = input(time ?? '', { maxLength: 20, placeholder: 'Time' });
        line.append(field(words.classes === 'events' ? 'Event' : 'Weight', eventInput), field('Name', nameInput),
          field('School', schoolInput), button('Remove', () => line.remove(), 'link-button'));
        if (words.classes === 'events') line.insertBefore(field('Time', timeInput), line.lastChild);
        line.read = () => {
          const entry = [eventInput.value.trim(), nameInput.value.replace(/\s+/g, ' ').trim(), schoolInput.read()];
          if (timeInput.value.trim() || note) entry.push(timeInput.value.trim() || null);
          if (note) entry.push(note);
          return entry;
        };
        table.append(line);
      };
      start.forEach(addRow);
      individualRows.append(node('h5', words.heading), node('p', 'Fill in each row you have. Rows left blank are skipped.', 'staff-hint'),
        table, button('Add a row', () => addRow()));
      individualRows.read = () => [...table.children].map(line => line.read()).filter(([event, name, school]) => event && (name || school));
    }

    const toggle = () => {
      reasonField.hidden = !notHeld.checked;
      held.hidden = notHeld.checked;
      if (individualRows) individualRows.hidden = notHeld.checked;
    };
    notHeld.onchange = toggle;
    toggle();

    const problem = node('p', '', 'edit-problem');
    const save = button(row ? 'Save changes' : 'Add to past champions', () => {
      const result = { season: season.value.trim() };
      const why = reason.value.replace(/\s+/g, ' ').trim();
      if (notHeld.checked) result.note = !why ? '' : /^(no tournament|not (held|awarded))/i.test(why) ? why : 'No tournament (' + why + ')';
      else {
        const picked = champion.read();
        if (picked) result.champion = picked;
        const second = runnerUp.read();
        if (second) result.runnerUp = second;
        if (score.value.trim()) result.score = score.value.trim().replace(/-/g, '–');
        const list = individualRows?.read() ?? [];
        if (list.length) result.individuals = list;
      }
      const problems = tournamentResultProblems(notHeld.checked && !result.note ? { ...result, note: '' } : result, tournament.honors);
      if (problems.length) { problem.textContent = problems.join(' '); return; }
      const clash = tournament.history.find(item => item.season === result.season && item.season !== editing);
      const apply = () => change((next, item) => {
        // Keep what the form does not show (seeds, notes, co-champions, dates) when editing an existing year.
        const kept = row && !notHeld.checked ? Object.fromEntries(Object.entries(row).filter(([key]) =>
          !['season', 'champion', 'runnerUp', 'score', 'individuals', 'note'].includes(key))) : {};
        item.history = item.history.filter(entry => entry.season !== result.season && entry.season !== editing)
          .concat({ ...kept, ...result }).sort((a, b) => b.season.localeCompare(a.season));
        editing = null;
      });
      if (clash) ask(result.season + ' already has a result. Replace it?', 'Yes, replace', apply);
      else apply();
    }, 'button primary');
    const actions = node('div', '', 'actions');
    actions.append(save);
    if (row) actions.append(button('Cancel', () => { editing = null; render(); }));
    card.append(top, held);
    if (individualRows) card.append(individualRows);
    card.append(actions, problem);
    return card;
  }

  // ----- Past champions -----
  function historyCard(tournament) {
    const card = node('section', '', 'staff-section tournament-card');
    card.append(node('h4', tournament.name + ' · Past champions'));
    if (!tournament.history.length) {
      card.append(node('p', 'No results yet. Add the first one above.', 'staff-hint'));
      return card;
    }
    const table = node('table', '', 'access-table tournament-history');
    const head = node('tr');
    for (const label of ['Year', 'Champion', 'Runner-up', 'Score', '']) {
      const cell = node('th', label);
      cell.scope = 'col';
      head.append(cell);
    }
    const thead = node('thead');
    thead.append(head);
    const tbody = node('tbody');
    // The latest ten years first; the rest are one click away, so the page stays short.
    const shownRows = showAllHistory ? tournament.history : tournament.history.slice(0, 10);
    for (const row of shownRows) {
      const line = node('tr');
      const year = node('th', row.season);
      year.scope = 'row';
      const champions = [row.champion, row.coChampion].filter(Boolean).map(schoolName).join(' and ');
      line.append(year, node('td', row.note ?? (champions || (row.individuals?.length ? row.individuals.length + ' individual champions' : ''))),
        node('td', schoolName(row.runnerUp)), node('td', row.score ?? ''));
      const actions = node('td', '', 'tournament-row-actions');
      actions.append(button('Edit', () => { editing = row.season; render(); body.querySelectorAll('.tournament-card')[1].scrollIntoView({ block: 'start' }); }, 'link-button'),
        button('Delete', () => ask('Delete ' + row.season + ' from past champions?', 'Yes, delete', () => change((next, item) => {
          item.history = item.history.filter(entry => entry.season !== row.season);
        })), 'link-button'));
      line.append(actions);
      tbody.append(line);
    }
    table.append(thead, tbody);
    const wrap = node('div', '', 'access-table-wrap');
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', 'Past champions');
    wrap.append(table);
    card.append(wrap);
    if (tournament.history.length > 10) {
      card.append(button(showAllHistory ? 'Show the latest 10' : 'Show all ' + tournament.history.length + ' years', () => {
        showAllHistory = !showAllHistory;
        render();
      }));
    }
    return card;
  }

  // ----- Yes/No questions, draft saving, publish, discard, versions -----
  function ask(question, yesText, onYes) {
    confirmBox.replaceChildren();
    const actions = node('div', '', 'actions');
    actions.append(button(yesText, async () => { confirmBox.hidden = true; await onYes(); }, 'button primary'),
      button('Not yet', () => { confirmBox.hidden = true; }));
    confirmBox.append(node('p', question), actions);
    confirmBox.hidden = false;
    actions.firstChild.focus();
  }

  function saveSoon() {
    if (!ready) return say('Not saved. ' + missingSetup);
    say('Saving your draft…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDraft, 500);
  }

  async function saveDraft() {
    saveTimer = null;
    const content = { sports: cleanSportEdits({ sports: edits }) };
    const { data, error } = await client.rpc('save_site_page_draft', { p_slug: slug, p_content: content });
    if (!active) return;
    if (error) return say('Your draft could not be saved. Check your connection and try again. ' + (error.message ?? ''));
    hasDraft = true;
    page = { ...(page ?? {}), draft: copy(content), draft_updated_at: data };
    say('Draft saved ' + stamp.format(new Date(data ?? Date.now())) + '. Visitors still see the published tournaments.');
    render();
  }

  async function flushDraft() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    await saveDraft();
  }

  publishButton.onclick = () => ask('Publish your tournament changes to the public website now?', 'Yes, publish', async () => {
    await flushDraft();
    const { error } = await client.rpc('publish_site_page', { p_slug: slug });
    if (!active) return;
    if (error) return say('The changes could not be published. ' + (error.message ?? 'Try again.'));
    await load();
    say('Published. Visitors now see these changes on the Tournaments page and each sport page.');
  });
  undoButton.onclick = () => {
    if (!undoStack.length) return;
    edits = undoStack.pop();
    editing = null;
    render();
    saveSoon();
  };
  discardButton.onclick = () => ask('Throw away all unpublished tournament changes and go back to what is published?', 'Yes, discard', async () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    const { error } = await client.rpc('discard_site_page_draft', { p_slug: slug });
    if (!active) return;
    if (error) return say('The changes could not be discarded. ' + (error.message ?? 'Try again.'));
    editing = null;
    await load();
    say('Changes discarded. This is the published version again.');
  });

  function renderVersions() {
    const list = page?.versions ?? [];
    versions.hidden = !ready || !list.length;
    versionList.replaceChildren(...list.map(version => {
      const item = node('li');
      item.append(node('span', 'Published ' + stamp.format(new Date(version.published_at)) +
        (version.published_by ? ' by ' + version.published_by : '')),
      button('Restore as my draft', () => ask('Replace your current draft with this version? It goes public only when you publish.',
        'Yes, restore', async () => {
          const { data, error } = await client.rpc('restore_site_page_version', { p_slug: slug, p_version: version.id });
          if (!active) return;
          if (error) return say('That version could not be restored. ' + (error.message ?? ''));
          undoStack.push(copy(edits));
          edits = cleanSportEdits(data);
          hasDraft = true;
          render();
          say('That version is now your draft. Publish changes to make it public.');
        })));
      return item;
    }));
  }

  // After the Quick Chart is saved: tournaments that follow it get its new dates, public at once like the chart. With
  // changes still waiting in this tab, the dates join them instead, so nothing unfinished goes public. Returns a
  // sentence for the chart's own message, or '' when no tournament changed.
  async function followChart(saved) {
    const problem = 'The Tournaments pages couldn’t be updated. Check their dates in the Tournaments tab.';
    try {
      await flushDraft();
      const read = await client.rpc('read_site_page_draft', { p_slug: slug });
      if (read.error) return problem;
      const waiting = Boolean(read.data?.draft);
      const sports = cleanSportEdits(read.data?.draft ?? read.data?.published ?? { sports: {} });
      const names = applyChartDates(sports, saved);
      if (!names.length) return '';
      const draft = await client.rpc('save_site_page_draft', { p_slug: slug, p_content: { sports: cleanSportEdits({ sports }) } });
      if (draft.error) return problem;
      const published = waiting ? {} : await client.rpc('publish_site_page', { p_slug: slug });
      if (loaded && active) await load();
      if (published.error) return problem;
      return waiting ? 'New dates for ' + names.join(', ') + ' are in the Tournaments tab with your other changes. Publish them there.'
        : 'The public tournament page' + (names.length === 1 ? ' for ' : 's for ') + names.join(', ') + (names.length === 1 ? ' has' : ' have') + ' the new dates too.';
    } catch { return problem; }
  }

  return {
    load,
    open,
    followChart,
    stop() {
      active = false;
      clearTimeout(saveTimer);
    },
  };
}
