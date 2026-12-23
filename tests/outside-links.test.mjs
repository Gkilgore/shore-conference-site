// Tests that links leaving the site never take over its window: pages that allow it open in a viewer inside the
// site, other websites in a new tab, and saved PDFs in the site's own document viewer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const pages = readdirSync(new URL('..', import.meta.url)).filter(name => name.endsWith('.html'))
  .filter(name => !/http-equiv="refresh"/.test(read(name)) && name !== 'inside.html');

test('every page loads the outside-links helper', () => {
  // The not-found page has no outside links and loads no scripts.
  for (const page of pages.filter(name => name !== '404.html')) assert.match(read(page), /<script defer src="js\/outside-links\.js"><\/script>/, page);
});

test('the helper opens other websites in a new tab and leaves on-site, mailto and chosen-target links alone', () => {
  const source = read('js/outside-links.js');
  assert.match(source, /link\.hasAttribute\('target'\)/);
  assert.match(source, /\^https\?:/);
  assert.match(source, /new URL\(link\.href\)\.host !== location\.host/);
  assert.match(source, /link\.target = '_blank'/);
  assert.match(source, /'noopener'/);
  assert.match(source, /opens in a new tab/);
  assert.match(source, /MutationObserver/);
});

test('NJ.com high school sports, YouTube videos and Google Forms open inside the site; other sites get a new tab', () => {
  const box = vm.createContext({ URL, document: { addEventListener() {}, body: {} }, MutationObserver: class { observe() {} } });
  vm.runInContext(read('js/outside-links.js'), box);
  const embed = href => vm.runInContext(`embeddedAddress(${JSON.stringify(href)})`, box);
  const bracket = 'https://highschoolsports.nj.com/boyssoccer/brackets/season/2026-2027/13081';
  assert.equal(embed(bracket), bracket);
  assert.equal(embed('http://highschoolsports.nj.com/x?y=1#z'), 'https://highschoolsports.nj.com/x?y=1#z', 'always over https');
  assert.equal(embed('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    'YouTube’s own watch page refuses frames, so a video uses its embed player');
  assert.equal(embed('https://youtu.be/dQw4w9WgXcQ?t=30'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=30',
    'a link to a moment starts there');
  assert.equal(embed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1h2m3s'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=3723');
  assert.equal(embed('https://www.youtube.com/embed/dQw4w9WgXcQ?start=90'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90');
  assert.equal(embed('https://www.youtube.com/live/abcDEF12345'), 'https://www.youtube-nocookie.com/embed/abcDEF12345');
  assert.equal(embed('https://www.youtube.com/embed/live_stream?channel=UCabcdefghijkl'),
    'https://www.youtube-nocookie.com/embed/live_stream?channel=UCabcdefghijkl', 'a channel’s live stream keeps its channel');
  assert.equal(embed('https://www.youtube.com/embed/videoseries?list=PLabcdefghijkl'),
    'https://www.youtube-nocookie.com/embed/videoseries?list=PLabcdefghijkl', 'a playlist keeps its list');
  assert.equal(embed('https://www.youtube.com/embed/live_stream'), '', 'a live stream without its channel opens in a new tab');
  assert.equal(embed('https://www.youtube.com/@ShoreConference'), '', 'a channel page opens in a new tab');
  assert.equal(embed('https://docs.google.com/forms/d/e/1FAIpQLSf123/viewform'),
    'https://docs.google.com/forms/d/e/1FAIpQLSf123/viewform?embedded=true');
  assert.equal(embed('https://docs.google.com/document/d/abc/edit'), '');
  assert.equal(embed('https://www.nj.com/highschoolsports/'), '', 'only the high school sports site was checked');
  assert.equal(embed('https://www.trackwrestling.com/x'), '');
  assert.equal(embed('https://highschoolsports.nj.com.example.org/x'), '', 'a look-alike host is not NJ.com');
  assert.equal(embed('https://example.org/highschoolsports.nj.com'), '');
  assert.equal(embed('mailto:office@example.org'), '');
  assert.equal(embed('not a link'), '');
});

test('the viewer can never take over the site window, and a modified click still opens a new tab', () => {
  const source = read('js/outside-links.js');
  const tokens = source.match(/setAttribute\('sandbox', '([^']+)'\)/)[1].split(' ');
  assert.ok(!tokens.some(token => token.startsWith('allow-top-navigation')), 'a framed page cannot navigate the site’s window');
  assert.ok(tokens.includes('allow-scripts') && tokens.includes('allow-popups'));
  assert.match(source, /event\.preventDefault\(\);\s*show\(link, address\);/);
  assert.match(source, /event\.button !== 0 \|\| event\.metaKey \|\| event\.ctrlKey \|\| event\.shiftKey \|\| event\.altKey/);
  assert.match(source, /typeof HTMLDialogElement !== 'function'/, 'a browser without dialogs falls back to the new tab');
  assert.match(read('css/site.css'), /\.embed-viewer \{/);
});

test('the viewer bar is one line with symbol buttons, and a click outside the viewer closes it like Close', () => {
  const source = read('js/outside-links.js');
  // Symbols on screen, names for screen readers and a tooltip.
  assert.match(source, /symbolButton\(document\.createElement\('a'\), 'Open in a new tab',/);
  assert.match(source, /symbolButton\(document\.createElement\('button'\), 'Close',/);
  assert.match(source, /element\.setAttribute\('aria-label', label\);\s*element\.title = label;/);
  assert.doesNotMatch(source, /innerHTML/);
  const css = read('css/site.css');
  assert.match(css, /\.embed-viewer-name \{ display: flex;[^}]*white-space: nowrap; \}/, 'the name and website share one line');
  assert.doesNotMatch(css.slice(css.indexOf('.embed-viewer {'), css.indexOf('/* Game pop-up')), /border-(bottom|top|left|right):/,
    'no partial borders: the bar and page are joined by a 1px steel gap');
});

test('sport pages send their saved PDFs through the site viewer', () => {
  const sport = read('sport.html');
  assert.ok(sport.indexOf('js/document-links.js') > sport.indexOf('js/sport-page.js'));
});

// A small stand-in for the page, enough to run js/outside-links.js for real: elements with attributes, children,
// text, listeners and a dialog that opens and closes.
function fakePage() {
  const base = 'https://shoreconference.example/sport.html';
  const reflected = ['target', 'rel', 'id', 'title', 'src', 'type'];
  const document = { listeners: {}, addEventListener(type, listener) { this.listeners[type] = listener; } };
  class Element {
    constructor(tag) {
      Object.assign(this, { tagName: tag.toUpperCase(), nodeType: 1, childNodes: [], attributes: {}, listeners: {}, parent: null, className: '' });
    }
    get href() { return this.hasAttribute('href') ? new URL(this.getAttribute('href'), base).href : ''; }
    set href(value) { this.setAttribute('href', value); }
    getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    hasAttribute(name) { return name in this.attributes; }
    removeAttribute(name) { delete this.attributes[name]; }
    matches(selector) {
      return selector === 'a[href]' ? this.tagName === 'A' && this.hasAttribute('href')
        : selector.startsWith('.') && this.className.split(/\s+/).includes(selector.slice(1));
    }
    closest(selector) { return this.matches(selector) ? this : this.parent?.closest?.(selector) ?? null; }
    querySelectorAll(selector) {
      return this.childNodes.filter(node => node.nodeType === 1).flatMap(node => [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)]);
    }
    append(...parts) {
      for (const part of parts) {
        const node = typeof part === 'string' ? { nodeType: 3, textContent: part } : part;
        node.parent?.childNodes.splice(node.parent.childNodes.indexOf(node), 1);
        node.parent = this;
        this.childNodes.push(node);
      }
    }
    remove() {
      this.parent?.childNodes.splice(this.parent.childNodes.indexOf(this), 1);
      this.parent = null;
    }
    get textContent() { return this.childNodes.map(node => node.textContent).join(''); }
    set textContent(value) { this.childNodes = []; this.append(String(value)); }
    get isConnected() { return this === document.body || Boolean(this.parent?.isConnected); }
    addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); }
    fire(type, event = {}) { for (const listener of this.listeners[type] ?? []) listener({ target: this, ...event }); }
    focus() { document.activeElement = this; }
    showModal() { this.open = true; }
    close() { if (!this.open) return; this.open = false; this.fire('close'); }
    getBoundingClientRect() { return { left: 100, right: 900, top: 50, bottom: 650 }; }
  }
  for (const name of reflected) {
    Object.defineProperty(Element.prototype, name, { get() { return this.getAttribute(name) ?? ''; }, set(value) { this.setAttribute(name, value); } });
  }
  const find = (node, id) => node.id === id ? node : node.childNodes.filter(child => child.nodeType === 1).map(child => find(child, id)).find(Boolean);
  Object.assign(document, {
    body: new Element('body'), createElement: tag => new Element(tag), createElementNS: (space, tag) => new Element(tag),
    getElementById: id => find(document.body, id) ?? null, querySelectorAll: selector => document.body.querySelectorAll(selector),
  });
  document.activeElement = document.body;
  const link = (href, ...parts) => {
    const element = new Element('a');
    element.href = href;
    element.append(...parts);
    return element;
  };
  const hidden = text => {
    const element = new Element('span');
    element.className = 'visually-hidden';
    element.textContent = text;
    return element;
  };
  let observed;
  const start = () => vm.runInContext(read('js/outside-links.js'), vm.createContext({ URL, document, location: new URL(base),
    HTMLDialogElement: function HTMLDialogElement() {}, MutationObserver: class { constructor(callback) { observed = callback; } observe() {} } }));
  // A plain left click on an element; returns whether the page kept the browser from following the link.
  const click = (target, extra = {}) => {
    const event = { target, button: 0, defaultPrevented: false, ...extra, preventDefault() { this.defaultPrevented = true; } };
    document.listeners.click(event);
    return event.defaultPrevented;
  };
  return { document, link, hidden, start, click, changed: changes => observed(changes) };
}

test('viewer links lose only the new-tab phrase, and go back to new-tab links when their address changes', () => {
  const page = fakePage();
  const bracket = page.link('https://highschoolsports.nj.com/boyssoccer/brackets/1', 'Bracket', page.hidden(' for Boys Soccer (opens in a new tab)'));
  const video = page.link('https://youtu.be/dQw4w9WgXcQ', 'Watch', page.hidden(' (opens in a new tab)'));
  const other = page.link('https://www.trackwrestling.com/x', 'TrackWrestling');
  const chosen = page.link('https://example.org/', 'Chosen');
  chosen.target = '_self';
  const own = page.link('calendar.html', 'Calendar');
  const mail = page.link('mailto:office@example.org', 'Email');
  page.document.body.append(bracket, video, other, chosen, own, mail);
  page.start();
  assert.equal(bracket.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(bracket.textContent, 'Bracket for Boys Soccer', 'any other hidden words stay');
  assert.equal(video.textContent, 'Watch', 'a note that only said "opens in a new tab" is gone');
  assert.deepEqual([bracket.target, bracket.rel], ['_blank', 'noopener'], 'a new tab is the fallback without dialogs');
  assert.deepEqual([other.target, other.rel, other.textContent], ['_blank', 'noopener', 'TrackWrestling (opens in a new tab)']);
  assert.deepEqual([chosen.target, chosen.textContent], ['_self', 'Chosen'], 'a link that chose its target is left alone');
  for (const element of [own, mail]) assert.deepEqual([element.target, element.childNodes.length], ['', 1]);
  // The bracket's address changes to a site that cannot be shown inside the site.
  bracket.href = 'https://www.trackwrestling.com/y';
  page.changed([{ type: 'attributes', target: bracket }]);
  assert.equal(bracket.hasAttribute('aria-haspopup'), false);
  assert.equal(bracket.textContent, 'Bracket for Boys Soccer (opens in a new tab)');
});

test('the viewer shows each page in a new frame, closes from outside or Open in a new tab, and returns the keyboard', () => {
  const page = fakePage();
  const bracket = page.link('https://highschoolsports.nj.com/boyssoccer/brackets/1', 'Live bracket');
  bracket.id = 'sport-live-bracket';
  const video = page.link('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Watch', page.hidden(' the 2026 final'));
  const other = page.link('https://www.trackwrestling.com/x', 'TrackWrestling');
  page.document.body.append(bracket, video, other);
  page.start();
  assert.equal(page.click(bracket, { ctrlKey: true }), false, 'a ctrl-click still opens a new tab');
  assert.equal(page.click(other), false, 'another site opens in its new tab');
  assert.equal(page.click(bracket), true);
  const dialog = page.document.body.querySelectorAll('.embed-viewer')[0];
  const frames = () => dialog.childNodes.filter(node => node.tagName === 'IFRAME');
  assert.equal(dialog.open, true);
  assert.equal(dialog.querySelectorAll('.embed-viewer-name')[0].textContent, 'Live bracket' + 'highschoolsports.nj.com', 'its name, then its website');
  const first = frames()[0];
  assert.equal(first.src, 'https://highschoolsports.nj.com/boyssoccer/brackets/1');
  assert.ok(!first.getAttribute('sandbox').includes('allow-top-navigation'));
  // Close: the frame goes (a video stops) and the keyboard returns to the Live bracket, here redrawn meanwhile.
  bracket.remove();
  const redrawn = page.link('https://highschoolsports.nj.com/boyssoccer/brackets/1', 'Live bracket');
  redrawn.id = 'sport-live-bracket';
  page.document.body.append(redrawn);
  dialog.querySelectorAll('.embed-viewer-icon')[1].fire('click');
  assert.equal(dialog.open, false);
  assert.equal(frames().length, 0);
  assert.equal(page.document.activeElement, redrawn);
  // Reopening makes a new frame, so the browser's Back button still leaves the page.
  assert.equal(page.click(video), true);
  assert.equal(frames().length, 1);
  assert.notEqual(frames()[0], first);
  assert.equal(frames()[0].src, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(frames()[0].title, 'Watch the 2026 final', 'named by everything a screen reader hears');
  // A click on the viewer's own frame lines keeps it open; a press and click on the dimmed page closes it.
  dialog.fire('pointerdown', { clientX: 500, clientY: 300 });
  dialog.fire('click', { clientX: 500, clientY: 300 });
  assert.equal(dialog.open, true);
  dialog.fire('pointerdown', { clientX: 40, clientY: 300 });
  dialog.fire('click', { clientX: 40, clientY: 300 });
  assert.equal(dialog.open, false);
  // Open in a new tab is never caught by the viewer, and it closes the viewer as the page moves to its own tab.
  page.click(video);
  const open = dialog.querySelectorAll('.embed-viewer-icon')[0];
  assert.equal(page.click(open), false);
  open.fire('click');
  assert.equal(dialog.open, false);
});
