// Exports the checked-in school and division lists for manual NJ.com link review. Run with Node from any directory.
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({});
for (const file of ['data/school-directory.js', 'data/conference-resources.js', 'data/njcom-mappings.js']) {
  vm.runInContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context);
}
const { schools, lists, pilot } = vm.runInContext(
  '({ schools: shoreSchools, lists: shoreConferenceResources.divisionLists, pilot: njcomPilotMappings })', context);
const candidates = {
  'red-bank-regional': 'little-silver-red-bank-regional',
  'ocean-township': 'oakhurst-ocean-township',
  'donovan-catholic': 'toms-river-donovan-catholic',
  'shore-regional': 'w-long-branch-shore',
};
const base = 'https://highschoolsports.nj.com/school/';
const rows = [['school_id', 'school_name', 'sport', 'genders_as_listed', 'season', 'academic_year_start',
  'school_entry_as_listed', 'local_source', 'njcom_status', 'njcom_url', 'checked_on']];
for (const [id, school] of Object.entries(schools)) {
  const home = pilot.schools.find(row => row.school_id === id);
  const slug = home?.njcom_slug ?? candidates[id];
  rows.push([id, school.name, '', '', '', '', '', 'data/school-directory.js',
    home?.verification_status ?? (slug ? 'candidate' : 'missing'), slug ? base + slug : '', home?.checked_on ?? '']);

  const reviewed = pilot.offerings.filter(row => row.school_id === id).map(row => {
    const sport = pilot.sports.find(s => s.sport_key === row.sport_key);
    const start = row.academic_year_start;
    const url = row.url_override ?? base + slug + '/' + sport.njcom_slug + '/season/' + start + '-' + (start + 1);
    return { row, sport, url, start };
  });
  const listed = new Set();
  for (const list of lists) {
    const entry = Object.values(list.divisions).flat().find(member => member.split('/').includes(id) ||
      member.replace(/^\(|\)$/g, '') === school.name);
    if (!entry) continue;
    const start = list.year - (list.season === 'Spring' ? 1 : 0);
    const match = reviewed.find(item => item.start === start && list.sports.includes(item.sport.sport) &&
      list.genders.length === 1 && list.genders[0] === item.sport.gender);
    if (match) listed.add(match);
    rows.push([id, school.name, list.sports.join(' / '), list.genders.join(' / '), list.season, start,
      entry, list.url, match?.row.verification_status ?? 'missing', match?.url ?? '', match?.row.checked_on ?? '']);
  }
  // A verified season may predate the conference's division sheets.
  for (const item of reviewed.filter(item => !listed.has(item))) {
    rows.push([id, school.name, item.sport.sport, item.sport.gender, item.sport.season, item.start,
      id, 'data/njcom-mappings.js', item.row.verification_status, item.url, item.row.checked_on]);
  }
}
const csvCell = value => /[",\n]/.test(String(value)) ? '"' + String(value).replaceAll('"', '""') + '"' : String(value);
writeFileSync(new URL('../data/njcom-mapping-inventory.csv', import.meta.url),
  rows.map(row => row.map(csvCell).join(',')).join('\n') + '\n');
