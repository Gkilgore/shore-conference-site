// Keeps visitors on the site: every link to another website opens in a new tab, with "(opens in a new tab)" for
// screen readers, so the site's own tab stays where it was. Links drawn later (lists, pop-ups) are handled as they
// appear. Links that already choose a target, and mailto:/tel: links, are left alone.
(() => {
  const outside = link => {
    if (link.hasAttribute('target') || !/^https?:/i.test(link.getAttribute('href') || '')) return false;
    try {
      return new URL(link.href).host !== location.host;
    } catch {
      return false;
    }
  };
  const mark = root => {
    const links = root.matches?.('a[href]') ? [root] : root.querySelectorAll?.('a[href]') ?? [];
    for (const link of links) {
      if (!outside(link)) continue;
      link.target = '_blank';
      link.rel = [...new Set([...link.rel.split(/\s+/).filter(Boolean), 'noopener'])].join(' ');
      if (!/opens in a new tab/i.test(link.textContent)) {
        const note = document.createElement('span');
        note.className = 'visually-hidden';
        note.textContent = ' (opens in a new tab)';
        link.append(note);
      }
    }
  };
  mark(document);
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'attributes') mark(change.target);
      else for (const added of change.addedNodes) if (added.nodeType === 1) mark(added);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
})();
