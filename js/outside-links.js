// Keeps visitors on the site: a link to another website never takes over the site's window (Greg, December 7).
// - A page that can be shown inside the site opens in a viewer over the page, with symbol buttons to open it in a
//   new tab or close it; a click outside the viewer closes it too: NJ.com high school sports pages (brackets, scores,
//   NJ.com has the only live scores for now), YouTube videos and Google Forms. Ctrl-, Cmd- or middle-click still
//   opens a new tab.
// - Every other link to another website opens in a new tab, with "(opens in a new tab)" for screen readers, so the
//   site's own tab stays where it was.
// Links drawn later (lists, pop-ups) are handled as they appear. Other links that already choose a target, and
// mailto:/tel: links, are left alone.

// Seconds from a YouTube start time: 90, 90s, 2m or 1h2m3s.
function youtubeSeconds(value) {
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(value ?? '');
  return parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : 0;
}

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
  const youtube = /^(www\.|m\.)?youtube(-nocookie)?\.com$/.test(host);
  // A channel's live stream or a playlist player depends on its channel or list, so it keeps them.
  const player = youtube && url.pathname.match(/^\/embed\/(live_stream|videoseries)$/)?.[1];
  if (player) {
    const key = player === 'live_stream' ? 'channel' : 'list';
    const value = url.searchParams.get(key);
    return value && /^[\w-]{6,64}$/.test(value) ? 'https://www.youtube-nocookie.com/embed/' + player + '?' + key + '=' + value : '';
  }
  const video = host === 'youtu.be' ? url.pathname.slice(1)
    : youtube ? (url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:live|shorts|embed)\/([^/]+)$/)?.[1])
      : '';
  if (video) {
    if (!/^[\w-]{6,20}$/.test(video)) return '';
    // A link to a moment in the video starts there.
    const start = youtubeSeconds(url.searchParams.get('t') ?? url.searchParams.get('start'));
    return 'https://www.youtube-nocookie.com/embed/' + video + (start ? '?start=' + start : '');
  }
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
  const newTab = link => {
    link.target = '_blank';
    link.rel = [...new Set([...link.rel.split(/\s+/).filter(Boolean), 'noopener'])].join(' ');
  };
  const mark = root => {
    const links = root.matches?.('a[href]') ? [root] : root.querySelectorAll?.('a[href]') ?? [];
    for (const link of links) {
      if (!outside(link) || inViewer(link)) continue;
      if (embeddedAddress(link.href)) {
        // Opens the viewer. The new tab is only the fallback for a browser without it, so screen readers hear
        // "dialog" rather than "(opens in a new tab)": only that phrase goes, any other hidden words stay.
        newTab(link);
        link.setAttribute('aria-haspopup', 'dialog');
        link.setAttribute('data-viewer', '');
        for (const note of link.querySelectorAll('.visually-hidden')) {
          if (!/opens in a new tab/i.test(note.textContent)) continue;
          note.textContent = note.textContent.replace(/\s*\(?opens in a new tab\)?/i, '');
          if (!note.textContent.trim()) note.remove();
        }
        continue;
      }
      if (link.hasAttribute('data-viewer')) {
        // A viewer link whose address changed to a site that has to open in its own tab.
        link.removeAttribute('data-viewer');
        link.removeAttribute('aria-haspopup');
      } else if (link.hasAttribute('target')) continue;
      newTab(link);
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
  // A new frame for each page shown, its address set before it goes in, so showing a page adds nothing to the
  // browser's history and Back still leaves the page. The outside page runs as its own site and can open new tabs,
  // but it can never navigate this window.
  const makeFrame = (address, name) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation');
    frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.title = name;
    frame.src = address;
    return frame;
  };
  function makeViewer() {
    const state = { frame: null, opener: null };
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
    // The page moves to its own tab, so the viewer closes (a video stops rather than playing on behind it).
    open.addEventListener('click', () => dialog.close());
    const close = symbolButton(document.createElement('button'), 'Close', 'M4.5 4.5l11 11M15.5 4.5l-11 11');
    close.type = 'button';
    // The keyboard starts on Close (Escape closes too); closing puts it back on the link that opened the viewer.
    close.autofocus = true;
    close.addEventListener('click', () => dialog.close());
    // A click outside the viewer, on the dimmed page, closes it as Close does. It has to start there too, so a drag
    // that ends outside does not, and a click on the viewer's own frame lines does not count.
    const beyond = event => {
      const box = dialog.getBoundingClientRect();
      return event.target === dialog
        && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', event => { pressedOutside = beyond(event); });
    dialog.addEventListener('click', event => {
      if (pressedOutside && beyond(event)) dialog.close();
      pressedOutside = false;
    });
    bar.append(name, open, close);
    dialog.append(bar);
    dialog.addEventListener('close', () => {
      // Closing removes the page, which stops a video and frees it.
      state.frame?.remove();
      state.frame = null;
      // The keyboard goes back to the link that opened the viewer, or to its replacement when the page redrew it
      // meanwhile (the same id, such as the sport page's Live bracket).
      const opener = state.opener;
      if (opener && !opener.isConnected && opener.id) document.getElementById(opener.id)?.focus();
    });
    document.body.append(dialog);
    return Object.assign(state, { dialog, source, title, open });
  }

  function show(link, address) {
    viewer ??= makeViewer();
    // The link's words as a screen reader hears them, without the new-tab note.
    const label = link.textContent.replace(/\(?opens in a new tab\)?/i, '').replace(/\s+/g, ' ').trim();
    const host = new URL(link.href).hostname.replace(/^www\./, '');
    viewer.source.textContent = label ? host : '';
    viewer.title.textContent = label || host;
    viewer.open.href = link.href;
    viewer.frame?.remove();
    viewer.frame = makeFrame(address, label || host);
    viewer.dialog.append(viewer.frame);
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
