// This season's pop-up on a sport page (sport.html). While a tournament is coming up or under way, the header band's
// white "2027 tournament" button opens it: the dates, site and buttons, the deadlines for coaches, the day-by-day
// schedule and its weather plan, and the bracket so far. The page under the header band stays the same in every
// stage, like every other sport's (Greg, December 7). Uses sportNode and the other helpers in js/sport-page.js,
// which loads after this file. Every name is set as text, never as HTML.

// The pop-up is offered while a season is entered and its final is not played yet.
function sportSeasonShown(stage, current) {
  return Boolean(current) && (stage === 'before' || stage === 'during');
}

// A date in the pop-up's lists: "January 12", with its year only when that is not the tournament's own year.
function sportSeasonDay(iso, current) {
  if (!iso) return '';
  const year = String(current.start ?? current.season ?? '').slice(0, 4);
  return sportDate(iso, iso.slice(0, 4) !== year);
}

// A section of the pop-up under its small label ("For coaches", "Schedule", "Bracket so far").
function sportSeasonSection(id, label, className = '') {
  const section = sportNode('section', '', ['sport-season-part', className].filter(Boolean).join(' '));
  section.setAttribute('aria-labelledby', id);
  const heading = sportNode('h3', label, 'sport-dialog-label');
  heading.id = id;
  section.append(heading);
  return section;
}

// Deadlines for coaches and athletic directors: the date, then what is due, its details and any form.
function buildSeasonKeyDates(current) {
  const section = sportSeasonSection('sport-season-coaches', 'For coaches');
  const list = sportNode('ul', '', 'sport-timetable');
  for (const item of current.keyDates) {
    const row = sportNode('li');
    const what = sportNode('span', '', 'sport-timetable-what');
    what.append(sportNode('b', item.label ?? ''));
    if (item.detail || item.href) {
      const line = sportNode('span', item.detail ?? '', 'sport-timetable-detail');
      if (item.href) {
        // A form (such as a Google Form) opens inside the site or in a new tab (js/outside-links.js).
        const link = sportNode('a', item.linkText ?? 'Open');
        link.href = item.href;
        line.append(item.detail ? ' ' : '', link);
      }
      what.append(line);
    }
    row.append(sportNode('strong', sportSeasonDay(item.date, current)), what);
    list.append(row);
  }
  section.append(list);
  return section;
}

// The tournament's day-by-day schedule and its weather plan, from the regulations, until it ends.
function buildSchedule(current, stage) {
  if (stage === 'after' || !current?.schedule?.length) return null;
  const section = sportSeasonSection('sport-schedule-title', 'Schedule', 'sport-schedule');
  const days = sportNode('div', '', 'sport-schedule-days');
  for (const day of current.schedule) {
    const box = sportNode('section', '', 'sport-schedule-day');
    box.append(sportNode('h4', day.day));
    const list = sportNode('ol');
    for (const [time, what] of day.items) {
      const item = sportNode('li');
      item.append(sportNode('strong', time), sportNode('span', what));
      list.append(item);
    }
    box.append(list);
    days.append(box);
  }
  section.append(days);
  if (current.weatherNote) section.append(sportNode('p', current.weatherNote, 'doc-meta sport-weather'));
  return section;
}

// A short bracket while games are under way, in the same framed boxes as the full bracket page.
function buildMiniBracket(current) {
  const section = sportNode('section', '', 'sport-season-part sport-bracket-section');
  section.setAttribute('aria-labelledby', 'sport-bracket-title');
  const heading = sportNode('h3', 'Bracket so far', 'sport-dialog-label');
  heading.id = 'sport-bracket-title';
  const head = sportNode('div', '', 'sport-section-head');
  const full = sportNode('a', 'Full bracket');
  full.href = current.links?.bracket ?? 'tournament.html';
  head.append(heading, full);
  section.append(head);
  const bracket = sportNode('div', '', 'tournament-bracket sport-bracket');
  for (const round of current.bracket) {
    const column = sportNode('section', '', 'tournament-round');
    column.append(sportNode('h4', round.round));
    const list = sportNode('ol');
    for (const game of round.games) {
      const match = sportNode('li', '', 'tournament-match');
      const played = game.top[2] !== undefined;
      for (const [slug, seed, score] of [game.top, game.bottom]) {
        const slot = sportNode('p', '', 'tournament-slot');
        const who = sportNode('span');
        who.append(seed ? seed + ' ' + sportSchoolName(slug) : 'To be decided');
        slot.append(who);
        if (played) {
          const other = slug === game.top[0] ? game.bottom[2] : game.top[2];
          slot.append(sportNode('span', String(score), score > other ? 'tournament-score' : ''));
        }
        match.append(slot);
      }
      if (game.when) match.append(sportNode('p', game.when, 'doc-meta'));
      list.append(match);
    }
    column.append(list);
    bracket.append(column);
  }
  section.append(bracket);
  return section;
}

// Everything the pop-up shows for this season: its bar (title, sport and tournament, stage) and its parts in order.
// The bracket website is the header band's Live bracket, so it is not repeated here.
function buildSeasonParts(sport, tournament, stage, current) {
  const parts = [];
  const facts = sportNode('dl', '', 'sport-facts');
  const fact = (term, value) => { if (value) facts.append(sportNode('dt', term), sportNode('dd', value)); };
  fact('Dates', sportDateRange(current.start, current.end));
  fact('Site', current.site);
  if (stage === 'before') fact('Seeds announced', sportDate(current.seedingDate));
  if (current.finalSite) fact('Final', current.finalSite + (current.end ? ', ' + sportDate(current.end, false) : ''));
  if (facts.children.length) parts.push(facts);
  if (current.formatNote) parts.push(sportNode('p', current.formatNote, 'sport-format-note'));
  const links = buildStageLinks(current, stage, tournament.files);
  if (links) parts.push(links);
  if (stage === 'before' && current.keyDates?.length) parts.push(buildSeasonKeyDates(current));
  const schedule = buildSchedule(current, stage);
  if (schedule) parts.push(schedule);
  if (stage === 'during' && tournament.format !== 'points' && current.bracket?.length) parts.push(buildMiniBracket(current));
  return { title: current.season + ' tournament', of: sport.name + ' · ' + tournament.short, status: sportStageNames[stage], stage, parts };
}

// A press that starts and ends outside a pop-up, on the dimmed page, closes it as Close does, as in the site's viewer
// (js/outside-links.js). A press on the pop-up's own padding or lines does not count.
function sportCloseOnOutsideClick(dialog) {
  const beyond = event => {
    const box = dialog.getBoundingClientRect();
    return event.target === dialog
      && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', event => { pressedOutside = beyond(event); });
  dialog.addEventListener('click', event => {
    if (pressedOutside && beyond(event)) dialog.close();
    pressedOutside = false;
  });
}
