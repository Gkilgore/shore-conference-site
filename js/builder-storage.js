// Keeps authenticated browser drafts separate by account and retains checked shared identities across reloads.
function builderStorageKey(owner) {
  return owner ? 'shore-schedule-builder-v4:' + encodeURIComponent(owner.trim().toLowerCase()) : 'shore-schedule-builder-v3';
}
function readBuilderBrowserSave(owner) {
  try { return JSON.parse(localStorage.getItem(builderStorageKey(owner)) || 'null'); } catch { return null; }
}
function hasBuilderBrowserWork(saved) {
  return Boolean(saved?.games?.length || saved?.setup?.roster?.length || saved?.setup?.division);
}
function removeBuilderBrowserSave(owner, id = null, reviewed = null) {
  const saved = readBuilderBrowserSave(owner);
  if (!saved || (saved.shared?.id ?? null) !== id) return false;
  if (reviewed && JSON.stringify(saved) !== JSON.stringify(reviewed)) return false;
  try { localStorage.removeItem(builderStorageKey(owner)); return true; } catch { return false; }
}
