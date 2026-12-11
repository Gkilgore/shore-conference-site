// Run from any folder: node tools/njcom-brackets.mjs . (writes brackets/ and brackets.json there).
// Reads NJ.com's bracket list for each tournament sport and season, caches it under brackets/, and writes
// brackets.json: { sportPage: { season: [[id, name], ...] } } with every Shore-related bracket NJ.com lists.
import fs from 'node:fs';
import vm from 'node:vm';
const site = process.argv[2];
const c = {}; vm.createContext(c);
vm.runInContext(fs.readFileSync(site + '/data/sport-pages.js', 'utf8') + ';this.p=shoreSportPages', c);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const slugs = { 'boys-basketball': 'boysbasketball', 'girls-basketball': 'girlsbasketball', 'boys-wrestling': 'wrestling',
  'girls-wrestling': 'girlswrestling', 'boys-swimming': 'boysswimming', 'girls-swimming': 'girlsswimming',
  'ice-hockey': 'boysicehockey', 'girls-volleyball': 'girlsvolleyball', 'girls-soccer': 'girlssoccer',
  'boys-soccer': 'boyssoccer', 'field-hockey': 'fieldhockey' };
const wait = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync('brackets', { recursive: true });
async function index(sport, season) {
  const file = `brackets/${sport}-${season}.html`;
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  for (let i = 0; i < 10; i++) {
    try {
      await wait(1500);
      const r = await fetch(`https://highschoolsports.nj.com/${sport}/brackets/season/${season}`, { headers: { 'User-Agent': UA } });
      if (r.status === 200 || r.status === 404) {
        const html = r.status === 200 ? await r.text() : '';
        fs.writeFileSync(file, html);
        return html;
      }
      if (r.status === 429) { console.log('  rate limited; waiting 90s'); await wait(90000); continue; }
    } catch {}
    await wait(3000);
  }
  return null;
}
const out = {};
for (const [page, sport] of Object.entries(slugs)) {
  const info = c.p[page];
  const fall = info.season === 'Fall';
  const seasons = [...new Set(info.tournaments.flatMap(t => t.history.map(h => Number(h.season))))].sort((a, b) => b - a);
  out[page] = {};
  let empty = 0;
  for (const s of seasons) {
    const njSeason = fall ? `${s}-${s + 1}` : `${s - 1}-${s}`;
    const html = await index(sport, njSeason);
    if (html === null) { console.log(page, njSeason, 'FAILED'); continue; }
    const found = [...html.matchAll(new RegExp(`href="/${sport}/brackets/season/${njSeason}/(\\d+)"[^>]*>([^<]+)`, 'g'))]
      .map(m => [m[1], m[2].replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').trim()])
      .filter(([, name]) => /shore|cup/i.test(name));
    out[page][s] = found;
    console.log(page, njSeason, found.map(f => f.join(' ')).join(' | ') || '-');
    empty = found.length ? 0 : empty + 1;
    if (empty >= 3) break; // NJ.com's bracket archive doesn't go back further
  }
}
fs.writeFileSync('brackets.json', JSON.stringify(out, null, 1));
