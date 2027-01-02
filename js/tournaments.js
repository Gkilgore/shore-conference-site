// Runs the Tournaments page (tournaments.html): one tile per sport, grouped by season like the division lists,
// each opening that sport's page (sport.html), where its champions and brackets are. js/document-archive.js adds files
// uploaded by conference staff and calls drawResourceLists again once they load, so the file counts include them.
(() => {
  const host = document.getElementById('tournament-tiles');
  if (!host) return;
  const filterTiles = setupSportSearch(host);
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
    const focusedTile = document.activeElement?.closest('.season-tile')?.id;
    const pages = typeof shoreSportPages === 'undefined' ? {} : shoreSportPages;
    const groups = tournamentTileGroups(shoreConferenceResources.divisionLists, shorePublicResources.tournaments, pages);
    host.replaceChildren(...groups.flatMap(group => {
      const tiles = node('div', '', 'season-tiles');
      tiles.append(...group.tiles.map(tile => {
        // A sport with nothing entered yet still opens its page, but reads "Coming soon" on a gray tile. Rules files
        // stay off the public pages, so only a bracket counts: a saved bracket file, or a bracket website or PDF the
        // office entered for this season (never a made-up sample season).
        const champions = pages[tile.slug]?.tournaments?.some(item => item.history?.length);
        const brackets = tile.files.some(file => /^bracket$/i.test(file.category ?? ''))
          || Boolean(pages[tile.slug]?.tournaments?.some(item => !item.current?.sample && (item.current?.links?.bracket || item.current?.links?.bracketPdf)));
        const empty = !champions && !brackets;
        const meta = empty ? 'Coming soon' : champions && brackets ? 'Champions and brackets' : champions ? 'Champions' : 'Brackets';
        const element = link('', 'sport.html?sport=' + encodeURIComponent(tile.slug),
          'button secondary season-tile' + (empty ? ' is-empty' : ''));
        element.id = 'tournament-' + tile.slug;
        element.append(node('span', tile.label), node('small', meta));
        return element;
      }));
      return [node('h2', group.label, 'eyebrow'), tiles];
    }));
    filterTiles(focusedTile);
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
