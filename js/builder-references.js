// Compares the working division with earlier planned hosts and this season's Varsity masters.
const builderReferences = (() => {
  const names = committeeBuilder.schools;
  const pairKey = (a, b) => [a, b].sort().join('|');

  function purpose(setup, source) {
    if (!source || !Number.isInteger(Number(source.year)) || Number(source.year) < 2000 ||
        source.gender !== setup.gender || source.season !== setup.season ||
        teamSportName(source.sport, source.gender) !== teamSportName(setup.sport, setup.gender)) return '';
    if (source.level === setup.level && Number(source.year) < Number(setup.year)) return 'history';
    if (setup.level !== 'Varsity' && source.level === 'Varsity' && Number(source.year) === Number(setup.year)) return 'varsity';
    return '';
  }

  function validGame(game, setup) {
    if (!game || !Object.hasOwn(names, game.home) || !Object.hasOwn(names, game.away) || game.home === game.away ||
        typeof game.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(game.date)) return false;
    const day = new Date(game.date);
    const year = Number(setup.year) + (setup.season === 'Winter' && day.getUTCMonth() < 6 ? 1 : 0);
    return day.getUTCFullYear() === year && day.toISOString().slice(0, 10) === game.date;
  }

  function sources(schedule, records, backup) {
    const sources = [];
    for (const record of backup ? [...records, backup] : records) {
      const source = record.document;
      const kind = purpose(schedule.setup, source?.setup);
      if (!kind || !Array.isArray(source.games)) continue;
      const imported = record === backup;
      if (!imported && record.state !== 'sent' && !(kind === 'varsity' && record.state === 'draft')) continue;
      const status = imported ? 'File: ' + backup.name : record.state === 'sent' ? 'Sent master' : 'Unsent draft';
      const label = [status, source.setup.division, source.setup.year].filter(Boolean).join(' · ');
      sources.push({ kind, imported, label, year: Number(source.setup.year),
        games: source.games.filter(game => validGame(game, source.setup)) });
    }
    return sources;
  }

  function hostEvidence(roster, sources) {
    const pairs = new Map();
    for (const source of sources.filter(source => source.kind === 'history')) {
      for (const { date, home, away } of source.games) {
        if (!roster.has(home) || !roster.has(away)) continue;
        const key = pairKey(home, away);
        // Sent plans outrank unverified files. Within that source, compare season year then game date.
        const rank = [source.imported ? '0' : '1', source.year, date].join(':');
        let entry = pairs.get(key);
        if (!entry || rank > entry.rank) {
          entry = { rank, date, hosts: new Set(), labels: new Set() };
          pairs.set(key, entry);
        }
        if (rank === entry.rank) { entry.hosts.add(home); entry.labels.add(source.label); }
      }
    }
    return pairs;
  }

  function previousHosts(evidence) {
    const hosts = new Map();
    for (const [key, entry] of evidence) if (entry.hosts.size === 1) hosts.set(key, [...entry.hosts][0]);
    return hosts;
  }

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function rotation(schedule, evidence, panel, summary) {
    const first = new Map();
    for (const game of schedule.games) {
      const key = pairKey(game.home, game.away);
      if (!first.has(key) || game.date < first.get(key).date) first.set(key, game);
    }
    const roster = schedule.setup.roster;
    const list = node('ul');
    let missing = 0, ambiguous = 0, repeated = 0;
    const total = roster.length * (roster.length - 1) / 2;
    for (let a = 0; a < roster.length; a++) for (const b of roster.slice(a + 1)) {
      const key = pairKey(roster[a], b);
      const entry = evidence.get(key);
      const pairing = names[roster[a]] + ' / ' + names[b];
      let message;
      if (!entry) {
        missing++;
        if (!evidence.size) continue;
        message = 'No prior host on record.';
      } else if (entry.hosts.size !== 1) {
        ambiguous++;
        message = 'Conflicting hosts on ' + entry.date + '; no preference.';
      } else {
        const [host] = entry.hosts;
        message = names[host] + ' was the planned host on ' + entry.date + '.';
        const game = first.get(key);
        if (!game) message += ' Prefer ' + names[host === b ? roster[a] : b] + ' at home first.';
        else if (game.home === host) { repeated++; message += ' First meeting repeats that host (' + game.date + ').'; }
        else message += ' First meeting rotates to ' + names[game.home] + ' (' + game.date + ').';
      }
      if (entry) message += ' Source: ' + [...entry.labels].sort().join('; ') + '.';
      list.append(node('li', pairing + ': ' + message));
    }
    summary.textContent = 'Prior hosts · ' + (total ? (total - missing - ambiguous) + ' of ' + total + ' pairings known' : 'Choose schools');
    if (missing) summary.textContent += ' · ' + missing + ' missing';
    if (ambiguous) summary.textContent += ' · ' + ambiguous + ' conflicting';
    if (repeated) summary.textContent += ' · prior host repeated: ' + repeated;
    panel.replaceChildren(node('p', 'The latest planned host is a preference for the first meeting, not a result or proof the game was played. Sent masters take priority over schedule files.', 'committee-game-meta'), list);
  }

  function varsity(schedule, sources, panel, summary) {
    const roster = new Set(schedule.setup.roster), dates = new Set(schedule.setup.dates);
    const schoolDays = new Set(), hostDays = new Set();
    for (const { date, home, away } of schedule.games) {
      hostDays.add(date + '|' + home);
      for (const school of [home, away]) schoolDays.add(date + '|' + school);
    }
    const rows = [];
    let sameHost = 0;
    for (const source of sources.filter(source => source.kind === 'varsity')) {
      for (const { home, away, date } of source.games) {
        if (!roster.has(home) && !roster.has(away)) continue;
        const overlap = [home, away].filter(school => schoolDays.has(date + '|' + school));
        const notes = [source.label];
        if (overlap.length) notes.push('Both levels play: ' + overlap.map(school => names[school]).join(', '));
        else if (dates.has(date)) notes.push('Selected playing date');
        if (hostDays.has(date + '|' + home)) {
          sameHost++;
          notes.push(names[home] + ' hosts both levels; check facility');
        }
        rows.push(date + ' · ' + names[away] + ' at ' + names[home] + ' — ' + notes.join(' · '));
      }
    }
    summary.textContent = 'Varsity coordination · ' + rows.length + (rows.length === 1 ? ' reference game' : ' reference games');
    if (sameHost) summary.textContent += ' · ' + sameHost + (sameHost === 1 ? ' possible facility conflict' : ' possible facility conflicts');
    const list = node('ul');
    for (const row of rows.sort()) list.append(node('li', row));
    const note = rows.length
      ? 'Master dates are plans, not posted games. Check times and venues with the schools; a shared date alone does not establish a conflict.'
      : 'No matching Varsity games found for these schools in this season and year.';
    panel.replaceChildren(node('p', note, 'committee-game-meta'), list);
  }

  function mount(root, onChange) {
    let backup, current, readVersion = 0;
    const body = node('div', '', 'builder-card-body');
    const title = node('h3', 'Schedule references');
    const hostDetail = node('details'), hostSummary = node('summary'), hostPanel = node('div');
    const varsityDetail = node('details'), varsitySummary = node('summary'), varsityPanel = node('div');
    hostDetail.append(hostSummary, hostPanel);
    varsityDetail.append(varsitySummary, varsityPanel);
    const controls = node('div', '', 'actions'), file = node('input');
    file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
    const choose = node('button', 'Load last season’s file', 'button secondary');
    const remove = node('button', 'Remove that file', 'button secondary');
    choose.type = remove.type = 'button';
    choose.onclick = () => file.click();
    const message = node('p', '', 'committee-game-meta');
    message.setAttribute('role', 'status');
    const fileNote = node('p', '', 'committee-game-meta');
    controls.append(choose, remove, file);
    body.append(title, hostDetail, varsityDetail, controls, fileNote, message);
    root.replaceChildren(body);

    function clear() {
      readVersion++; backup = null; current = null; file.value = '';
      remove.hidden = true; hostPanel.replaceChildren(); varsityPanel.replaceChildren();
      hostSummary.textContent = ''; varsitySummary.textContent = '';
      message.textContent = ''; fileNote.textContent = '';
    }

    remove.onclick = () => {
      readVersion++; backup = null; message.textContent = 'File removed.'; onChange();
      choose.focus();
    };
    file.onchange = async () => {
      const selected = file.files[0], version = ++readVersion;
      file.value = '';
      if (!selected) return;
      try {
        if (selected.size > 2 * 1024 * 1024) throw new Error('Choose a Schedule Builder file smaller than 2 MB.');
        const contents = await selected.text();
        if (version !== readVersion) return;
        const reference = committeeBuilder.restore(JSON.parse(contents));
        if (!current || !purpose(current.setup, reference.setup)) throw new Error('Choose an earlier schedule file for this team level, or a same-year Varsity file for JV or Freshman, matching this sport, gender and season.');
        backup = { name: selected.name, document: reference };
        message.textContent = 'Reference loaded. Your working schedule has not changed.' +
          ' To work on this schedule instead, use Open schedule file at the top of the page.';
        onChange();
      } catch (error) {
        // A reference only informs who hosted before; a file meant to be worked on opens from the top of the page.
        if (version === readVersion) message.textContent = (error instanceof SyntaxError ? 'Choose a schedule file downloaded from Schedule Builder.' : error.message) +
          ' To work on a schedule from a file, use Open schedule file at the top of the page.';
      }
    };
    function render(schedule, records = []) {
      current = schedule;
      const available = sources(schedule, records, backup);
      rotation(schedule, hostEvidence(new Set(schedule.setup.roster), available), hostPanel, hostSummary);
      varsityDetail.hidden = schedule.setup.level === 'Varsity';
      if (!varsityDetail.hidden) varsity(schedule, available, varsityPanel, varsitySummary);
      remove.hidden = !backup;
      fileNote.textContent = backup
        ? backup.name + ' · Send status unverified. This reference lasts only for this session.' +
          (purpose(schedule.setup, backup.document.setup) ? '' : ' Not used with this setup.')
        : 'A schedule file loaded here is only for looking up earlier hosts. It does not replace or add games.';
    }
    return { render, clear, history(schedule, records = []) {
      return previousHosts(hostEvidence(new Set(schedule.setup.roster), sources(schedule, records, backup)));
    } };
  }
  return { mount };
})();
