// Runs the Tournaments page (tournaments.html): one tile per sport, grouped by season like the division lists,
// each opening that sport's page (sport.html), where its brackets and rules are. js/document-archive.js adds files
// uploaded by conference staff and calls drawResourceLists again once they load, so the file counts include them.
(() => {
  const host = document.getElementById('tournament-tiles');
  if (!host) return;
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

  function drawTiles() {
    const pages = typeof shoreSportPages === 'undefined' ? {} : shoreSportPages;
    const groups = tournamentTileGroups(shoreConferenceResources.divisionLists, shorePublicResources.tournaments, pages);
    host.replaceChildren(...groups.flatMap(group => {
      const tiles = node('div', '', 'division-teams tournament-tiles');
      tiles.append(...group.tiles.map(tile => {
        // A sport with nothing entered yet still opens its page, but reads "Coming soon" on a gray tile.
        const empty = !pages[tile.slug]?.tournaments?.some(item => item.history?.length) && !tile.files.length;
        const meta = empty ? 'Coming soon' : pages[tile.slug]?.tournaments?.some(item => item.history?.length)
          ? 'Champions' : 'Rules and brackets';
        const element = link('', 'sport.html?sport=' + encodeURIComponent(tile.slug),
          'button secondary tournament-tile' + (empty ? ' is-empty' : ''));
        element.append(node('span', tile.label), node('small', meta));
        return element;
      }));
      return [node('h2', group.label, 'eyebrow'), tiles];
    }));
  }

  window.drawResourceLists = drawTiles;
  drawTiles();
  // Published division changes can rename or add sports; the tiles follow them.
  if (typeof startPublicDivisionEdits === 'function') startPublicDivisionEdits();
  addEventListener('shore:divisions-updated', drawTiles);
  // So can the conference office's published tournament changes (a sport's first champions, for example).
  addEventListener('shore:sports-updated', drawTiles);
  if (typeof startPublicSportEdits === 'function') startPublicSportEdits();
})();
