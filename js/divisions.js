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

  // Divisions: one button per team, by season. A button opens that sport's whole alignment in a pop-up
  // (js/division-dialog.js): every division and every school in it. Escape or Close returns focus to the button.
  const divisionDialog = startDivisionDialog();
  const openDivisions = (team, season, button) => divisionDialog.open(team, season, button);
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
      if (divisionListKey(team.list) === wanted.get('team')) {
        linked = () => divisionDialog.open(team, group.label, button, wanted.get('division') ?? '');
      }
      return button;
    }));
    return [node('h3', group.label, 'eyebrow'), buttons];
  }));
  if (linked) linked();
})();
