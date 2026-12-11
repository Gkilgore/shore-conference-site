// Checks school coverage, evidence for public links, and how the offline inventory keeps combined division entries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseCsv } from '../tools/sheets.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const schools = vm.runInNewContext(read('data/school-directory.js') + ';Object.keys(shoreSchools)');
const pilot = vm.runInNewContext(read('data/njcom-mappings.js') + ';njcomPilotMappings');
const inventory = parseCsv(read('data/njcom-mapping-inventory.csv'));

test('each member school has a homepage review row and candidates stay out of the public pilot', () => {
  assert.deepEqual(inventory.filter(row => !row.sport).map(row => row.school_id).sort(), [...schools].sort());
  for (const row of inventory.filter(row => !row.sport)) {
    const school = pilot.schools.find(s => s.school_id === row.school_id);
    if (row.njcom_status === 'verified') assert.equal(row.njcom_url, 'https://highschoolsports.nj.com/school/' + school.njcom_slug);
    else assert.ok(!school?.enabled);
  }
});

test('every enabled team season corresponds to a checked destination for its school, gender, sport and year', () => {
  for (const offering of pilot.offerings.filter(row => row.enabled && row.offered)) {
    const school = pilot.schools.find(row => row.school_id === offering.school_id);
    const sport = pilot.sports.find(row => row.sport_key === offering.sport_key);
    const year = offering.academic_year_start;
    const expected = offering.url_override ??
      'https://highschoolsports.nj.com/school/' + school.njcom_slug + '/' + sport.njcom_slug + '/season/' + year + '-' + (year + 1);
    assert.ok(inventory.some(row => row.school_id === school.school_id && row.sport === sport.sport &&
      row.genders_as_listed === sport.gender && Number(row.academic_year_start) === year &&
      row.njcom_status === 'verified' && row.njcom_url === expected && row.checked_on === offering.checked_on));
  }
});

test('ambiguous, combined and multi-gender division entries keep their original context during review', () => {
  for (const slug of ['brick-township', 'brick-memorial']) {
    assert.ok(inventory.some(row => row.school_id === slug && row.sport === 'Ice Hockey' &&
      row.school_entry_as_listed === 'brick-township/brick-memorial' && row.genders_as_listed === 'Boys / Coed' &&
      row.njcom_status === 'missing' && !row.njcom_url));
  }
  assert.ok(inventory.some(row => row.school_id === 'ocean-academy' && row.school_entry_as_listed === '(Ocean Academy)'));
});
