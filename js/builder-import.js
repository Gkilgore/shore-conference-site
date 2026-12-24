// Turns a finished division schedule's rows (from js/builder-file-reader.js) into matchups for Schedule Builder.
// Reads a list of games, or a grid of schools and dates. Anything it can't be sure of is left for the office to
// settle in js/builder-import-page.js; it never guesses a host. docs/import-formats.md lists the layouts.
const builderImport = (() => {
  const squash = text => String(text ?? '').replace(/\s+/g, ' ').trim();

  // --- Dates ---
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const monthNames = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const weekdayWords = /\b(sun|mon|tue|wed|thu|fri|sat)(?:s|r|rs|day|sday|nesday|rsday|urday)?\b\.?,?/i;
  const pattern = text => new RegExp('^' + text + '$', 'i');
  const datePatterns = [
    [/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/, m => [m[1], m[2], m[3]]],
    // Without a year only 9/8 counts: 9-8 could be a record.
    [/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/, m => [m[3], m[1], m[2]]],
    [/^(\d{1,2})[.-](\d{1,2})[.-](\d{4}|\d{2})$/, m => [m[3], m[1], m[2]]],
    [pattern(monthNames + '\\.?[ -](\\d{1,2})(?:st|nd|rd|th)?(?:,? *(\\d{4}))?'), m => [m[3], m[1], m[2]]],
    [pattern('(\\d{1,2})[ -]' + monthNames + '\\.?(?:[ -,]+(\\d{4}|\\d{2}))?'), m => [m[3], m[2], m[1]]],
  ];

  // The month, day, weekday and year a cell gives, or null when it isn't a date. The year may be missing.
  function dateParts(text) {
    const value = squash(text);
    if (!value || value.length > 40) return null;
    const weekday = value.match(weekdayWords);
    const plain = squash((weekday ? value.replace(weekday[0], ' ') : value).replace(/[()]/g, ' ')).replace(/^,\s*|\s*,$/g, '');
    for (const [shape, order] of datePatterns) {
      const match = plain.match(shape);
      if (!match) continue;
      const [year, month, day] = order(match);
      const number = /^\d/.test(month) ? Number(month) : months.indexOf(month.slice(0, 3).toLowerCase()) + 1;
      if (number < 1 || number > 12 || Number(day) < 1 || Number(day) > 31) return null;
      return { year: year ? Number(year.length === 2 ? '20' + year : year) : null, month: number, day: Number(day),
        weekday: weekday ? weekdays.indexOf(weekday[1].toLowerCase()) : null };
    }
    return null;
  }

  // A date without a year belongs to the schedule's year; a winter season runs into the next one.
  function dateValue(parts, { year, season }) {
    const full = parts.year ?? (season === 'Winter' && parts.month < 7 ? Number(year) + 1 : Number(year));
    const day = new Date(Date.UTC(full, parts.month - 1, parts.day));
    if (Number.isNaN(+day) || day.getUTCMonth() !== parts.month - 1) return null;
    return { date: day.toISOString().slice(0, 10), weekdayDiffers: parts.weekday !== null && parts.weekday !== day.getUTCDay() };
  }

  // --- School names ---
  const nameWords = { st: 'saint', twp: 'township', reg: 'regional', boro: 'borough', mem: 'memorial', midd: 'middletown', pt: 'point',
    ppb: 'point pleasant beach', tr: 'toms river', fh: 'fair haven' };
  const plainName = text => squash(String(text ?? '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' '))
    .split(' ').map(word => nameWords[word] ?? word).join(' ').replace(/ (?:high school|hs)$/, '');
  // Short names the conference's own division lists print, beyond a name without its last word.
  const shortNames = { cba: 'christian-brothers-academy', 'christian brothers': 'christian-brothers-academy', rbc: 'red-bank-catholic',
    rbr: 'red-bank-regional', rfh: 'rumson-fair-haven-regional', rumson: 'rumson-fair-haven-regional', sjv: 'saint-john-vianney',
    tre: 'toms-river-east', trn: 'toms-river-north', trs: 'toms-river-south', 'point beach': 'point-pleasant-beach',
    'point borough': 'point-pleasant-borough', ocean: 'ocean-township' };

  function schoolNames(schools, initials = {}) {
    const exact = new Map(), listed = Object.entries(schools).map(([slug, name]) => ({ slug, name: plainName(name) }));
    const claim = (name, slug) => exact.set(name, exact.has(name) && exact.get(name) !== slug ? null : slug);
    for (const { slug, name } of listed) {
      const short = name.replace(/ (?:township|regional|school|catholic|borough|memorial)$/, '');
      if (short !== name) claim(short, slug);
    }
    for (const { slug, name } of listed) exact.set(name, slug);
    for (const [name, slug] of Object.entries(shortNames)) if (Object.hasOwn(schools, slug)) exact.set(name, slug);

    // The schools a short code could mean: the site's initials, first letters, or the start of the name.
    function candidates(printed) {
      const name = plainName(printed), code = String(printed).toLowerCase().replace(/[^a-z]/g, '');
      if (code.length < 2) return [];
      return listed.filter(school => initials[school.slug]?.toLowerCase() === code || school.name.startsWith(name) ||
        school.name.split(' ').map(word => word[0]).join('') === code).map(school => school.slug);
    }
    // Letters in order from the first ("MNSQN" for Manasquan): only enough to choose among a division's own schools.
    function loose(printed, roster) {
      const code = String(printed).toLowerCase().replace(/[^a-z]/g, '');
      if (code.length < 2 || code.length > 6) return [];
      const shape = new RegExp('^' + [...code].join('.*'));
      return listed.filter(school => roster.has(school.slug) && shape.test(school.name)).map(school => school.slug);
    }
    const certain = printed => exact.get(plainName(printed)) ?? null;
    return {
      certain,
      known: printed => Boolean(certain(printed)) || candidates(printed).length > 0,
      // { slug, sure }: sure is false when a code was read rather than a name, so the office can check it.
      find(printed, roster) {
        const slug = certain(printed);
        if (slug) return { slug, sure: true };
        const possible = candidates(printed), here = possible.filter(item => roster.has(item));
        const chosen = here.length === 1 ? here : possible.length === 1 ? possible : possible.length ? [] : loose(printed, roster);
        return { slug: chosen.length === 1 ? chosen[0] : null, sure: false };
      },
    };
  }

  // --- Layouts ---
  const columnNames = {
    date: ['date', 'game date', 'start date', 'day date', 'date of game', 'event date'],
    home: ['home', 'home team', 'home school', 'host', 'host school'],
    away: ['away', 'away team', 'away school', 'visitor', 'visitors', 'visiting team', 'visiting school', 'guest'],
    school: ['school', 'team', 'school name', 'team name'],
    opponent: ['opponent', 'opponents', 'opponents title', 'opposing team', 'opposing school'],
    side: ['h a', 'home away', 'home or away', 'ha', 'h or a'],
    matchup: ['matchup', 'match up', 'game', 'match', 'teams', 'event', 'contest'],
    division: ['division', 'div', 'conference division'],
    time: ['time', 'start time', 'game time'],
    sport: ['sport', 'activity', 'sport name'],
    place: ['location', 'facility', 'venue', 'site', 'field', 'place'],
  };
  function listColumns(cells) {
    const columns = {};
    cells.forEach((cell, index) => {
      const name = squash(String(cell ?? '').toLowerCase().replace(/[^a-z]+/g, ' '));
      for (const [key, names] of Object.entries(columnNames)) if (names.includes(name)) columns[key] ??= index;
    });
    const pair = columns.home !== undefined && columns.away !== undefined;
    const schedule = columns.date !== undefined && (columns.opponent !== undefined || columns.matchup !== undefined);
    return pair || schedule ? columns : null;
  }

  const filled = cells => cells.filter(cell => squash(cell));
  // Schools down the side: a row of dates.
  function isDateRow(cells) {
    const values = filled(cells), dated = values.filter(dateParts);
    return dated.length > 1 && values.length - dated.length <= 3 && dated.length >= values.length / 2;
  }

  // Schools across the top and dates down the side: every cell a different school, and the next row starts with a date.
  function isSchoolRow(cells, next, names) {
    const values = filled(cells).map(squash).filter(cell => !/^(?:date|day|week)s?$/i.test(cell));
    return values.length > 2 && Boolean(dateParts(filled(next)[0])) && values.every(names.known) && new Set(values.map(plainName)).size === values.length;
  }

  // Free slots in a grid, and marks that aren't a game.
  const noGame = /^(?:[-–—x.*/]+|open|off|bye|none|no game|n\/?a|tba|tbd)$/i;
  const timeText = /\b\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\b\.?)|\b\d{1,2}:\d{2}\b/gi;
  // "@ Marlboro", "MAR (H)", "at MAR 4:00" → the opponent and which side the row's school is on, if it says.
  function gridCell(text) {
    const plain = squash(text.replace(timeText, ' '));
    if (!plain || noGame.test(plain)) return null;
    const lead = plain.match(/^(@|at\b|vs?\b\.?|\(?[ha]\)(?=\s*\S)|[ha](?=\s*-\s*|\s+))\s*-?\s*(.+)$/i);
    if (lead) return { opponent: lead[2], side: /^\(?(?:@|a)/i.test(lead[1]) ? 'away' : 'home' };
    const tail = plain.match(/^(.+?)\s*(?:\(([ha]|home|away)\)|[-–,/ ]\s*([ha]|home|away))$/i);
    if (tail) return { opponent: tail[1], side: /^a/i.test(tail[2] ?? tail[3]) ? 'away' : 'home' };
    return { opponent: plain, side: null };
  }

  // "Marlboro at Colts Neck", "Marlboro @ Colts Neck", "Colts Neck vs. Marlboro".
  function matchupText(text) {
    const plain = squash(text.replace(timeText, ' '));
    const match = plain.match(/^(.+?)\s*(?:\s(at|vs?\.?)\s|(@))\s*(.+)$/i);
    if (!match) return null;
    const [, first, word, , second] = match;
    return /^v/i.test(word ?? '') ? { a: first, b: second, side: 'a', versus: true } : { a: first, b: second, side: 'b' };
  }

  // Reads every sheet into entries: { group, date, a, b, side, sheet, row, text }. side is the host, 'a' or 'b', or
  // null when the file doesn't say. A grid and a per-school list name each game twice; games() pairs them up.
  function parse(sheets, { names, divisions = [] }) {
    const entries = [], headings = [], unread = [], undated = new Set(), grids = new Map();
    let times = false, versus = false;
    const layouts = new Set();
    const byLength = [...divisions].sort((a, b) => b.length - a.length);
    const divisionIn = text => byLength.find(name => new RegExp(`(?:^|[^a-z])${name}(?![a-z])`, 'i').test(text));

    for (const sheet of sheets) {
      const sheetSchool = names.certain(sheet.name) ? sheet.name : null;
      const sheetDivision = divisionIn(sheet.name);
      let group = sheetDivision ?? (sheetSchool || sheets.length < 2 ? '' : sheet.name);
      let layout = null, date = null, school = sheetSchool;
      if (sheets.length > 1 || sheetDivision) headings.push(sheet.name);

      sheet.rows.forEach((cells, index) => {
        const values = filled(cells), text = values.map(squash).join(' ');
        if (!values.length) return;
        const at = { sheet: sheets.length > 1 ? sheet.name : '', row: index + 1 };
        const add = entry => entries.push({ id: entries.length + 1, group, ...at, ...entry });
        const missed = () => { if (unread.length < 200) unread.push({ ...at, text: text.slice(0, 160) }); };

        const list = listColumns(cells);
        if (list) { layout = { kind: 'list', columns: list }; if (list.date !== undefined) date = null; return; }
        if (isDateRow(cells)) {
          const dates = cells.map(cell => dateParts(cell));
          const label = cells.slice(0, dates.findIndex(Boolean)).map(squash).find(cell => divisionIn(cell));
          if (label) group = divisionIn(label);
          layout = { kind: 'dates', dates, headers: cells.map(squash) };
          return;
        }
        if (isSchoolRow(cells, sheet.rows[index + 1] ?? [], names)) {
          layout = { kind: 'schools', schools: cells.map(cell => names.known(squash(cell)) ? squash(cell) : '') };
          const rows = grids.get(group) ?? grids.set(group, new Set()).get(group);
          for (const name of layout.schools) if (name) rows.add(name);
          return;
        }

        // A title, a division name or a date on a line of its own applies to the rows below it.
        const alone = values.length === 1 || new Set(values.map(squash)).size === 1;
        if (alone && dateParts(values[0]) && layout?.kind !== 'schools') { date = dateParts(values[0]); return; }
        if (alone && !matchupText(text)) {
          const division = divisionIn(text);
          if (division && (text.length <= division.length + 20 || !entries.length)) { group = division; headings.push(text); return; }
          if (names.certain(text) && layout?.kind !== 'dates') { school = squash(values[0]); return; }
          if (!entries.length) { headings.push(text); return; }
        }

        if (layout?.kind === 'dates') {
          const first = layout.dates.findIndex(Boolean);
          const before = cells.slice(0, first).map(squash).filter(Boolean);
          const plays = layout.dates.some((day, column) => day && names.known(gridCell(squash(cells[column]))?.opponent ?? ''));
          const label = before.find(cell => names.known(cell)) ?? (plays ? before[0] : null);
          if (!label) { missed(); return; }
          const rows = grids.get(group) ?? grids.set(group, new Set()).get(group);
          rows.add(label);
          layouts.add('grid');
          // A column of opponents under a heading that isn't a date would otherwise vanish without a word.
          cells.forEach((text, column) => {
            if (column > first && !layout.dates[column] && names.known(gridCell(squash(text))?.opponent ?? '')) undated.add(layout.headers[column] || 'no heading');
          });
          layout.dates.forEach((day, column) => {
            const cell = day && gridCell(squash(cells[column]));
            if (squash(cells[column]).match(timeText)) times = true;
            if (cell) add({ date: day, a: label, b: cell.opponent, side: cell.side && (cell.side === 'home' ? 'a' : 'b'), text: `${label}: ${squash(cells[column])}` });
          });
          return;
        }
        if (layout?.kind === 'schools') {
          const day = dateParts(values[0]);
          if (!day) { missed(); return; }
          layouts.add('grid');
          layout.schools.forEach((name, column) => {
            const cell = name && gridCell(squash(cells[column]));
            if (name && squash(cells[column]).match(timeText)) times = true;
            if (cell) add({ date: day, a: name, b: cell.opponent, side: cell.side && (cell.side === 'home' ? 'a' : 'b'), text: `${name}: ${squash(cells[column])}` });
          });
          return;
        }
        if (layout?.kind === 'list') {
          if (values.length === 1) { missed(); return; }
          const value = key => layout.columns[key] === undefined ? '' : squash(cells[layout.columns[key]]);
          const entry = { text, written: value('date') };
          const matchup = value('matchup') && matchupText(value('matchup'));
          if (layout.columns.home !== undefined && layout.columns.away !== undefined) {
            Object.assign(entry, { a: value('home'), b: value('away').replace(/^(?:@|at\s)\s*/i, ''), side: 'a' });
          } else if (matchup) { Object.assign(entry, matchup); versus ||= Boolean(matchup.versus); }
          else if (layout.columns.opponent !== undefined) {
            const written = value('opponent').match(/^(@|at\s|vs?\.?\s)?\s*(.*)$/i);
            const side = value('side') || written[1] || '';
            Object.assign(entry, { a: names.known(value('school')) ? value('school') : school || value('school'), b: written[2],
              side: /^\s*(?:h|v)/i.test(side) ? 'a' : /^\s*(?:a|@)/i.test(side) ? 'b' : null });
          }
          if (!entry.a && !entry.b) { missed(); return; }
          // A blank date under a dated row is the same day (one date over several games).
          const own = dateParts(entry.written);
          if (own || entry.written) date = own;
          if (value('time') && !/^tb[ad]$/i.test(value('time')) || value('place')) times = true;
          layouts.add('list');
          if (value('sport') && !headings.includes(value('sport'))) headings.push(value('sport'));
          const division = value('division');
          add({ ...entry, date, group: division ? divisionIn(division) ?? division : group });
          return;
        }
        // No header row: a date, then lines such as "Marlboro at Colts Neck".
        const lead = dateParts(values[0]);
        const matchup = matchupText((lead ? values.slice(1) : values).map(squash).join(' '));
        if (lead) date = lead;
        if (matchup && date && names.known(matchup.a) && names.known(matchup.b)) {
          versus ||= Boolean(matchup.versus);
          layouts.add('list');
          add({ ...matchup, date, text });
        } else if (entries.length || date) missed();
        else headings.push(text);
      });
    }
    const groups = [...new Set(entries.map(entry => entry.group))];
    return { entries, groups, headings, unread, undated: [...undated], grids, times, versus, layouts: [...layouts], years: [...new Set(entries.map(entry => entry.date?.year).filter(Boolean))] };
  }

  // What the title, sheet and file names say about the team. Anything they don't say is left out.
  function details(texts, parsed, { sports }) {
    const text = ' ' + texts.join(' ').replace(/[_]+/g, ' ') + ' ', found = {};
    const sport = [...sports].sort((a, b) => b.length - a.length).find(name => new RegExp(`\\b${name}\\b`, 'i').test(text));
    if (sport) found.sport = sport;
    const boys = /\bboys\b/i.test(text), girls = /\bgirls\b/i.test(text);
    if (boys || girls) found.gender = boys && girls ? 'Boys and Girls' : boys ? 'Boys' : 'Girls';
    else if (/\bcoed\b/i.test(text)) found.gender = 'Coed';
    found.level = /\b(?:jv|junior varsity)\b/i.test(text) ? 'JV' : /\bfreshm[ae]n\b/i.test(text) ? 'Freshman' : 'Varsity';
    const days = parsed.entries.map(entry => entry.date).filter(Boolean).sort((a, b) => (a.month + 5) % 12 - (b.month + 5) % 12);
    // The middle game: a winter schedule can open in November and a spring one in March.
    const month = days[Math.floor(days.length / 2)]?.month;
    const season = text.match(/\b(fall|winter|spring)\b/i)?.[1];
    if (season) found.season = season[0].toUpperCase() + season.slice(1).toLowerCase();
    else if (month) found.season = month >= 8 && month <= 11 ? 'Fall' : month === 12 || month <= 2 ? 'Winter' : 'Spring';
    // The year is the fall calendar year for fall and winter, as in the division lists.
    const dated = days.find(day => day.year);
    const span = text.match(/\b(20\d\d)\s*[-–/]\s*(?:20)?(\d\d)\b/), written = text.match(/\b20\d\d\b/);
    if (dated) found.year = found.season === 'Winter' && dated.month < 7 ? dated.year - 1 : dated.year;
    else if (span) found.year = found.season === 'Spring' ? Number(span[1]) + 1 : Number(span[1]);
    else if (written) found.year = Number(written[0]);
    return found;
  }

  // Pairs up the entries of one schedule in the file. `choices` maps a printed name to the school the office
  // picked, or to false to leave its games out;
  // `fixes` maps a game's id to { date, home, away, skip }.
  function games(parsed, { names, group = parsed.groups[0], year, season, choices = new Map(), fixes = new Map() }) {
    const entries = parsed.entries.filter(entry => entry.group === group);
    const rows = parsed.grids.get(group), roster = new Set(), printed = new Map();
    for (const name of rows ?? entries.flatMap(entry => [entry.a, entry.b])) {
      const slug = choices.get(plainName(name)) || names.certain(name);
      if (slug) roster.add(slug);
    }
    const find = name => {
      const key = plainName(name);
      if (!printed.has(key)) {
        const chosen = choices.get(key);
        printed.set(key, { key, printed: name, leave: chosen === false, ...(chosen === false ? { slug: null, sure: false } : chosen ? { slug: chosen, sure: false } : names.find(name, roster)), count: 0 });
      }
      const read = printed.get(key);
      read.count++;
      return read.slug;
    };
    // A grid row's own school joins the roster before the cells are read against it.
    for (const name of rows ?? []) { const slug = names.find(name, roster).slug; if (slug) roster.add(slug); }
    const listed = new Set(roster);
    // Until every line of a grid has its school, a game with an unlisted one may still belong.
    const allListed = Boolean(rows) && [...rows].every(name => choices.has(plainName(name)) || names.find(name, roster).slug);

    const merged = new Map(), result = [];
    let weekdayDiffers = 0;
    for (const entry of entries) {
      const a = entry.a ? find(entry.a) : null, b = entry.b ? find(entry.b) : null;
      const day = entry.date && dateValue(entry.date, { year, season });
      if (day?.weekdayDiffers) weekdayDiffers++;
      const host = entry.side && (entry.side === 'a' ? a : b);
      const key = day && a && b && a !== b ? [day.date, ...[a, b].sort()].join('|') : null;
      const earlier = key && merged.get(key);
      if (earlier) {
        earlier.lines.push(entry);
        if (host) earlier.hosts.add(host);
        continue;
      }
      const game = { id: entry.id, date: day?.date ?? '', a, b, hosts: new Set(host ? [host] : []), lines: [entry] };
      if (key) merged.set(key, game);
      result.push(game);
    }

    const checked = result.map(game => {
      const fix = fixes.get(game.id) ?? {};
      const host = game.hosts.size === 1 ? [...game.hosts][0] : '';
      const date = fix.date ?? game.date;
      const home = fix.home ?? host, away = fix.away ?? (host ? (host === game.a ? game.b : game.a) ?? '' : '');
      const unnamed = !game.a || !game.b;
      const outside = allListed && [game.a, game.b].some(slug => slug && !listed.has(slug));
      const left = [game.lines[0].a, game.lines[0].b].some(name => choices.get(plainName(name)) === false);
      const problems = [];
      if (!date) problems.push(game.lines[0].date || game.lines[0].written ? 'Check the date' : 'No date in the file');
      if (unnamed && !(fix.home && fix.away)) problems.push('School not recognized');
      else if (game.a && game.a === game.b && !(fix.home && fix.away)) problems.push('The same school is listed twice');
      else if (!home || !away) problems.push(game.hosts.size > 1 ? 'The file disagrees about who is home' : 'The file doesn’t say who is home');
      else if (home === away) problems.push('Pick two different schools');
      // Dates from the file or the office must fall in the schedule's year; the builder refuses them otherwise.
      const expected = season === 'Winter' && Number(date.slice(5, 7)) < 7 ? Number(year) + 1 : Number(year);
      if (date && Number(date.slice(0, 4)) !== expected) problems.push(`Not in the ${year} ${season.toLowerCase()} season`);
      // A grid names each game in both schools' rows, so one row alone may be a slip in the file.
      const note = rows && game.lines.length === 1 && !outside && !problems.length ? `Only the ${game.lines[0].a} line lists this game` : '';
      return { id: game.id, date, home, away, note, left, schools: [game.a, game.b], outside, problems,
        skip: left || (fix.skip ?? outside), fixed: fixes.has(game.id), lines: game.lines };
    });
    // Two lines can become the same game once a date or school is fixed.
    const seen = new Set();
    for (const game of checked) {
      if (game.skip || game.problems.length) continue;
      const key = [game.date, ...[game.home, game.away].sort()].join('|');
      if (seen.has(key)) game.problems.push('This game is already in the list');
      seen.add(key);
    }
    const kept = checked.filter(game => !game.skip);
    const schools = new Set([...listed].filter(slug => rows || kept.some(game => game.home === slug || game.away === slug)));
    for (const game of kept) for (const slug of [game.home, game.away]) if (slug) schools.add(slug);
    return { games: checked, names: [...printed.values()], roster: [...schools], weekdayDiffers };
  }

  // The builder's own saved form, which committeeBuilder.restore checks like any other schedule file. Matchups arrive
  // locked. The streak limit is a rule for generating, so a finished schedule starts without one.
  function schedule(read, setup) {
    const kept = read.games.filter(game => !game.skip && !game.problems.length).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    const pairs = new Map();
    for (const game of kept) {
      const key = [game.home, game.away].sort().join('|');
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
    const counts = new Map();
    for (const count of pairs.values()) counts.set(count, (counts.get(count) ?? 0) + 1);
    const meetings = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 1;
    return { nextId: kept.length + 1,
      setup: { ...setup, meetings, maxStreak: 0, roster: read.roster, dates: [...new Set(kept.map(game => game.date))].sort(), blackouts: [] },
      games: kept.map(({ date, home, away }, index) => ({ id: index + 1, date, home, away, locked: true, pinned: false })) };
  }

  // Tells the PDF reader which rows set the columns.
  const isHeader = names => (cells, next) => Boolean(listColumns(cells)) || isDateRow(cells) || isSchoolRow(cells, next, names);

  return { dateParts, dateValue, schoolNames, plainName, parse, details, games, schedule, isHeader };
})();
