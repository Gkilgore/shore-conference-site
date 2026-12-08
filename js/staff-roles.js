// Staff who hold more than one access (say, conference admin and a school's AD) work in one at a time.
// The database allows everything any of their access allows; the dashboard shows one workspace, picked here.
const staffRoleOrder = { site_admin: 0, conference_office: 1, ad: 2 };

const staffAccessKey = access => access.role + ':' + (access.school_id ?? '');

function staffAccessLabel(access) {
  if (access.role === 'site_admin') return 'Site admin';
  if (access.role === 'conference_office') return 'Conference admin';
  return (access.schools?.name || access.school_id || 'School') + ' AD';
}

// The person's access rows that the dashboard knows, highest first (site admin, conference admin, AD by school).
function orderStaffAccess(rows) {
  return (Array.isArray(rows) ? rows : rows ? [rows] : [])
    .filter(access => Object.hasOwn(staffRoleOrder, access?.role))
    .sort((a, b) => staffRoleOrder[a.role] - staffRoleOrder[b.role] || staffAccessLabel(a).localeCompare(staffAccessLabel(b)));
}

// The access to open: the one last chosen on this device if they still have it, otherwise the highest.
function chooseStaffAccess(rows, savedKey) {
  return rows.find(access => staffAccessKey(access) === savedKey) ?? rows[0] ?? null;
}
