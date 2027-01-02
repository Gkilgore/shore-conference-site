// The division pop-up: one sport's whole alignment, every division and the schools in it. The Divisions page opens it
// from its team buttons; a school page's Division line opens it in place, so closing it leaves the visitor where they
// were. Needs js/resource-lists.js, data/conference-resources.js and data/school-directory.js.
function startDivisionDialog() {
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const link = (text, href) => {
    const anchor = node('a', text);
    anchor.href = href;
    return anchor;
  };
  const dialog = node('dialog', '', 'game-details division-details');
  dialog.setAttribute('aria-labelledby', 'division-details-title');
  // A navy header band (the sport, season, level and close button), the division cards, then a slim footer with
  // where the list came from and the saved list. On a phone the header stays put while the divisions scroll.
  dialog.innerHTML = `
    <header class="division-head">
      <div class="division-head-text">
        <p class="eyebrow"></p>
        <h2 id="division-details-title"></h2>
      </div>
      <form method="dialog"><button class="division-close" aria-label="Close" autofocus>&times;</button></form>
    </header>
    <div class="division-body">
      <p class="division-notice" hidden></p>
      <div class="division-groups"></div>
      <div class="division-notes" hidden><h3>To confirm</h3><ul></ul></div>
    </div>
    <footer class="division-foot"><p class="doc-meta"></p><a class="button secondary">Saved list</a></footer>`;
  document.body.append(dialog);
  let opener = null;
  let selection = null;

  // Opens one sport's alignment. With a division name, that division is highlighted and scrolled into view.
  function open(team, season, button = null, divisionName = '') {
    selection = { team, season, button, divisionName };
    const breakdown = divisionBreakdown(team.list, shoreSchools);
    dialog.querySelector('.eyebrow').textContent = season + ' · ' + team.list.level;
    dialog.querySelector('h2').textContent = team.label;
    const notice = dialog.querySelector('.division-notice');
    notice.textContent = breakdown.summary;
    notice.hidden = !breakdown.summary;
    // A small logo beside each school, or its initials when the school has none on file.
    const mark = slug => {
      const school = shoreSchools[slug];
      if (school?.logo) {
        const image = node('img', '', 'division-logo');
        image.src = school.logo;
        image.alt = '';
        image.loading = 'lazy';
        if (school.logoBackground === 'white') image.classList.add('on-white');
        return image;
      }
      const initials = node('span', typeof schoolInitials === 'function' ? schoolInitials(slug, school?.name) : '', 'division-logo is-initials');
      initials.setAttribute('aria-hidden', 'true');
      return initials;
    };
    dialog.querySelector('.division-groups').replaceChildren(...breakdown.divisions.map(division => {
      const group = node('section', '', 'division-card');
      group.setAttribute('aria-label', division.name);
      const head = node('header', '', 'division-card-head');
      head.append(node('h3', division.name));
      if (division.members) head.append(node('span', division.members.length + (division.members.length === 1 ? ' team' : ' teams'), 'division-count'));
      group.append(head);
      if (!division.members) group.append(node('p', 'Schools not listed.', 'division-empty'));
      else {
        const schools = node('ul');
        schools.append(...division.members.map(member => {
          const item = node('li');
          if (!member.schools.length) {
            const printed = node('span', '', 'division-school printed-name');
            printed.append(mark(''), node('span', member.name));
            item.append(printed);
          }
          // A combined team ("RBR/RFH") is one row naming both schools, each linking to its page.
          member.schools.forEach((school, index) => {
            if (index) item.append(node('span', '/', 'division-join'));
            const anchor = link('', 'school.html?school=' + encodeURIComponent(school.slug));
            anchor.className = 'division-school';
            anchor.append(mark(school.slug), node('span', school.name));
            item.append(anchor);
          });
          return item;
        }));
        group.append(schools);
      }
      return group;
    }));
    const notes = dialog.querySelector('.division-notes');
    notes.hidden = !breakdown.notes.length;
    notes.querySelector('ul').replaceChildren(...breakdown.notes.map(note => node('li', note)));
    // A list the conference office changed says so; the official list stays one click away.
    const edited = team.list.editedAt;
    const day = value => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    // A list the office started for a new school year says so, and links to the saved list it was copied from.
    dialog.querySelector('.doc-meta').textContent = team.list.added || edited
      ? 'Conference office' + (edited ? ' · ' + day(edited) : '')
      : breakdown.reviewed ? 'Checked ' + breakdown.reviewed : '';
    const saved = dialog.querySelector('.division-foot a');
    saved.textContent = team.list.added ? [team.list.copiedFrom, 'source list'].filter(Boolean).join(' ') : edited ? 'Original list' : 'Source list';
    dialog.querySelector('.division-foot a').href = team.list.url || '#';
    saved.hidden = !team.list.url;
    opener = button;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('.division-body').scrollTop = 0;
    const section = divisionName && [...dialog.querySelectorAll('.division-groups section')]
      .find(item => item.getAttribute('aria-label') === divisionName);
    if (section) {
      section.classList.add('is-current');
      section.scrollIntoView({ block: 'center' });
    }
  }

  // Opens the sport whose list key matches (divisionListKey), as a school page's Division line names it. Returns
  // false when no list has that key, so the caller can fall back to the Divisions page.
  function openByKey(key, divisionName = '', button = null) {
    if (typeof shoreConferenceResources === 'undefined') return false;
    for (const group of divisionGroups(shoreConferenceResources.divisionLists)) {
      const team = group.teams.find(item => divisionListKey(item.list) === key);
      if (team) {
        open(team, group.label, button, divisionName);
        return true;
      }
    }
    return false;
  }

  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    const target = opener?.isConnected ? opener : opener?.id && document.getElementById(opener.id);
    if (target && !target.hidden) target.focus();
    else if (opener?.id) document.getElementById('sport-search')?.focus();
    opener = selection = null;
  });
  window.addEventListener('shore:divisions-updated', () => {
    if (dialog.open && selection) open(selection.team, selection.season, selection.button, selection.divisionName);
  });
  return { open, openByKey, dialog };
}
