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
  dialog.innerHTML = `
    <p class="eyebrow"></p>
    <h2 id="division-details-title"></h2>
    <p class="division-summary"></p>
    <div class="division-groups"></div>
    <div class="division-notes" hidden><h3>To confirm</h3><ul></ul></div>
    <p class="doc-meta"></p>
    <div class="actions"><a class="button dark">Saved list</a><form method="dialog"><button class="button secondary" autofocus>Close</button></form></div>`;
  document.body.append(dialog);
  let opener = null;
  let selection = null;

  // Opens one sport's alignment. With a division name, that division is highlighted and scrolled into view.
  function open(team, season, button = null, divisionName = '') {
    selection = { team, season, button, divisionName };
    const breakdown = divisionBreakdown(team.list, shoreSchools);
    dialog.querySelector('.eyebrow').textContent = season + ' · ' + team.list.level;
    dialog.querySelector('h2').textContent = team.label;
    dialog.querySelector('.division-summary').textContent = breakdown.summary;
    dialog.querySelector('.division-groups').replaceChildren(...breakdown.divisions.map(division => {
      const group = node('section');
      group.setAttribute('aria-label', division.name);
      group.append(node('h3', division.name));
      if (!division.members) group.append(node('p', 'Schools not copied here yet.'));
      else {
        const schools = node('ul');
        schools.append(...division.members.map(member => {
          const item = node('li');
          if (!member.schools.length) item.append(node('span', member.name, 'printed-name'));
          member.schools.forEach((school, index) => {
            if (index) item.append(' / ');
            item.append(link(school.name, 'school.html?school=' + encodeURIComponent(school.slug)));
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
    dialog.querySelector('.doc-meta').textContent = edited
      ? 'Updated by the conference office on ' + new Date(edited).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + '.'
      : 'From the saved conference list. Checked ' + breakdown.reviewed + '.';
    dialog.querySelector('.actions a').textContent = edited ? 'Original saved list' : 'Saved list';
    dialog.querySelector('.actions a').href = team.list.url;
    opener = button;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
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
  dialog.addEventListener('close', () => { if (opener?.isConnected) opener.focus(); opener = selection = null; });
  window.addEventListener('shore:divisions-updated', () => {
    if (dialog.open && selection) open(selection.team, selection.season, selection.button, selection.divisionName);
  });
  return { open, openByKey, dialog };
}
