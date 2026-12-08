// Runs the Divisions page (divisions.html): one button per team, by season, each opening that sport's whole
// alignment in a pop-up. A link such as divisions.html?team=girls-soccer-fall-2026&division=A%20Central (from a
// school page's Division line) opens that sport's pop-up, scrolled to the named division.
(() => {
  if (!document.getElementById('division-teams')) return;
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const link = (text, href, className) => {
    const anchor = node('a', text, className);
    anchor.href = href;
    return anchor;
  };

  // Divisions: one button per team, by season. A button opens that sport's whole alignment in a pop-up:
  // every division and every school in it. Escape or Close returns focus to the button.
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
  function openDivisions(team, season, button) {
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
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { if (opener?.isConnected) opener.focus(); opener = null; });
  // Changes the conference office published replace those lists in place, so the buttons below open them.
  if (typeof startPublicDivisionEdits === 'function') startPublicDivisionEdits();
  const wanted = new URLSearchParams(location.search);
  let linked = null;
  document.getElementById('division-teams').replaceChildren(...divisionGroups(shoreConferenceResources.divisionLists).flatMap(group => {
    const buttons = node('div', '', 'division-teams');
    buttons.append(...group.teams.map(team => {
      const button = node('button', team.label, 'button secondary');
      button.type = 'button';
      button.setAttribute('aria-haspopup', 'dialog');
      button.addEventListener('click', () => openDivisions(team, group.label, button));
      if (divisionListKey(team.list) === wanted.get('team')) linked = () => openDivisions(team, group.label, button);
      return button;
    }));
    return [node('h3', group.label, 'eyebrow'), buttons];
  }));
  if (linked) {
    linked();
    const section = [...dialog.querySelectorAll('.division-groups section')]
      .find(item => item.getAttribute('aria-label') === wanted.get('division'));
    if (section) {
      section.classList.add('is-current');
      section.scrollIntoView({ block: 'center' });
    }
  }
})();
