// Resolve sidebar destinations against the signed-in person's verified assignments.
const staffRoleOrder = { site_admin: 0, conference_office: 1, ad: 2 };

const staffAccessKey = access => access.role + ':' + (access.school_id ?? '');

function staffAccessLabel(access) {
  if (access.role === 'site_admin') return 'Site admin';
  if (access.role === 'conference_office') return 'Conference admin';
  if (access.role === 'scheduler') return 'Conference scheduling';
  return (access.schools?.name || access.school_id || 'School') + ' AD';
}

// The person's access rows that the dashboard knows, highest first (site admin, conference admin, AD by school).
function orderStaffAccess(rows) {
  return (Array.isArray(rows) ? rows : rows ? [rows] : [])
    .filter(access => Object.hasOwn(staffRoleOrder, access?.role))
    .sort((a, b) => staffRoleOrder[a.role] - staffRoleOrder[b.role] || staffAccessLabel(a).localeCompare(staffAccessLabel(b)));
}

// Explicit links carry the assignment. Older bookmarks carry just a tab name.
function chooseStaffAccess(rows, requested, tab = '') {
  const explicit = rows.find(row => staffAccessKey(row) === requested);
  if (explicit) return explicit;
  const office = rows.find(row => row.role === 'conference_office') ?? rows.find(row => row.role === 'site_admin');
  if (['committee','saved-schedules'].includes(tab)) {
    const builder = office ?? rows.find(row => row.role === 'scheduler');
    if (builder) return builder;
  }
  if (office && ['divisions','website','tournament-pages','access'].includes(tab)) return office;
  return rows.find(row => row.role === 'ad') ?? rows[0] ?? null;
}
