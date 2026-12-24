// The check step between a schedule file and Schedule Builder: shows what was read, asks about anything unclear
// (school names, hosts, dates), then hands the finished schedule to the builder. Nothing is saved or sent here.
const builderImportPage = (() => {
  const sources = { grid: 'a grid of schools and dates', list: 'a list of games' };
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const counted = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
  const node = (tag, text = '', className = '') => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const labelled = (text, control) => { const label = node('label', text + ' '); label.append(control); return label; };

  // onUse(schedule, fileName) puts the schedule in the builder; onClose runs when the office cancels.
  function mount(box, { schools, onUse, onClose }) {
    const lists = shoreConferenceResources.divisionLists;
    const names = builderImport.schoolNames(schools, shoreSchoolInitials);
    let file = '', parsed, group, setup, choices, fixes, open = {};

    async function read(chosen) {
      const sheets = await builderFileReader.read(chosen, builderImport.isHeader(names));
      const next = builderImport.parse(sheets, { names, divisions: allDivisions });
      if (!next.entries.length) {
        throw new Error('No games were found in ' + chosen.name + '. It needs a list with Date, Home and Away columns, or a grid with schools down the side and dates across the top.');
      }
      file = chosen.name; parsed = next; choices = new Map(); fixes = new Map(); open = {};
      chooseGroup(parsed.groups[0]);
      box.hidden = false;
      box.querySelector?.('h3')?.focus();
    }

    function chooseGroup(value) {
      group = value; fixes = new Map();
      const found = builderImport.details([file.replace(/\.\w+$/, ''), group, ...parsed.headings],
        { entries: parsed.entries.filter(entry => entry.group === group) }, { sports: teamSports });
      const team = builderTeamDefaults(lists, { sport: found.sport ?? '', gender: found.gender ?? 'Girls', season: found.season ?? 'Fall' });
      setup = { sport: found.sport ?? '', gender: found.gender ?? team.gender, level: found.level, season: found.season ?? team.season,
        year: found.year ?? new Date().getFullYear(), division: '' };
      // Without these the file left it to a guess, so the note above the fields asks for a check.
      setup.unsaid = [['sport', found.sport], ['gender', found.gender], ['schedule year', found.year]].filter(([, value]) => !value).map(([name]) => name);
      if (named(group)) setup.division = group;
      render();
    }
    const allDivisions = [...new Set(lists.flatMap(list => Object.keys(list.divisions ?? {})))];
    const listedDivisions = () => setup.sport ? builderDivisionChoices(lists, setup).names : allDivisions;
    // The file's own division name stays a choice when the saved list for this team doesn't have it.
    const named = division => listedDivisions().includes(division) || (division === group && allDivisions.includes(group));

    function select(id, options, value, change) {
      const control = node('select');
      control.id = id;
      control.append(...options.map(([key, text]) => { const option = node('option', text); option.value = key; return option; }));
      control.value = value;
      control.addEventListener('change', () => { change(control.value); render(id); });
      return control;
    }
    const schoolOptions = prompt => [['', prompt], ...Object.entries(schools)];
    const fix = (id, change) => fixes.set(id, { ...fixes.get(id), ...change });

    function teamFields() {
      const fields = node('div', '', 'filters builder-options');
      const same = values => values.map(value => [value, value]);
      if (parsed.groups.length > 1) {
        fields.append(labelled('From the file', select('builder-import-group',
          parsed.groups.map(value => [value, value || 'No division named']), group, chooseGroup)));
      }
      const field = (label, key, options) => fields.append(labelled(label, select('builder-import-' + key, options, setup[key], value => {
        setup[key] = value;
        if (!named(setup.division)) setup.division = '';
      })));
      field('Sport', 'sport', [['', 'Choose a sport'], ...same(teamSports)]);
      field('Gender', 'gender', same(['Girls', 'Boys', 'Boys and Girls', 'Coed']));
      field('Level', 'level', same(['Varsity', 'JV', 'Freshman']));
      field('Season', 'season', same(['Fall', 'Winter', 'Spring']));
      const year = node('input');
      Object.assign(year, { id: 'builder-import-year', type: 'number', min: 2000, max: 2100, value: setup.year });
      year.addEventListener('change', () => { setup.year = Number(year.value); render(year.id); });
      fields.append(labelled('Schedule year', year));
      field('Division', 'division', [['', 'Choose a division'], ...same(listedDivisions()),
        ...(named(group) && !listedDivisions().includes(group) ? [[group, group + ' (named in the file)']] : [])]);
      return fields;
    }

    // Codes and short names, each with the school it was read as. Full names aren't repeated.
    function nameList(read) {
      const uncertain = read.names.filter(name => name.key && !name.sure).sort((a, b) => Boolean(a.slug) - Boolean(b.slug));
      if (!uncertain.length) return null;
      const missing = uncertain.filter(name => !name.slug && !name.leave).length;
      const part = node('details', '', 'builder-import-part');
      part.open = open.names ?? Boolean(missing);
      part.addEventListener('toggle', () => { open.names = part.open; });
      part.append(node('summary', missing ? `Pick a school for ${counted(missing, 'name')}` : `Check how ${counted(uncertain.length, 'short name')} ${uncertain.length === 1 ? 'was' : 'were'} read`));
      if (missing) part.classList.add('needs-attention');
      const names = node('div', '', 'builder-import-names');
      names.append(...uncertain.map(name => {
        const label = labelled(`${name.printed} (${counted(name.count, 'time')})`,
          select('builder-import-name-' + name.key.replace(/ /g, '-'), [...schoolOptions('Choose a school'), ['leave', 'Leave these games out']], name.leave ? 'leave' : name.slug ?? '', value => {
            if (value) choices.set(name.key, value === 'leave' ? false : value); else choices.delete(name.key);
            open.names = true;
          }));
        label.classList.toggle('is-missing', !name.slug && !name.leave);
        return label;
      }));
      part.append(names);
      return part;
    }

    const place = game => game.lines.map(line => `${line.sheet ? line.sheet + ', ' : ''}row ${line.row}: ${line.text}`).join(' · ');

    function problemRow(game) {
      const item = node('li');
      item.append(node('strong', game.skip ? 'Left out: a school outside this division’s grid' : game.problems.join('. ')), node('p', place(game), 'committee-game-meta'));
      const controls = node('div', '', 'filters');
      if (!game.skip) {
        const date = node('input');
        Object.assign(date, { id: 'builder-import-date-' + game.id, type: 'date', value: game.date });
        date.addEventListener('change', () => { fix(game.id, { date: date.value }); render(date.id); });
        const [first, second] = game.schools;
        const pair = first && second && first !== second;
        // With both schools known, only the host is in question.
        const options = pair ? [['', 'Choose the home school'], [first, schools[first]], [second, schools[second]]] : schoolOptions('Choose a school');
        controls.append(labelled('Date', date), labelled('Home', select('builder-import-home-' + game.id, options, game.home, value => {
          fix(game.id, pair ? { home: value, away: value && (value === first ? second : first) } : { home: value });
        })));
        if (!pair) controls.append(labelled('Away', select('builder-import-away-' + game.id, options, game.away, value => fix(game.id, { away: value }))));
      }
      const skip = node('input');
      Object.assign(skip, { id: 'builder-import-skip-' + game.id, type: 'checkbox', checked: game.skip });
      skip.addEventListener('change', () => { fix(game.id, { skip: skip.checked }); render(skip.id); });
      const label = node('label', '', 'builder-import-skip');
      label.append(skip, 'Leave this game out');
      controls.append(label);
      item.append(controls);
      return item;
    }

    function folded(key, title, items) {
      const part = node('details', '', 'builder-import-part');
      part.open = Boolean(open[key]);
      part.addEventListener('toggle', () => { open[key] = part.open; });
      const list = node('ul', '', 'builder-import-lines');
      list.append(...items.map(text => node('li', text)));
      part.append(node('summary', title), list);
      return part;
    }

    function notes(read, ready) {
      const text = [];
      if (setup.unsaid.length) text.push(`The file doesn’t name the ${setup.unsaid.join(' or ')}. Check the choices below.`);
      if (parsed.undated.length) text.push(`Some games are missing: these column headings have games under them but couldn’t be read as dates: ${parsed.undated.join(', ')}. Fix the headings in the file and open it again.`);
      if (read.weekdayDiffers) text.push(`${counted(read.weekdayDiffers, 'date')} in the file ${read.weekdayDiffers === 1 ? 'falls' : 'fall'} on a different weekday in ${setup.year}. Check the schedule year.`);
      if (parsed.versus) text.push('Lines written “A vs B” were read with the first school at home.');
      if (setup.division) {
        const { slugs, source } = builderDivisionSchools(lists, setup, setup.division);
        const gone = slugs?.filter(slug => !read.roster.includes(slug)) ?? [], extra = slugs ? read.roster.filter(slug => !slugs.includes(slug)) : [];
        if (gone.length) text.push(`On the ${source} ${setup.division} list but not in this file: ${gone.map(slug => schools[slug]).join(', ')}.`);
        if (extra.length) text.push(`In this file but not on the ${source} ${setup.division} list: ${extra.map(slug => schools[slug]).join(', ')}.`);
      }
      const left = read.games.filter(game => game.skip).length;
      if (left) text.push(`${counted(left, 'game')} will be left out.`);
      const oneSided = ready.filter(game => game.note).length;
      if (oneSided) text.push(`${counted(oneSided, 'game')} ${oneSided === 1 ? 'is' : 'are'} in only one school’s line of the grid. They are marked in the list below.`);
      if (parsed.times) text.push('The file also has times or places. Schedule Builder sends only dates, opponents and home or away, so ADs add those.');
      return text;
    }

    function render(focusId) {
      const read = builderImport.games(parsed, { names, group, year: setup.year, season: setup.season, choices, fixes });
      // A name waiting for its school is settled once in the name list, not on every game that uses it.
      const waiting = read.games.filter(game => !game.skip && game.problems.length);
      const byName = game => !game.fixed && game.lines[0].a && game.lines[0].b && game.schools.some(slug => !slug);
      const rows = read.games.filter(game => !game.left && (game.skip || game.fixed || (game.problems.length && !byName(game))));
      const ready = read.games.filter(game => !game.skip && !game.problems.length);
      const title = node('h3', 'Check the schedule from ' + file);
      title.tabIndex = -1;
      const parts = [title, node('p', `${counted(ready.length, 'game')} ready, ${counted(read.roster.length, 'school')}. Read as ${parsed.layouts.map(kind => sources[kind]).join(' and ')}.`)];
      const about = notes(read, ready);
      if (about.length) { const list = node('ul', '', 'builder-import-notes'); list.append(...about.map(text => node('li', text))); parts.push(list); }
      parts.push(teamFields());
      const nameChoices = nameList(read);
      if (nameChoices) parts.push(nameChoices);
      if (rows.length) {
        const list = node('ul', '', 'builder-import-problems');
        list.append(...rows.map(problemRow));
        parts.push(node('h4', 'Games to check'), list);
      }
      parts.push(folded('ready', `${counted(ready.length, 'game')} ready`, [...ready].sort((a, b) => a.date.localeCompare(b.date))
        .map(game => `${day.format(new Date(game.date))}: ${schools[game.away]} at ${schools[game.home]}${game.note ? ' (' + game.note + ')' : ''}`)));
      if (parsed.unread.length) {
        parts.push(folded('unread', `${counted(parsed.unread.length, 'line')} not read as a game`, parsed.unread.map(line => `${line.sheet ? line.sheet + ', ' : ''}row ${line.row}: ${line.text}`)));
      }
      const blocked = !setup.sport ? 'Choose the sport.' : !setup.division ? 'Choose the division.'
        : waiting.length ? `Settle or leave out ${counted(waiting.length, 'game')} first.` : !ready.length ? 'No games are left to use.' : '';
      const use = node('button', 'Use this schedule', 'button primary'), cancel = node('button', 'Cancel', 'button secondary');
      use.type = cancel.type = 'button';
      use.id = 'builder-import-use'; cancel.id = 'builder-import-cancel';
      use.disabled = Boolean(blocked);
      const problem = node('p', blocked, 'committee-game-meta');
      problem.setAttribute('role', 'status');
      use.addEventListener('click', () => {
        const { unsaid, ...team } = setup;
        try { onUse(builderImport.schedule(read, team), file); } catch (error) { problem.textContent = error.message; }
      });
      cancel.addEventListener('click', () => { close(); onClose?.(); });
      const actions = node('div', '', 'actions');
      actions.append(use, cancel);
      parts.push(problem, actions);
      box.replaceChildren(...parts);
      if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
    }

    function close() { box.hidden = true; box.replaceChildren(); parsed = undefined; }
    return { read, close };
  }

  return { mount };
})();
