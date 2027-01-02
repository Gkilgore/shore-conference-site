// Runs the Information page (resources.html): left-hand tabs and the document list.
(() => {
  // Tournaments and Divisions have their own pages now; their old tab addresses go there. A Divisions link keeps
  // its team and division (resources.html?team=…&division=…#divisions).
  if (location.hash === '#tournaments') {
    location.replace('tournaments.html');
    return;
  }
  if (location.hash === '#divisions') {
    location.replace('divisions.html' + location.search);
    return;
  }
  const tabs = [...document.querySelectorAll('.side-tab')];
  if (!tabs.length) return;
  const panels = tabs.map(tab => document.getElementById(tab.hash.slice(1)));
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

  // Tabs: the address hash names the open panel, so each tab can be shared. Anything else opens About.
  function show(focus) {
    const target = document.getElementById(location.hash.slice(1));
    const current = panels.find(panel => panel === target || panel.contains(target)) || panels[0];
    panels.forEach((panel, index) => {
      panel.hidden = panel !== current;
      if (panel === current) tabs[index].setAttribute('aria-current', 'true');
      else tabs[index].removeAttribute('aria-current');
    });
    if (focus) current.querySelector('h2').focus();
    return target !== current && current.contains(target) ? target : null; // A chapter inside the panel.
  }
  for (const tab of tabs) {
    tab.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault(); // Swap the panel in place instead of jumping down the page.
      if (tab.hash !== location.hash) history.pushState(null, '', tab.hash);
      show(true);
    });
  }
  for (const panel of panels) panel.querySelector('h2').tabIndex = -1;

  // About: once the conference office publishes it from Website Updates, show that version instead of the
  // built-in text. If nothing is published or it can't load, the built-in text stays.
  if (typeof loadPublishedSitePage === 'function') loadPublishedSitePage('about').then(page => {
    const about = document.getElementById('about');
    if (!page || !about) return;
    const body = document.createElement('div');
    renderSitePage(body, page.blocks);
    about.replaceChildren(about.querySelector('h2'), ...body.childNodes);
  });
  // The Hall of Fame the same way: once published from Website Updates, it replaces the built-in "Coming soon!".
  if (typeof loadPublishedSitePage === 'function') loadPublishedSitePage('hall-of-fame').then(page => {
    const hallOfFame = document.getElementById('hall-of-fame');
    if (!page || !hallOfFame) return;
    const body = document.createElement('div');
    renderSitePage(body, page.blocks);
    hallOfFame.replaceChildren(hallOfFame.querySelector('h2'), ...body.childNodes);
  });
  // A published About page may still link to #divisions; that tab is now its own page.
  addEventListener('hashchange', () => location.hash === '#divisions' ? location.replace('divisions.html') : show());
  addEventListener('popstate', () => show());
  const chapter = show();
  if (chapter) chapter.scrollIntoView();
  else if (location.hash) scrollTo(0, 0);


  const fileRow = record => {
    const item = node('li');
    item.append(link(record.title, record.url),
      node('span', [record.format, record.category, record.version].join(' · '), 'doc-meta'),
      node('p', record.description));
    if (record.note) item.append(node('p', record.note, 'doc-meta'));
    return item;
  };

  // Conference documents: one framed row each, linking to the copy saved on this site. Drawn again by
  // js/document-archive.js once files uploaded by conference staff have loaded.
  window.drawResourceLists = () => {
    document.getElementById('documents-list').replaceChildren(...shorePublicResources.documents.map(fileRow));
  };
  drawResourceLists();
})();
