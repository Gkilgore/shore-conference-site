// Tests the sport pages' individual champions year by year and by weight or event (js/sport-years.js), and this
// season's pop-up (js/sport-season.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sandbox = vm.createContext({ URLSearchParams, URL, readableInk: () => '#fff',
  location: { href: 'https://example.org/sport.html?sport=boys-wrestling' } });
for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'js/resource-lists.js', 'data/sport-pages.js',
  'js/sport-edits.js', 'js/sport-season.js', 'js/sport-years.js', 'js/sport-page.js']) vm.runInContext(read(file), sandbox);
const run = code => vm.runInContext(code, sandbox);
// A small stand-in for the page, installed after the scripts load: elements keep their children, attributes,
// listeners and parent, so a view can be built, stepped and read back.
run(`
  globalThis.adopt = (parent, part) => {
    if (part && typeof part === 'object') Object.defineProperty(part, 'parent', { value: parent, configurable: true, writable: true });
  };
  globalThis.document = { createElement: tag => {
    const node = { tag, children: [], className: '', dataset: {}, attributes: {}, listeners: {}, style: { setProperty() {} }, value: '', hidden: false,
      classList: { add(name) { node.className = (node.className + ' ' + name).trim(); } },
      setAttribute(name, value) { node.attributes[name] = String(value); }, removeAttribute(name) { delete node.attributes[name]; },
      addEventListener(type, listener) { node.listeners[type] = listener; },
      append(...parts) { for (const part of parts) adopt(node, part); node.children.push(...parts); },
      replaceChildren(...parts) { for (const part of parts) adopt(node, part); node.children = parts; },
      replaceWith(next) { const list = node.parent.children; adopt(node.parent, next); list[list.indexOf(node)] = next; },
      set textContent(value) { node.text = String(value); }, get textContent() { return node.text ?? ''; } };
    return node;
  } };
  globalThis.Option = function (text, value) { return { tag: 'option', text, value }; };
  globalThis.textOf = node => node == null ? '' : typeof node !== 'object' ? String(node) : (node.text ?? '') + (node.children ?? []).map(textOf).join('');
  globalThis.findAll = (node, wanted, found = []) => {
    if (node && typeof node === 'object') { if (wanted(node)) found.push(node); for (const child of node.children ?? []) findAll(child, wanted, found); }
    return found;
  };
  globalThis.find = (node, wanted) => findAll(node, wanted)[0] ?? null;
  globalThis.byClass = name => node => (' ' + node.className + ' ').includes(' ' + name + ' ');
  globalThis.byId = id => node => node.id === id;
`);
const json = code => JSON.parse(run(`JSON.stringify(${code})`));
const at = href => { sandbox.location = { href }; };
const tournament = slug => `shoreSportPages['${slug}'].tournaments[0]`;

test('the season pop-up is offered while a season is coming up or under way, from a button in the header band', () => {
  assert.equal(run("sportSeasonShown('before', { season: '2027' })"), true);
  assert.equal(run("sportSeasonShown('during', { season: '2027' })"), true);
  assert.equal(run("sportSeasonShown('after', { season: '2027' })"), false, 'once the final is played, the page shows it');
  assert.equal(run("sportSeasonShown('before', null)"), false, 'nothing entered, no pop-up');
  const header = json(`(() => {
    const opened = [];
    const buttons = buildHeaderActions({ name: 'Boys Basketball' }, { name: 'Shore Conference Tournament', short: 'SCT' },
      { bracket: 'https://highschoolsports.nj.com/x' }, { label: '2027 tournament', open: () => opened.push('open') });
    buttons[1].listeners.click();
    return { opened, buttons: buttons.map(button => [button.tag, textOf(button), button.className, button.id,
      button.attributes['aria-haspopup'] ?? '', button.attributes['aria-controls'] ?? '']) };
  })()`);
  assert.deepEqual(header.buttons, [
    ['a', 'Live bracket', 'button primary', 'sport-live-bracket', '', ''],
    ['button', '2027 tournament', 'button secondary', 'sport-season-open', 'dialog', 'sport-season'],
    ['a', 'Game schedule', 'button secondary', 'sport-game-schedule', '', '']]);
  assert.deepEqual(header.opened, ['open']);
  // Wrestling plays no bracket games: until a bracket website is posted, the season's button is the band's only one.
  assert.deepEqual(json(`buildHeaderActions({ name: 'Boys Wrestling' }, ${tournament('boys-wrestling')}, undefined,
    { label: '2027 tournament', open() {} }).map(textOf)`), ['2027 tournament']);
  // On a phone the buttons share rows in pairs; with three, Live bracket takes the top row.
  const css = read('css/sport-page.css');
  assert.match(css, /\.sport-intro \.sport-actions \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(css, /\.sport-intro \.sport-actions:has\(> :only-child\) \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(css, /\.sport-intro \.sport-actions:has\(> :nth-child\(3\)\) > \.primary \{ grid-column: 1 \/ -1; \}/);
});

test('the season pop-up holds the dates, the deadlines for coaches, the schedule and the bracket so far', () => {
  const season = (slug, stage) => json(`(() => {
    const sport = { name: shoreSportPages['${slug}'].name };
    const tournament = { ...${tournament(slug)}, files: [] };
    const season = buildSeasonParts(sport, tournament, '${stage}', tournament.current);
    return { ...season, parts: season.parts.map(part => ({ className: part.className,
      label: textOf(find(part, byClass('sport-dialog-label'))), text: textOf(part),
      links: findAll(part, node => node.tag === 'a').map(link => [textOf(link), link.href]),
      days: findAll(part, node => node.tag === 'h4').map(textOf) })) };
  })()`);
  const before = season('boys-wrestling', 'before');
  assert.deepEqual([before.title, before.of, before.status, before.stage], ['2027 tournament', 'Boys Wrestling · SCT', 'Coming up', 'before']);
  assert.deepEqual(before.parts.map(part => part.className),
    ['sport-facts', 'sport-format-note', 'sport-season-part', 'sport-season-part sport-schedule']);
  assert.equal(before.parts[0].text, 'DatesJanuary 15 to January 16, 2027SiteLakewood High School');
  assert.equal(before.parts[2].label, 'For coaches');
  assert.match(before.parts[2].text, /^For coachesJanuary 12Entries due9 PM in TrackWrestling, with wildcards Wildcard formJanuary 13Seeding meeting/,
    'a deadline in the tournament’s own year leaves the year off');
  assert.deepEqual(before.parts[2].links.map(([label]) => label), ['Wildcard form']);
  assert.match(before.parts[2].links[0][1], /^https:\/\/docs\.google\.com\/forms\//);
  assert.deepEqual(before.parts[3].days, ['Friday, January 15', 'Saturday, January 16']);
  assert.match(before.parts[3].text, /Snow plan:/, 'the weather plan follows the schedule');
  const during = season('boys-wrestling', 'during');
  assert.equal(during.status, 'Under way');
  assert.deepEqual(during.parts.map(part => part.label), ['', '', 'Schedule'], 'the deadlines have passed');
  // A bracket sport while games are under way: the bracket so far, round by round, with a link to the full bracket.
  const games = season('boys-basketball', 'during');
  const bracket = games.parts.at(-1);
  assert.equal(bracket.className, 'sport-season-part sport-bracket-section');
  assert.equal(bracket.label, 'Bracket so far');
  assert.deepEqual(bracket.days, ['Quarterfinals', 'Semifinals', 'Final']);
  assert.deepEqual(bracket.links, [['Full bracket', 'tournament.html']]);
  assert.ok(!season('boys-basketball', 'before').parts.some(part => part.label === 'Bracket so far'), 'no bracket before the games');
});

test('sport.html holds the season pop-up, and the scripts it needs load before the page script', () => {
  const html = read('sport.html');
  assert.match(html, /<dialog class="sport-season-dialog" id="sport-season" aria-labelledby="sport-season-title">/);
  assert.match(html, /<h2 id="sport-season-title">This season<\/h2><span class="sport-dialog-of" id="sport-season-of"><\/span>/);
  assert.match(html, /<form method="dialog"><button class="button secondary sport-dialog-close" type="submit" aria-label="Close" title="Close" autofocus><svg/);
  assert.match(html, /<div class="sport-dialog-body" id="sport-season-body"><\/div>/);
  const order = ['js/sport-edits.js', 'js/sport-season.js', 'js/sport-years.js', 'js/sport-page.js'].map(src => html.indexOf('src="' + src + '"'));
  assert.ok(order.every((place, index) => place > 0 && (index === 0 || place > order[index - 1])), order.join());
  const source = read('js/sport-page.js');
  assert.match(source, /sportCloseOnOutsideClick\(seasonDialog\);\s*sportCloseOnOutsideClick\(dialog\);/, 'both pop-ups close on a click outside');
});

test('a press that starts and ends outside a pop-up closes it, as Close does', () => {
  const closes = json(`(() => {
    const make = () => {
      const dialog = { listeners: {}, closed: 0, addEventListener(type, listener) { this.listeners[type] = listener; }, close() { this.closed++; },
        getBoundingClientRect: () => ({ left: 100, right: 500, top: 50, bottom: 450 }) };
      sportCloseOnOutsideClick(dialog);
      return dialog;
    };
    const press = (down, up, target) => {
      const dialog = make();
      dialog.listeners.pointerdown({ target: target ?? dialog, clientX: down[0], clientY: down[1] });
      dialog.listeners.click({ target: target ?? dialog, clientX: up[0], clientY: up[1] });
      return dialog.closed;
    };
    return [press([20, 20], [20, 20]), press([200, 200], [20, 20]), press([20, 20], [200, 200]), press([20, 20], [20, 20], {})];
  })()`);
  assert.deepEqual(closes, [1, 0, 0, 0], 'outside, a drag from inside, a drag back inside, a press on something in it');
});

test('the years with individual champions are the ones to step through; weights sort by number, events by the records', () => {
  assert.deepEqual(json(`sportIndividualYears(${tournament('boys-wrestling')}.history)`), ['2026', '2025', '2024', '2023', '2020', '2019', '2018'],
    'a dual-meet final (2022) and a year not held (2021) stay in Past champions');
  const weights = json(`sportEventOrder(${tournament('boys-wrestling')}, ${tournament('boys-wrestling')}.history)`);
  assert.deepEqual([weights[0], weights.at(-1), weights.length], ['106', 'Hwt', 21], 'old and new weight classes both stay');
  assert.ok(weights.slice(1, -1).every((weight, index) => Number(weight) > Number(weights[index])));
  assert.deepEqual(json(`sportEventOrder({}, [{ season: '2026', individuals: [['Hwt', 'A', 'howell'], ['106', 'B', 'wall']] },
    { season: '2019', individuals: [['HWT', 'C', 'howell'], ['113 ', 'D', 'wall']] }])`), ['106', '113', 'Hwt'], 'spelled as in the newest year');
  assert.deepEqual(json(`sportEventOrder(${tournament('boys-swimming')}, ${tournament('boys-swimming')}.history)`),
    json(`${tournament('boys-swimming')}.records.map(record => record.event)`), 'events follow the meet records');
  assert.deepEqual(json(`sportEventWords(${tournament('boys-wrestling')})`),
    { one: 'weight', all: 'All weights', label: 'Weight', heading: 'Champions by weight' });
  assert.deepEqual(json(`sportEventWords(${tournament('girls-swimming')})`),
    { one: 'event', all: 'All events', label: 'Event', heading: 'Winners by event' });
  assert.equal(run(`sportShowsYears(${tournament('girls-wrestling')}, ${tournament('girls-wrestling')}.history)`), true);
  assert.equal(run(`sportShowsYears(${tournament('boys-soccer')}, ${tournament('boys-soccer')}.history)`), false);
});

test('a weight’s champions come newest first, and an address keeps only a year and a weight the page has', () => {
  assert.deepEqual(json(`sportEventChampions(${tournament('boys-wrestling')}.history, ' hwt ').map(({ row }) => row.season)`),
    ['2026', '2025', '2024', '2023', '2020', '2019', '2018']);
  const view = asked => json(`sportReadView(${JSON.stringify(asked)}, ['2026', '2025', '2019'], ['106', 'Hwt'])`);
  assert.deepEqual(view({ year: '2019', event: 'HWT' }), { year: '2019', event: 'Hwt' }, 'a weight in any case, spelled as entered');
  assert.deepEqual(view({ year: '2021', event: '999' }), { year: '', event: '' }, 'a year without champions or an unknown weight falls back');
  assert.deepEqual(view({ year: null, event: null }), { year: '', event: '' });
  at('https://example.org/sport.html?sport=boys-wrestling&preview=1&year=2025');
  assert.equal(run("sportViewHref({ year: '2019', event: '106' })"), 'sport.html?sport=boys-wrestling&preview=1&year=2019&event=106');
  assert.equal(run("sportViewHref({ year: '', event: '' })"), 'sport.html?sport=boys-wrestling&preview=1', 'the latest year has no year in its address');
  assert.equal(run("sportViewHref({ year: '', event: '200 Freestyle Relay' })"), 'sport.html?sport=boys-wrestling&preview=1&event=200+Freestyle+Relay');
  at('https://example.org/sport.html?sport=boys-wrestling&tournament=sct&year=2019&event=106');
  assert.equal(run("sportTournamentHref('sct')"), 'sport.html?sport=boys-wrestling&tournament=sct', 'another tournament opens on its latest year');
  at('https://example.org/sport.html?sport=boys-wrestling');
});

test('a year’s champions name the school with the most titles; a list kept incomplete names none', () => {
  const most = (slug, season) => run(`sportMostTitles(${tournament(slug)}, ${tournament(slug)}.history.find(row => row.season === '${season}').individuals)`);
  assert.equal(most('boys-wrestling', '2025'), 'Most titles: Saint John Vianney, 6.');
  assert.equal(most('boys-wrestling', '2020'), 'Most titles: Brick Memorial and Howell, 2 each.');
  assert.equal(most('boys-swimming', '2025'), 'Most wins: C.B.A., 8.');
  assert.equal(most('girls-swimming', '2026'), '', 'girls swimming lists only the winners it knows (showCount: false)');
  assert.equal(run("sportMostTitles({}, [['106', 'A', 'howell'], ['113', 'B', 'wall']])"), '', 'no school won two');
  assert.equal(run("sportJoinNames(['A', 'B', 'C'])"), 'A, B and C');
});

test('a champion card: its weight or event links to that view, then the logo, the name over the school, and the time', () => {
  const card = (entry, current = false) => json(`(() => {
    const card = sportWinnerCard(${JSON.stringify(entry)}, { label: '50 Freestyle', hidden: ' winners, every year',
      href: 'sport.html?sport=boys-swimming&event=50+Freestyle', data: ['viewEvent', '50 Freestyle'], id: 'sport-winner-50-freestyle', current: ${current} });
    const [status, ...rest] = card.children;
    const link = status.children[0];
    return { tag: card.tag, className: card.className, current: card.attributes['aria-current'] ?? null,
      link: [textOf(link), link.href, link.id, link.dataset.viewEvent, link.className], note: status.children.slice(1).map(textOf),
      mark: textOf(rest.find(part => byClass('sport-winner-mark')(part))),
      rows: rest.map(part => [part.className, part.children.map(child => [child.className, textOf(child)])]) };
  })()`);
  const time = card(['50 Freestyle', 'Luke Condon', 'christian-brothers-academy', '21.17', 'Meet record'], true);
  assert.deepEqual([time.tag, time.className, time.current], ['li', 'sport-scorebug sport-winner has-mark is-current', 'true']);
  assert.deepEqual(time.link, ['50 Freestyle winners, every year', 'sport.html?sport=boys-swimming&event=50+Freestyle',
    'sport-winner-50-freestyle', '50 Freestyle', 'sport-winner-label']);
  assert.deepEqual(time.note, ['Meet record']);
  assert.deepEqual(time.rows.map(([className]) => className),
    ['sport-scorebug-logo', 'sport-scorebug-team sport-winner-team is-winner', 'sport-scorebug-score sport-winner-mark is-winner']);
  assert.equal(time.rows[0][1][0][0], 'sport-logo', 'a neutral square with the school’s logo: the banner is the one block in school colors');
  assert.deepEqual(time.rows[1][1], [['sport-winner-name', 'Luke Condon'], ['sport-winner-school', 'C.B.A.']]);
  assert.equal(time.mark, '21.17');
  const relay = card(['200 Medley Relay', 'D. Wan, D. Sellinger, E. Xenakis, C. Hall', 'holmdel', '1:38.06']);
  assert.deepEqual([relay.className, relay.current], ['sport-scorebug sport-winner has-mark', null]);
  assert.deepEqual(relay.rows[1][1], [['sport-winner-name', 'Holmdel'], ['sport-winner-school', 'D. Wan, D. Sellinger, E. Xenakis, C. Hall']],
    'a relay names its school first, then its swimmers');
  // A runner-up, when one is entered, follows in the same form, not bold.
  const runnerUp = card(['106', 'A. Wrestler', 'howell', '', '', ['B. Wrestler', 'manasquan', '']]);
  assert.equal(runnerUp.className, 'sport-scorebug sport-winner', 'no time, no time column');
  assert.deepEqual(runnerUp.rows.map(([className]) => className), ['sport-scorebug-logo', 'sport-scorebug-team sport-winner-team is-winner',
    'sport-scorebug-logo', 'sport-scorebug-team sport-winner-team']);
  assert.deepEqual(runnerUp.rows[3][1], [['visually-hidden', 'Runner-up: '], ['sport-winner-name', 'B. Wrestler'], ['sport-winner-school', 'Manasquan']]);
});

test('the Year bar changes the banner, the buttons and the champions in place, and its arrows say where they go', () => {
  at('https://example.org/sport.html?sport=boys-wrestling');
  const result = json(`(() => {
    const tournament = { ...${tournament('boys-wrestling')}, files: [] };
    const view = { year: '', event: '113' };
    const changes = [];
    const built = buildYearView(tournament, tournament.history, view, (change, options) => changes.push([change, options]));
    const card = built.element.children[0];
    const bar = card.children[1];
    const summary = () => {
      const banner = card.children[0];
      const select = find(built.element, byId('sport-years-pick'));
      return { banner: [textOf(find(banner, byClass('eyebrow'))), textOf(find(banner, node => node.tag === 'h2'))],
        caption: [textOf(find(bar, node => node.tag === 'label')), find(bar, node => node.tag === 'label').htmlFor],
        select: [select.value, select.children.map(option => option.value)],
        arrows: ['sport-years-back', 'sport-years-next'].map(id => find(built.element, byId(id)))
          .map(arrow => [arrow.type, arrow.attributes['aria-label'], arrow.attributes['aria-disabled'] ?? null]),
        date: [textOf(find(bar, byClass('sport-years-date'))), find(bar, byClass('sport-years-date')).hidden],
        heading: textOf(find(built.element, byId('sport-winners-title'))), meta: textOf(find(built.element, byClass('doc-meta'))),
        cards: findAll(built.element, byClass('sport-winner')).map(item => [item.children[0].children[0].text,
          item.children[0].children[0].href, item.children[0].children[0].id, item.attributes['aria-current'] ?? null]),
        status: textOf(find(built.element, byId('sport-years-status'))), sameBar: card.children[1] === bar, linksHidden: built.element.children[1].hidden };
    };
    const latest = summary();
    find(built.element, byId('sport-years-back')).listeners.click();
    view.year = '2018';
    built.show(true);
    return { id: built.element.id, className: built.element.className, latest, oldest: summary(), changes, pick: built.pick.id };
  })()`);
  assert.deepEqual([result.id, result.className, result.pick], ['sport-years', 'sport-lead sport-years', 'sport-years-pick']);
  const { latest, oldest } = result;
  assert.deepEqual(latest.banner, ['2026 champion', 'Howell']);
  assert.deepEqual(latest.caption, ['Year', 'sport-years-pick']);
  assert.deepEqual(latest.select, ['2026', ['2026', '2025', '2024', '2023', '2020', '2019', '2018']]);
  assert.deepEqual(latest.arrows, [['button', 'Show 2025', null], ['button', 'Show newer year', 'true']]);
  assert.deepEqual(latest.date, ['', true], 'no date entered, no date line');
  assert.equal(latest.heading, '2026 individual champions');
  assert.equal(latest.meta, 'Most titles: Saint John Vianney, Jackson Township, Rumson-Fair Haven Regional and Howell, 2 each.');
  assert.equal(latest.cards.length, 14);
  assert.deepEqual(latest.cards[0], ['106', 'sport.html?sport=boys-wrestling&event=106', 'sport-winner-106', null]);
  assert.deepEqual(latest.cards[1], ['113', 'sport.html?sport=boys-wrestling&event=113', 'sport-winner-113', 'true'], 'the weight in view below is marked');
  assert.equal(latest.linksHidden, true, 'no bracket, video or coverage entered');
  assert.deepEqual(result.changes, [[{ year: '2025' }, { announce: 'years' }]]);
  assert.deepEqual(oldest.banner, ['2018 champion', 'Saint John Vianney']);
  assert.deepEqual(oldest.arrows, [['button', 'Show older year', 'true'], ['button', 'Show 2019', null]]);
  assert.equal(oldest.heading, '2018 individual champions');
  assert.equal(oldest.status, '2018: Saint John Vianney.');
  assert.equal(oldest.sameBar, true, 'the banner is swapped beside the same bar, so the keyboard stays put');
  assert.equal(oldest.cards[0][1], 'sport.html?sport=boys-wrestling&year=2018&event=106');
  // A meet with dates entered shows the date in the bar; a year with no team title leads with its champions.
  const swim = json(`(() => {
    const tournament = { ...${tournament('boys-swimming')}, files: [] };
    const built = buildYearView(tournament, tournament.history, { year: '', event: '' }, () => {});
    return [textOf(find(built.element, byClass('sport-years-date'))), textOf(find(built.element, byId('sport-winners-title'))),
      findAll(built.element, byClass('sport-winner')).length];
  })()`);
  assert.deepEqual(swim, ['February 7, 2026', '2026 event winners', 11]);
  const banner = json(`textOf(buildChampionBanner({ honors: 'individuals' }, [], { season: '2019', individuals: [['106', 'A', 'howell'], ['113', 'B', 'wall']] }))`);
  assert.equal(banner, '20192 individual champions');
});

test('Champions by weight lists every weight at first, then one weight year by year with the year in view marked', () => {
  at('https://example.org/sport.html?sport=boys-wrestling');
  const result = json(`(() => {
    const tournament = ${tournament('boys-wrestling')};
    const view = { year: '2019', event: '' };
    const changes = [];
    const built = buildByEvent(tournament, tournament.history, view, (change, options) => changes.push([change, options]));
    const summary = () => ({ heading: textOf(find(built.element, byId('sport-events-title'))), meta: textOf(find(built.element, byClass('doc-meta'))),
      select: [find(built.element, byId('sport-events-pick')).value,
        find(built.element, byId('sport-events-pick')).children.slice(0, 3).map(option => [option.value, option.text])],
      arrows: ['sport-events-back', 'sport-events-next'].map(id => find(built.element, byId(id)))
        .map(arrow => [arrow.attributes['aria-label'], arrow.attributes['aria-disabled'] ?? null]),
      body: find(built.element, byClass('sport-events-body')).children.map(part => part.className),
      lists: findAll(built.element, node => node.tag === 'h3').map(textOf),
      cards: findAll(built.element, byClass('sport-winner')).map(item => [item.children[0].children[0].text,
        item.children[0].children[0].href, item.children[0].children[0].dataset.viewYear, item.attributes['aria-current'] ?? null]),
      status: textOf(find(built.element, byId('sport-events-status'))) });
    const every = summary();
    find(built.element, byId('sport-events-next')).listeners.click();
    view.event = '106';
    built.show(true);
    return { id: built.element.id, every, one: summary(), changes };
  })()`);
  const { every, one } = result;
  assert.equal(result.id, 'sport-events');
  assert.equal(every.heading, 'Champions by weight');
  assert.equal(every.meta, '98 titles in 7 tournaments, 2018 to 2026.');
  assert.deepEqual(every.select, ['', [['', 'All weights'], ['106', '106'], ['113', '113']]]);
  assert.deepEqual(every.arrows, [['Show previous weight', 'true'], ['Show 106', null]]);
  assert.deepEqual(every.body, ['sport-individual-columns']);
  assert.deepEqual(every.lists, ['Titles by school', 'More than one title']);
  assert.deepEqual(result.changes, [[{ event: '106' }, { announce: 'events' }]]);
  assert.equal(one.meta, '7 champions, 2018 to 2026.');
  assert.deepEqual(one.arrows, [['Show all weights', null], ['Show 113', null]]);
  assert.deepEqual(one.cards.map(([season]) => season), ['2026', '2025', '2024', '2023', '2020', '2019', '2018']);
  assert.deepEqual(one.cards.find(([season]) => season === '2019'), ['2019', 'sport.html?sport=boys-wrestling&year=2019&event=106', '2019', 'true'],
    'the year in view above is marked');
  assert.equal(one.cards.filter(card => card[3]).length, 1);
  assert.equal(one.status, '106: 7 champions, 2018 to 2026.');
  // An event with a meet record names it; a relay's record names its school, not its four swimmers.
  const swim = (slug, event) => json(`(() => {
    const tournament = ${tournament(slug)};
    const built = buildByEvent(tournament, tournament.history, { year: '', event: ${JSON.stringify(event)} }, () => {});
    return [textOf(find(built.element, byClass('sport-events-record'))), textOf(find(built.element, byClass('doc-meta')))];
  })()`);
  assert.deepEqual(swim('boys-swimming', '200 Medley Relay'), ['Meet record: 1:36.05, C.B.A., 2025.', '4 winners, 2023 to 2026.']);
  assert.deepEqual(swim('boys-swimming', '50 Freestyle'), ['Meet record: 21.17, Luke Condon, C.B.A., 2023.', '4 winners, 2023 to 2026.']);
  assert.deepEqual(swim('girls-swimming', ''), ['', '4 tournaments, 2023 to 2026.'], 'a list kept incomplete gives no count');
  assert.equal(swim('girls-swimming', '50 Freestyle')[1], 'Known winners, 2023 to 2025.', 'the years a winner is known');
});

test('golf (singleEvent) has no event picker: just its individual champions; cross country keeps its picker', () => {
  at('https://example.org/sport.html?sport=boys-golf');
  const result = json(`(() => {
    const tournament = ${tournament('boys-golf')};
    const built = buildByEvent(tournament, tournament.history, { year: '', event: 'Individual champion' }, () => {});
    return [textOf(find(built.element, byId('sport-events-title'))), Boolean(find(built.element, byId('sport-events-pick'))),
      findAll(built.element, node => node.tag === 'h3').map(textOf), textOf(find(built.element, byClass('sport-team')))];
  })()`);
  assert.equal(result[0], 'Individual champions');
  assert.equal(result[1], false);
  assert.deepEqual(result[2], ['Titles by school', 'More than one title']);
  assert.match(result[3], /2 titles: 2021, 2022$/);
  at('https://example.org/sport.html?sport=cross-country');
  const xc = json(`(() => {
    const tournament = ${tournament('cross-country')};
    const built = buildByEvent(tournament, tournament.history, { year: '', event: '' }, () => {});
    return [textOf(find(built.element, byId('sport-events-title'))), Boolean(find(built.element, byId('sport-events-pick')))];
  })()`);
  assert.deepEqual(xc, ['Champions by event', true]);
});

test('a track event listed before its winner is entered says so, and is not counted for any school', () => {
  at('https://example.org/sport.html?sport=track');
  const result = json(`(() => {
    const card = sportWinnerCard(['100 Meter Dash', '', ''], { label: '100 Meter Dash', hidden: '', href: '#', data: ['viewEvent', 'x'], id: 'x' });
    const summary = sportEventSummary({ bySchool: 'Wins by school', repeat: 'More than one win', titles: 'wins' },
      [{ season: '2026', event: '100 Meter Dash', name: '', school: '' }]);
    return [textOf(find(card, byClass('is-pending'))), textOf(summary)];
  })()`);
  assert.equal(result[0], 'Winner not entered yet');
  assert.equal(result[1], 'Wins by schoolNone yet.More than one winNone yet.');
});

test('in Past champions, a year with individual champions links to that year on the page', () => {
  const rows = json(`(() => {
    const tournament = ${tournament('boys-wrestling')};
    const section = buildHistory(tournament, tournament.history, () => {}, {}, year => 'sport.html?sport=boys-wrestling&year=' + year);
    const table = find(section, node => node.tag === 'table');
    return table.children[1].children.slice(0, 6).map(row => {
      const season = row.children[0].children[0];
      const see = find(row, byClass('sport-link-button'));
      return [season ? [season.tag, season.className, season.href, season.id, season.dataset.viewYear, season.attributes['aria-label']] : textOf(row.children[0]),
        see ? [see.tag, textOf(see), see.href, see.id, see.dataset.viewYear] : null];
    });
  })()`);
  assert.deepEqual(rows[0], [['a', 'sport-year-button', 'sport.html?sport=boys-wrestling&year=2026', 'sport-history-year-2026', '2026', '2026 individual champions'],
    ['a', 'See the 14 champions', 'sport.html?sport=boys-wrestling&year=2026', 'sport-history-see-2026', '2026']]);
  assert.deepEqual(rows[4], ['2022', null], 'a dual-meet final has no individual champions');
  assert.deepEqual(rows[5], ['2021', null], 'a year not held');
  const source = read('js/sport-page.js');
  assert.match(source, /buildHistory\(active, rows, open, searches\.get\(active\.key\), yearHref\)/);
  // A jump (a card's label, a year in Past champions) adds an address, so Back returns to the link; a step replaces it.
  assert.match(source, /window\.history\.pushState\(\{\}, '', sportViewHref\(view\)\)/);
  assert.match(source, /else window\.history\.replaceState\(window\.history\.state, '', sportViewHref\(view\)\);/);
  assert.match(source, /go\('viewYear' in link\.dataset \? \{ year: link\.dataset\.viewYear \} : \{ event: link\.dataset\.viewEvent \}, \{ push: true, from: link\.id \}\)/);
  assert.match(source, /addEventListener\('popstate', event => \{/);
});

test('lists on the tournament pages are joined by 1px steel lines, never a border on one side', () => {
  const css = read('css/sport-page.css');
  assert.doesNotMatch(css, /li \+ li \{[^}]*border-(top|bottom)/);
  for (const list of ['sport-team', 'sport-count-list', 'sport-timetable']) {
    assert.match(css, new RegExp('\\.' + list + ' \\{[^}]*gap: 1px;[^}]*background: var\\(--steel\\)'), list);
  }
  assert.match(css, /\.sport-winner\.is-current \.sport-scorebug-status \{ background: var\(--navy\); color: white; \}/, 'navy means the one in view');
  assert.match(css, /\.sport-step\[aria-disabled="true"\] \{ color: var\(--steel\); cursor: default; \}/);
});
