// Keeps visitors on the site: a link to another website never takes over the site's window (Greg, December 7).
// - A page that can be shown inside the site opens in a viewer over the page, with symbol buttons to open it in a
//   new tab or close it; a click outside the viewer closes it too: NJ.com high school sports pages (brackets, scores,
//   NJ.com has the only live scores for now), YouTube videos and Google Forms. Ctrl-, Cmd- or middle-click still
//   opens a new tab.
// - Every other link to another website opens in a new tab, with "(opens in a new tab)" for screen readers, so the
//   site's own tab stays where it was.
// Links drawn later (lists, pop-ups) are handled as they appear. Other links that already choose a target, and
// mailto:/tel: links, are left alone.

// The address to show in the viewer for a link, or '' when the page has to open in its own tab. Only sites checked to
// allow it are shown inside the site (YouTube's own watch page does not, so a video uses its embed player).
function embeddedAddress(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  const host = url.hostname.toLowerCase();
  if (host === 'highschoolsports.nj.com') return 'https://highschoolsports.nj.com' + url.pathname + url.search + url.hash;
  const video = host === 'youtu.be' ? url.pathname.slice(1)
    : /^(www\.|m\.)?youtube\.com$/.test(host)
      ? (url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:live|shorts|embed)\/([^/]+)/)?.[1])
      : '';
  if (video) return /^[\w-]{6,20}$/.test(video) ? 'https://www.youtube-nocookie.com/embed/' + video : '';
  if (host === 'docs.google.com' && /^\/forms\/(u\/\d+\/)?d\/(e\/)?[\w-]+\/viewform$/.test(url.pathname)) {
    url.searchParams.set('embedded', 'true');
    return url.href.replace(/^http:/, 'https:');
  }
  return '';
}

(() => {
  const outside = link => {
    if (!/^https?:/i.test(link.getAttribute('href') || '')) return false;
    try {
      return new URL(link.href).host !== location.host;
    } catch {
      return false;
    }
  };
  // The viewer's own "Open in a new tab" button keeps its plain new-tab behavior.
  const inViewer = link => Boolean(link.closest('.embed-viewer'));
  const mark = root => {
    const links = root.matches?.('a[href]') ? [root] : root.querySelectorAll?.('a[href]') ?? [];
    for (const link of links) {
      if (!outside(link) || inViewer(link)) continue;
      if (embeddedAddress(link.href)) {
        // Opens the viewer. The new tab is only the fallback for a browser without it, so screen readers hear
        // "dialog" rather than "(opens in a new tab)".
        link.target = '_blank';
        link.rel = [...new Set([...link.rel.split(/\s+/).filter(Boolean), 'noopener'])].join(' ');
        link.setAttribute('aria-haspopup', 'dialog');
        for (const note of link.querySelectorAll('.visually-hidden')) if (/opens in a new tab/i.test(note.textContent)) note.remove();
        continue;
      }
      if (link.hasAttribute('target')) continue;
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

  // One viewer per page, made the first time it is needed: a bar with the page's name and its website on one line,
  // then two square symbol buttons, Open in a new tab (an arrow out of a box) and Close (×), named for screen
  // readers; then the page itself.
  let viewer;
  const svg = (tag, attributes) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    return element;
  };
  const symbolButton = (element, label, path) => {
    element.className = 'button secondary embed-viewer-icon';
    element.setAttribute('aria-label', label);
    element.title = label;
    const drawing = svg('svg', { viewBox: '0 0 20 20', width: '20', height: '20', 'aria-hidden': 'true', focusable: 'false' });
    drawing.append(svg('path', { d: path, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'square' }));
    element.append(drawing);
    return element;
  };
  function makeViewer() {
    const dialog = document.createElement('dialog');
    dialog.className = 'embed-viewer';
    dialog.setAttribute('aria-labelledby', 'embed-viewer-title');
    const bar = document.createElement('div');
    bar.className = 'embed-viewer-bar';
    const name = document.createElement('div');
    name.className = 'embed-viewer-name';
    const title = document.createElement('h2');
    title.id = 'embed-viewer-title';
    const source = document.createElement('span');
    source.className = 'embed-viewer-source';
    name.append(title, source);
    const open = symbolButton(document.createElement('a'), 'Open in a new tab', 'M11 3h6v6M17 3l-8 8M14 12v5H3V6h5');
    open.target = '_blank';
    open.rel = 'noopener';
    const close = symbolButton(document.createElement('button'), 'Close', 'M4.5 4.5l11 11M15.5 4.5l-11 11');
    close.type = 'button';
    // The keyboard starts on Close (Escape closes too); closing puts it back on the link that opened the viewer.
    close.autofocus = true;
    close.addEventListener('click', () => dialog.close());
    // A click outside the viewer, on the dimmed page, closes it as Close does. It has to start there too, so a drag
    // that ends outside does not.
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', event => { pressedOutside = event.target === dialog; });
    dialog.addEventListener('click', event => {
      if (event.target === dialog && pressedOutside) dialog.close();
      pressedOutside = false;
    });
    bar.append(name, open, close);
    const frame = document.createElement('iframe');
    // The outside page runs as its own site and can open new tabs, but it can never navigate this window.
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation');
    frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    dialog.append(bar, frame);
    // Closing stops a video and frees the page.
    dialog.addEventListener('close', () => frame.removeAttribute('src'));
    // The keyboard goes back to the link that opened the viewer, or to its replacement when the page redrew it
    // meanwhile (the same id, such as the sport page's Live bracket).
    dialog.addEventListener('close', () => {
      const opener = viewer?.opener;
      if (opener && !opener.isConnected && opener.id) document.getElementById(opener.id)?.focus();
    });
    document.body.append(dialog);
    return { dialog, source, title, open, frame };
  }

  function show(link, address) {
    viewer ??= makeViewer();
    const label = [...link.childNodes].filter(part => !(part.nodeType === 1 && part.classList.contains('visually-hidden')))
      .map(part => part.textContent).join('').replace(/\s+/g, ' ').trim();
    const host = new URL(link.href).hostname.replace(/^www\./, '');
    viewer.source.textContent = label ? host : '';
    viewer.title.textContent = label || host;
    viewer.open.href = link.href;
    viewer.frame.title = label || host;
    viewer.frame.src = address;
    viewer.opener = link;
    viewer.dialog.showModal();
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || inViewer(link) || !outside(link) || typeof HTMLDialogElement !== 'function') return;
    const address = embeddedAddress(link.href);
    if (!address) return;
    event.preventDefault();
    show(link, address);
  });

  mark(document);
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'attributes') mark(change.target);
      else for (const added of change.addedNodes) if (added.nodeType === 1) mark(added);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
})();
