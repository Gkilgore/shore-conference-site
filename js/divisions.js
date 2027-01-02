// Runs the Divisions page (divisions.html): one button per team, by season, each opening that sport's whole
// alignment in a pop-up. A link such as divisions.html?team=girls-soccer-fall-2026&division=A%20Central (from a
// school page's Division line) opens that sport's pop-up, scrolled to the named division.
(() => {
  const host = document.getElementById('division-teams');
  if (!host) return;
  const filterTiles = setupSportSearch(host);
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
  const wanted = new URLSearchParams(location.search);
  let linked = null, linkedKey = null;
  // Drawn again when published changes arrive: next year's lists, once the office publishes them, join here.
  function draw() {
    const focusedTile = document.activeElement?.closest('.season-tile')?.id;
    // Only the live year of each season: a newer published list replaces the older one. A link to a replaced list
    // (divisions.html?team=boys-soccer-fall-2026) opens the list that replaced it.
    const all = shoreConferenceResources.divisionLists;
    const asked = all.find(list => divisionListKey(list) === wanted.get('team'));
    const wantedKey = asked ? divisionListKey(liveDivisionListFor(asked, all)) : wanted.get('team');
    const groups = liveDivisionGroups(all);
    host.replaceChildren(...groups.flatMap(group => {
      const buttons = node('div', '', 'season-tiles');
      buttons.append(...group.teams.map(team => {
        const count = Object.keys(team.list.divisions || {}).length;
        let details = count === 1 ? '1 division' : count + ' divisions';
        if (!count) details = team.list.url ? 'List unavailable' : 'Coming soon';
        else if (!team.list.allDivisions || !team.list.complete) details = 'Partial list';
        const button = node('button', '', 'button secondary season-tile');
        button.id = 'division-' + tournamentSportSlug(team.label) + '-' + team.list.season;
        button.append(node('span', team.label), node('small', details));
        button.type = 'button';
        button.setAttribute('aria-haspopup', 'dialog');
        button.addEventListener('click', () => openDivisions(team, group.label, button));
        if (divisionListKey(team.list) === wantedKey) {
          linkedKey = wantedKey;
          linked = () => divisionDialog.open(team, group.label, button, wanted.get('division') ?? '');
        }
        return button;
      }));
      return [node('h2', group.label, 'eyebrow'), buttons];
    }));
    filterTiles(focusedTile);
  }
  draw();
  if (linked) linked();
  // Changes the conference office published replace those lists in place; the buttons are drawn again with them.
  if (typeof startPublicDivisionEdits === 'function') startPublicDivisionEdits();
  // When the published changes arrive, a link opens what they show: a list only they have (next year's), or the
  // newer list that replaced the one linked. The pop-up switches over if it is still open on the linked list.
  addEventListener('shore:divisions-updated', () => {
    const before = linkedKey;
    draw();
    if (linked && linkedKey !== before && (!before || divisionDialog.dialog.open)) linked();
  });
})();
