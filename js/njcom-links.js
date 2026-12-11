// Builds checked NJ.com destinations for visitors and staff, and reads one school's public link settings.
const njcomSchoolBase = 'https://highschoolsports.nj.com/school/';
const njcomSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function njcomValidSlug(value) {
  return typeof value === 'string' && value.length <= 120 && !/\s/.test(value) && njcomSlugPattern.test(value);
}

function njcomAcademicYear(date = new Date()) {
  let iso = date;
  if (typeof date !== 'string') {
    if (!date || typeof date.getFullYear !== 'function' || !Number.isFinite(date.getTime())) return null;
    iso = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-');
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(iso)) return null;
  return seasonYear('Fall', iso);
}

// Check the raw segments first. URL parsing alone normalizes credentials, explicit ports and relative path segments.
function njcomSafeUrl(value, kind) {
  if (typeof value !== 'string' || !value.startsWith(njcomSchoolBase) || /\s/.test(value)) return null;
  const segments = value.slice(njcomSchoolBase.length).split('/');
  if (!njcomValidSlug(segments[0])) return null;
  if (kind === 'school') return segments.length === 1 ? value : null;
  if (kind !== 'sport' || segments.length !== 4 || !njcomValidSlug(segments[1]) || segments[2] !== 'season') return null;
  const years = /^(\d{4})-(\d{4})$/.exec(segments[3]);
  return years && Number(years[1]) >= 2000 && Number(years[1]) <= 2200 && Number(years[2]) === Number(years[1]) + 1
    ? value : null;
}

function njcomSchoolUrl(school) {
  if (school?.enabled !== true || school.verification_status !== 'verified') return null;
  if (school.homepage_override) return njcomSafeUrl(school.homepage_override, 'school');
  return njcomValidSlug(school.njcom_slug) ? njcomSchoolBase + school.njcom_slug : null;
}

function njcomSportUrl(school, sport, offering, year) {
  const home = njcomSchoolUrl(school);
  if (!home || !Number.isInteger(year) || year < 2000 || year > 2200 || offering?.academic_year_start !== year ||
    offering.school_id !== school.school_id || offering.sport_key !== sport?.sport_key || !offering.offered ||
    offering.enabled !== true || offering.verification_status !== 'verified' || sport?.enabled !== true) return null;
  const season = '/season/' + year + '-' + (year + 1);
  // A checked co-op override may point to the host school even when there is no common sport slug.
  if (offering.url_override) {
    const url = njcomSafeUrl(offering.url_override, 'sport');
    return url?.endsWith(season) ? url : null;
  }
  if (sport.verification_status !== 'verified' || !njcomValidSlug(sport.njcom_slug)) return null;
  return home + '/' + sport.njcom_slug + season;
}

function njcomCoverageLink(school, sport, offering, year) {
  const home = njcomSchoolUrl(school);
  if (!home || !offering?.offered || offering.enabled !== true || offering.school_id !== school.school_id ||
    !sport || sport.enabled !== true || offering.sport_key !== sport.sport_key) return null;
  const url = njcomSportUrl(school, sport, offering, year);
  return url ? { url, label: 'View on NJ.com' } : { url: home, label: 'NJ.com school coverage' };
}

function njcomPilotForSchool(schoolSlug) {
  const { schools, sports, offerings } = njcomPilotMappings;
  const local = offerings.filter(row => row.school_id === schoolSlug);
  const keys = new Set(local.map(row => row.sport_key));
  return { school: schools.find(row => row.school_id === schoolSlug) ?? null,
    sports: sports.filter(row => keys.has(row.sport_key)), offerings: local };
}

async function loadNjcomMappings(schoolSlug, { sample = false } = {}) {
  if (sample || typeof shoreSupabase === 'undefined' || !shoreSupabase.url) return njcomPilotForSchool(schoolSlug);
  const empty = { school: null, sports: [], offerings: [] };
  const endpoint = new URL('/rest/v1/njcom_school_links', shoreSupabase.url);
  endpoint.searchParams.set('school_id', 'eq.' + schoolSlug);
  endpoint.searchParams.set('select', 'school_id,njcom_slug,homepage_override,enabled,verification_status,' +
    'offerings:njcom_school_sports(school_id,sport_key,academic_year_start,offered,url_override,enabled,verification_status,' +
    'sport_mapping:njcom_sport_links(sport_key,sport,gender,season,njcom_slug,enabled,verification_status))');
  try {
    const key = shoreSupabase.publishableKey;
    const response = await fetch(endpoint, { headers: key ? { apikey: key, Authorization: 'Bearer ' + key } : {},
      cache: 'no-store', signal: AbortSignal.timeout(8000) });
    // Before the migration the site can show the checked pilot. Once installed, an empty result or disabled
    // record is the office's decision. Never restore a removed link on a permission or connection error.
    if (response.status === 404 && (await response.json()).code === 'PGRST205') return njcomPilotForSchool(schoolSlug);
    if (!response.ok) return empty;
    const [school] = await response.json();
    if (!school || school.school_id !== schoolSlug) return empty;
    const sports = new Map();
    const offerings = [];
    for (const { sport_mapping, ...row } of school.offerings) {
      if (row.school_id !== schoolSlug || sport_mapping?.sport_key !== row.sport_key) continue;
      sports.set(row.sport_key, sport_mapping);
      offerings.push(row);
    }
    return { school, sports: [...sports.values()], offerings };
  } catch {
    return empty;
  }
}
