// Writes sitemap.xml, the list of pages for search engines, from the school and sport data. docs/search-and-previews.md
// has the steps.
//   node tools/update-sitemap.mjs                        after a school, sport or tournament is added or removed
//   node tools/update-sitemap.mjs https://new-address/   also changes the site's address in every page
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = resolve(import.meta.dirname, '..');
const read = file => readFileSync(join(root, file), 'utf8');

export function siteAddress() {
  return read('js/page-tags.js').match(/const shoreSiteAddress = '([^']+)';/)[1];
}

// A public address: https, a folder or a whole host, ending in a slash.
export function checkAddress(text) {
  const url = new URL(text);
  if (url.protocol !== 'https:' || url.search || url.hash || !url.pathname.endsWith('/') || url.href !== text) {
    throw new Error('Use a full address such as https://example.com/ (https, lowercase, ending in a slash).');
  }
  return url.href;
}

// Every page search engines should list: the main pages, each school, and each sport's tournaments.
export function sitemapPages() {
  const context = vm.createContext({ URL, URLSearchParams });
  for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'js/resource-lists.js', 'data/sport-pages.js',
    'js/sport-page.js']) vm.runInContext(read(file), context);
  const main = ['', 'schools.html', 'calendar.html', 'tournaments.html', 'divisions.html', 'resources.html', 'subscribe.html'];
  const schools = vm.runInContext('Object.keys(shoreSchools)', context).map(slug => 'school.html?school=' + slug);
  const sports = vm.runInContext(`(() => {
    const lists = shoreConferenceResources.divisionLists, records = shorePublicResources.tournaments;
    const slugs = new Set([...tournamentTileGroups(lists, records, shoreSportPages).flatMap(group => group.tiles.map(tile => tile.slug)),
      ...Object.keys(shoreSportPages)]);
    return [...slugs].flatMap(slug => {
      const sport = sportPageFor(slug, lists, records, shoreSportPages);
      return sport.tournaments.map(tournament => sportPageAddress(sport, tournament));
    });
  })()`, context);
  return [...main, ...schools, ...sports];
}

// A page's text with the site's address changed. 404.html is shown at any wrong address, so its links also carry the
// address's folder ("/shore-conference-site/", or "/" on a domain of its own).
export function withAddress(text, before, address, file = '') {
  const changed = text.replaceAll(before, address);
  if (file !== '404.html') return changed;
  return changed.replace(/\b(href|src)="(\/[^/"][^"]*|\/)"/g, (link, name, path) => {
    const folder = new URL(before).pathname;
    return path.startsWith(folder) ? name + '="' + new URL(address).pathname + path.slice(folder.length) + '"' : link;
  });
}

export function sitemapText(address, pages) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!-- Written by tools/update-sitemap.mjs. Do not edit by hand. -->\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + pages.map(page => '  <url><loc>' + (address + page).replaceAll('&', '&amp;') + '</loc></url>\n').join('') + '</urlset>\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const before = siteAddress();
  const address = process.argv[2] ? checkAddress(process.argv[2]) : before;
  if (address !== before) {
    for (const file of ['js/page-tags.js', ...readdirSync(root).filter(name => name.endsWith('.html'))]) {
      const text = read(file), changed = withAddress(text, before, address, file);
      if (changed !== text) writeFileSync(join(root, file), changed);
    }
  }
  const pages = sitemapPages();
  writeFileSync(join(root, 'sitemap.xml'), sitemapText(address, pages));
  console.log('sitemap.xml lists ' + pages.length + ' pages at ' + address);
}
