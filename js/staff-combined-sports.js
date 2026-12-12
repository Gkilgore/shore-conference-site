// Lets the conference office choose which sports show matching boys' and girls' games as one calendar entry.
function startCombinedSports(client) {
  const list = document.getElementById('combined-sports-list');
  const status = document.getElementById('combined-sports-status');
  let busy = false, loaded = false;
  const boxes = () => list.querySelectorAll('input');

  async function save(box) {
    if (busy) { box.checked = !box.checked; return; }
    busy = true;
    boxes().forEach(input => { input.disabled = true; });
    status.textContent = 'Saving…';
    const table = client.from('calendar_combined_sports');
    // A delete the database refuses changes no rows, so read back what was removed.
    const { data, error } = box.checked ? await table.insert({ sport: box.value }).select('sport')
      : await table.delete().eq('sport', box.value).select('sport');
    const saved = !error && data?.length === 1;
    if (!saved) box.checked = !box.checked;
    status.textContent = !saved ? 'Not saved. Try again.'
      : box.checked ? 'Saved. Matching boys\' and girls\' ' + box.value + ' games show as one entry.'
        : 'Saved. Boys\' and girls\' ' + box.value + ' games show separately.';
    busy = false;
    boxes().forEach(input => { input.disabled = false; });
  }

  return {
    async load() {
      if (loaded || busy || !list) return;
      const { data, error } = await client.from('calendar_combined_sports').select('sport');
      if (error) { status.textContent = 'This setting is not available yet.'; return; }
      loaded = true;
      const chosen = new Set(data.map(row => row.sport));
      list.replaceChildren(...teamSports.map(sport => {
        const label = document.createElement('label'), box = document.createElement('input');
        box.type = 'checkbox'; box.value = sport; box.checked = chosen.has(sport);
        box.addEventListener('change', () => save(box));
        label.append(box, sport);
        return label;
      }));
      status.textContent = '';
    },
  };
}
