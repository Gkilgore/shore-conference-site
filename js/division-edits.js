// Conference office changes to division lists, published from the staff Website updates tab. Only changed lists
// are stored, each keyed like divisions.html?team=… (divisionListKey). A list nobody changed keeps the official
// one from data/conference-resources.js. Public pages apply the published changes once they load, then redraw.

// Only well-formed changes, with trimmed names and sensible lengths. Entries are school slugs, slugs joined by
// "/", or a printed name; pages show them as text, never as HTML.
function cleanDivisionEdits(content) {
  if (!Array.isArray(content?.lists)) return [];
  const text = (value, max) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return content.lists.filter(edit => typeof edit?.key === 'string' && Array.isArray(edit.divisions)).map(edit => {
    const seen = new Set();
    const divisions = edit.divisions.map(division => ({
      name: text(division?.name, 80),
      entries: (Array.isArray(division?.entries) ? division.entries : []).map(entry => text(entry, 160)).filter(Boolean),
    })).filter(division => division.name && !seen.has(division.name.toLowerCase()) && seen.add(division.name.toLowerCase()));
    return { key: edit.key, divisions, notes: (Array.isArray(edit.notes) ? edit.notes : []).map(note => text(note, 300)).filter(Boolean),
      editedAt: text(edit.edited_at, 40) };
  });
}

// Puts each change into its list (in place, so pages holding a list see it). Returns how many lists changed.
function applyDivisionEdits(lists, content) {
  const edits = cleanDivisionEdits(content);
  let applied = 0;
  for (const list of lists) {
    const edit = edits.find(item => item.key === divisionListKey(list));
    if (!edit) continue;
    list.divisions = Object.fromEntries(edit.divisions.map(division => [division.name, division.entries]));
    list.notes = edit.notes;
    list.editedAt = edit.editedAt;
    list.complete = list.allDivisions = true;
    applied++;
  }
  return applied;
}

// The published changes, or null when there are none or they can't load (the official lists then stay).
async function loadPublishedDivisionEdits() {
  if (typeof shoreSupabase === 'undefined') return null;
  try {
    const response = await fetch(new URL('/rest/v1/rpc/read_site_page', shoreSupabase.url), {
      method: 'POST',
      headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey,
        'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: 'divisions' }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

// Keep the saved originals separate from the current published alignments, including after an override is removed.
const divisionOriginals = new WeakMap();
let divisionRefreshNumber = 0;
function originalDivisionLists(lists) {
  if (!divisionOriginals.has(lists)) divisionOriginals.set(lists, JSON.parse(JSON.stringify(lists)));
  return JSON.parse(JSON.stringify(divisionOriginals.get(lists)));
}
if (typeof shoreConferenceResources !== 'undefined') originalDivisionLists(shoreConferenceResources.divisionLists);

// All active displays share this published projection. Private drafts never enter it.
async function startPublicDivisionEdits() {
  if (typeof shoreConferenceResources === 'undefined') return 0;
  const request = ++divisionRefreshNumber;
  const lists = shoreConferenceResources.divisionLists;
  const fresh = originalDivisionLists(lists);
  const content = await loadPublishedDivisionEdits();
  if (!content || request !== divisionRefreshNumber) return 0;
  const changed = applyDivisionEdits(fresh, content);
  const before = JSON.stringify(lists);
  // Retain each list's object identity: open pop-ups and school lines may already hold it.
  lists.forEach((list, index) => {
    for (const key of Object.keys(list)) delete list[key];
    Object.assign(list, fresh[index]);
  });
  if (before !== JSON.stringify(lists)) window.dispatchEvent(new CustomEvent('shore:divisions-updated'));
  return changed;
}
