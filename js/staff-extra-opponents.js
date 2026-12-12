// "+ Add another team" in the game editor: the other teams in a multi-team event (a tri-meet, a quad wrestling
// match, a tri-scrimmage). Each added team has the same school search as Opponent and a × to remove it. The first
// opponent stays the editor's Opponent field; these are saved, in order, as the game's extra_opponents.
function startStaffExtraOpponents({ currentSchool, directory, saveSchool, resolve = item => item, onChange = () => {} }) {
  const container = document.getElementById('game-extra-opponents');
  const addButton = document.getElementById('game-add-opponent');
  if (!container || !addButton) return { set() {}, values: () => [], problem: () => '', reset() {}, refresh() {}, stop() {} };
  const max = 7;
  let rows = [], count = 0;

  const make = (tag, className, text) => {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  };

  function sync() {
    addButton.hidden = rows.length >= max;
    container.hidden = !rows.length;
    rows.forEach((row, index) => { row.label.firstChild.textContent = 'Also playing' + (rows.length > 1 ? ' (' + (index + 2) + ')' : ''); });
  }

  function addRow(item = null, focus = false) {
    if (rows.length >= max) return null;
    const id = 'extra-opponent-' + (++count);
    const host = make('div', 'extra-opponent');
    const label = make('label', 'opponent-combobox');
    label.append(document.createTextNode('Also playing'));
    const input = make('input');
    Object.assign(input, { type: 'text', autocomplete: 'off', id: id + '-search' });
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', id + '-results');
    const list = make('ul');
    list.id = id + '-results';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    label.append(input, list);
    const remove = make('button', 'extra-opponent-remove', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Remove this team');
    const inline = make('div', 'opponent-inline-add');
    inline.hidden = true;
    const nameLabel = make('label', null, 'School name');
    const newName = make('input');
    Object.assign(newName, { type: 'text', maxLength: 100 });
    nameLabel.append(newName);
    const addressLabel = make('label', null, 'Address (optional)');
    const newAddress = make('input');
    Object.assign(newAddress, { type: 'text', maxLength: 300 });
    addressLabel.append(newAddress);
    const save = make('button', 'button primary', 'Save for all ADs');
    save.type = 'button';
    const once = make('button', 'button secondary', 'This game only');
    once.type = 'button';
    const cancel = make('button', 'button secondary', 'Cancel');
    cancel.type = 'button';
    inline.append(nameLabel, addressLabel, save, once, cancel);
    const status = make('p');
    status.setAttribute('role', 'status');
    host.append(label, remove, inline, status);
    container.append(host);
    const row = { host, label, input, chosen: null };
    row.picker = startStaffOpponentPicker({
      currentSchool, directory, saveSchool, prefix: id + '-option-',
      parts: { input, list, inline, newName, newAddress, addButton: save, once, cancel, status },
      onSelect: chosen => {
        row.chosen = chosen;
        remove.setAttribute('aria-label', 'Remove ' + (chosen?.name || 'this team'));
        onChange();
      },
    });
    remove.onclick = () => {
      rows = rows.filter(item => item !== row);
      host.remove();
      sync();
      onChange();
      // Back to the + link, not into another team's search (which would open its list over the link).
      addButton.focus();
    };
    rows.push(row);
    if (item) row.picker.set(item);
    sync();
    if (focus) input.focus();
    return row;
  }

  function clear() {
    for (const row of rows) row.host.remove();
    rows = [];
    sync();
  }

  addButton.onclick = () => { addRow(null, true); onChange(); };
  sync();

  return {
    // A saved game's extra teams, in order (game_opponents rows).
    set(saved = []) {
      clear();
      for (const extra of [...saved].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) addRow(resolve(extra));
    },
    // What the save sends: one entry per chosen team, in order. Empty rows are left out.
    values: () => rows.filter(row => row.chosen).map(row => opponentSelection(row.chosen)),
    // A row with typed text but no school chosen stops the save, so a team is never dropped silently.
    problem: () => rows.some(row => !row.chosen && row.input.value.trim())
      ? 'Choose a school for each added team, or remove it with ×.' : '',
    reset: clear,
    refresh: () => rows.forEach(row => row.picker.refresh()),
    stop() { clear(); addButton.onclick = null; },
  };
}
