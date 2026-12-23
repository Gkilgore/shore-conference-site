// Tests what search engines and link previews read: every page's title and description, and the ones scripts set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
// Staff pages, the two forwarding pages and the error page stay out of search.
const publicPages = readdirSync(root).filter(name => name.endsWith('.html')
  && !/http-equiv="refresh"|name="robots" content="noindex"/.test(read(name)));
// Pages whose title, description and address depend on what they are showing.
const templates = ['archive.html', 'document.html', 'school.html', 'sport.html', 'tournament.html'];
const fixedPages = publicPages.filter(name => !templates.includes(name));
const one = (page, pattern) => {
  const found = [...read(page).matchAll(pattern)];
  assert.equal(found.length, 1, page + ' has one ' + pattern);
  return found[0][1];
};

const sandbox = vm.createContext({ URL, URLSearchParams });
for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'js/resource-lists.js', 'data/sport-pages.js',
  'js/sport-edits.js', 'js/sport-season.js', 'js/sport-years.js', 'js/sport-page.js']) vm.runInContext(read(file), sandbox);
const run = code => vm.runInContext(code, sandbox);
const sportCode = slug => `sportPageFor('${slug}', shoreConferenceResources.divisionLists, shorePublicResources.tournaments, shoreSportPages)`;

test('every public page has its own title and a description of a useful length', () => {
  assert.equal(publicPages.length, 12);
  const titles = publicPages.map(page => one(page, /<title>(.*?)<\/title>/g));
  const descriptions = publicPages.map(page => one(page, /<meta name="description" content="([^"]*)">/g));
  assert.equal(new Set(descriptions).size, descriptions.length);
  // sport.html starts with a placeholder title until its script knows the sport.
  assert.equal(new Set(titles).size, titles.length);
  for (const text of descriptions) assert.ok(text.length > 50 && text.length < 170, text);
});

test('a page with a script-set description loads the shared function first', () => {
  for (const page of templates) {
    const html = read(page);
    const script = { 'archive.html': 'archive', 'document.html': 'document', 'school.html': 'school', 'sport.html': 'sport-page',
      'tournament.html': 'tournament-public' }[page];
    assert.ok(html.indexOf('js/page-tags.js') > 0, page);
    assert.ok(html.indexOf('js/page-tags.js') < html.indexOf('js/' + script + '.js"'), page);
  }
});

test('a sport page describes its own tournament, its years and the year in view', () => {
  assert.equal(run(`sportPageDescription(${sportCode('boys-soccer')}, ${sportCode('boys-soccer')}.tournaments[0])`),
    'Shore Conference Tournament, Boys Soccer: past champions and results from 1984 to 2026. Shore Conference high school sports in New Jersey.');
  assert.match(run(`sportPageDescription(${sportCode('boys-wrestling')}, ${sportCode('boys-wrestling')}.tournaments[0], '2019')`),
    /, Boys Wrestling: 2019 champions and results\. /);
  assert.equal(run(`sportPageDescription(${sportCode('bowling')}, ${sportCode('bowling')}.tournaments[0])`),
    'Shore Conference Tournament, Bowling. Shore Conference high school sports in New Jersey.');
});

test('pages with one address name it, and shared templates leave it to their script', () => {
  const address = read('js/page-tags.js').match(/const shoreSiteAddress = '(https:\/\/[^']+\/)';/)[1];
  for (const page of fixedPages) {
    assert.equal(one(page, /<link rel="canonical" href="([^"]*)">/g), address + (page === 'index.html' ? '' : page));
  }
  // A fixed address here would tell search engines that all 48 schools, or all the sports, are one page.
  for (const page of templates) assert.doesNotMatch(read(page), /rel="canonical"/, page);
});

test('a sport view points to its own tournament page, and only an older year of champions stands alone', () => {
  const address = (slug, index, ...rest) => run(`(() => { const sport = ${sportCode(slug)};
    return sportPageAddress(sport, sport.tournaments[${index}], ...${JSON.stringify(rest)}); })()`);
  assert.equal(address('boys-soccer', 0), 'sport.html?sport=boys-soccer');
  assert.equal(address('boys-soccer', 1), 'sport.html?sport=boys-soccer&tournament=coaches-cup');
  assert.equal(address('boys-wrestling', 0, '2026', ['2026', '2025']), 'sport.html?sport=boys-wrestling');
  assert.equal(address('boys-wrestling', 0, '2025', ['2026', '2025']), 'sport.html?sport=boys-wrestling&year=2025');
});

test('the shared functions change a tag that is there and add one that is not', () => {
  const tags = [];
  const box = vm.createContext({ document: {
    createElement: tag => ({ tag, setAttribute(name, value) { this[name] = value; } }),
    head: { appendChild(element) { tags.push(element); return element; },
      querySelector: selector => tags.find(item => selector.includes(item.rel ?? item.name)) ?? null },
  } });
  vm.runInContext(read('js/page-tags.js'), box);
  vm.runInContext("setPageDescription('One'); setPageDescription('Two'); setPageAddress('school.html?school=marlboro')", box);
  assert.deepEqual(tags.map(tag => tag.content ?? tag.href),
    ['Two', vm.runInContext('shoreSiteAddress', box) + 'school.html?school=marlboro']);
});

// Runs the school page for an address whose school is not in the directory; load answers for Supabase.
async function hiddenSchoolPage(search, load) {
  let hidden = false;
  const element = { hidden: false, textContent: '', replaceChildren() {} };
  const box = vm.createContext({ URL, URLSearchParams, AbortSignal, location: { search, hostname: 'example.github.io' }, shoreSchools: {},
    shoreSupabase: { url: 'https://example.test' }, fetch: load,
    document: { getElementById: () => element, querySelector: () => null },
    hidePageFromSearch() { hidden = true; } });
  vm.runInContext(read('js/school.js'), box);
  await new Promise(resolve => setTimeout(resolve, 10));
  return hidden;
}

test('a school that does not exist stays out of search, but one that failed to load does not', async () => {
  assert.equal(await hiddenSchoolPage('?school=nope', async () => ({ ok: true, json: async () => [] })), true);
  assert.equal(await hiddenSchoolPage('?school=nope', async () => ({ ok: false, status: 503 })), false);
  assert.equal(await hiddenSchoolPage('?school=nope', async () => { throw new TypeError('Failed to fetch'); }), false);
  assert.equal(await hiddenSchoolPage('?school=nope&sample=1', async () => ({ ok: false })), true);
});

test('every public page has a link preview that matches its description and uses a real image', () => {
  const address = read('js/page-tags.js').match(/const shoreSiteAddress = '(https:\/\/[^']+\/)';/)[1];
  for (const page of publicPages) {
    const og = name => one(page, new RegExp('<meta property="og:' + name + '" content="([^"]*)">', 'g'));
    assert.equal(og('description'), one(page, /<meta name="description" content="([^"]*)">/g), page);
    const image = og('image');
    assert.ok(image.startsWith(address), page);
    const png = readFileSync(new URL(image.slice(address.length), root));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)].map(String), [og('image:width'), og('image:height')]);
    if (fixedPages.includes(page)) {
      assert.equal(og('title') + ' | The Shore Conference', one(page, /<title>(.*?)<\/title>/g));
      assert.equal(og('url'), one(page, /<link rel="canonical" href="([^"]*)">/g));
    } else {
      // One title or address here would stand for every school or sport.
      assert.doesNotMatch(read(page), /og:(title|url)"/, page);
    }
  }
});

test('Home names the conference and the site for search engines', () => {
  const data = JSON.parse(one('index.html', /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g));
  const [conference, site] = data['@graph'];
  assert.equal(conference['@type'], 'SportsOrganization');
  assert.equal(site['@type'], 'WebSite');
  const home = one('index.html', /<link rel="canonical" href="([^"]*)">/g);
  assert.equal(conference.url, home);
  assert.equal(site.url, home);
  assert.equal(site.publisher['@id'], conference['@id']);
});

test('the sample view of Home and Calendar stays out of search; the real one does not', async () => {
  for (const page of ['index.html', 'calendar.html']) {
    const html = read(page);
    assert.ok(html.indexOf('js/page-tags.js') > 0 && html.indexOf('js/page-tags.js') < html.indexOf('js/conference.js'), page);
  }
  for (const [search, expected] of [['?sample=1', true], ['', false]]) {
    let hidden = false;
    const box = vm.createContext({ URL, URLSearchParams, AbortSignal, location: { search }, shoreSupabase: { url: 'https://example.test' },
      sampleSchools: {}, sampleGames: [], document: { getElementById: id => id === 'upcoming' || id === 'public-schedule-status' || id === 'calendar'
        ? { textContent: '' } : null },
      fetch: async () => ({ ok: false }), loadPublicCalendar: async () => { throw new Error('down'); },
      hidePageFromSearch() { hidden = true; } });
    vm.runInContext(read('js/conference.js'), box);
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(hidden, expected, search);
  }
});
