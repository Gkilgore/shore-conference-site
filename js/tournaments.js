// Runs the Tournaments page (tournaments.html): one tile per sport, grouped by season like the division lists,
// each opening that sport's page (sport.html); then every saved tournament file. js/document-archive.js adds files
// uploaded by conference staff and calls drawResourceLists again once they load.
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
        const meta = pages[tile.slug]?.tournaments?.some(item => item.history?.length) ? 'Past champions'
          : tile.files.length ? tile.files.length + (tile.files.length === 1 ? ' file' : ' files') : 'Nothing entered yet';
        const element = link('', 'sport.html?sport=' + encodeURIComponent(tile.slug), 'button secondary tournament-tile');
        element.append(node('span', tile.label), node('small', meta));
        return element;
      }));
      return [node('h2', group.label, 'eyebrow'), tiles];
    }));
  }

  // One framed row per saved file, linking to the copy kept on this site.
  function drawFiles() {
    document.getElementById('tournaments-list').replaceChildren(...shorePublicResources.tournaments.map(record => {
      const item = node('li');
      item.append(link(record.title, record.url),
        node('span', [record.format, record.category, record.version].join(' · '), 'doc-meta'),
        node('p', record.description));
      if (record.note) item.append(node('p', record.note, 'doc-meta'));
      return item;
    }));
  }

  window.drawResourceLists = () => {
    drawTiles();
    drawFiles();
  };
  drawResourceLists();
  // Published division changes can rename or add sports; the tiles follow them.
  if (typeof startPublicDivisionEdits === 'function') startPublicDivisionEdits();
  addEventListener('shore:divisions-updated', drawTiles);
})();
