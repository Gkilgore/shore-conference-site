// Loads searchable opponents, saves new schools to the shared list, and runs the site admins' master list of saved
// schools: rename, merge duplicates and remove. Those edits affect new picks only; games keep what they saved.
// An AD can also remove the schools their own school added, from School settings.
function startStaffOpponents(client, { currentSchool, onChanged = () => {} }) {
  const status = document.getElementById('opponents-status');
  const list = document.getElementById('opponent-list');
  const deleteDialog = document.getElementById('delete-opponent-dialog');
  const deleteSummary = document.getElementById('delete-opponent-summary');
  const deleteConfirm = document.getElementById('delete-opponent-confirm');
  const ownList = document.getElementById('own-opponent-list');
  const ownStatus = document.getElementById('own-opponents-status');
  let directory = [], state = 'loading', request = 0, active = true, deleting = null, deletingFrom = status;
  const entry = slug => directory.find(item => item.slug === slug) ?? null;
  // Every listed saved school, from every AD. Removed and merged ones stay out of the list and of search.
  const entries = () => directory.filter(item => item.source === 'custom' && !item.hidden_at)
    .sort((a, b) => a.name.localeCompare(b.name));
  // The listed saved schools this school added, for its School settings.
  const ownEntries = () => entries().filter(item => item.added_by_school === currentSchool()?.slug);
  const schoolName = slug => directory.find(item => item.slug === slug && item.source === 'conference')?.name ?? slug;
  const errorText = (error, fallback) => error?.code === '42501'
    ? 'This account cannot change that saved school.'
    : error?.code === '23505' ? 'That school is already saved.'
    : error?.code === '22023' ? error.message : fallback;

  function render() {
    const own = entries();
    list.replaceChildren(...(own.length ? own.map(item => {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.className = 'opponent-entry-details';
      const name = document.createElement('strong');
      name.textContent = item.name;
      label.append(name);
      const details = document.createElement('small');
      details.textContent = [item.address, item.added_by_school ? 'Added by ' + schoolName(item.added_by_school) : '']
        .filter(Boolean).join(' · ');
      if (details.textContent) label.append(details);
      const button = (text, action) => {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'button secondary';
        node.textContent = text;
        node.setAttribute('aria-label', text + ' ' + item.name);
        node.onclick = action;
        return node;
      };
      row.append(label, button('Edit', () => editRow(row, item)), button('Merge', () => mergeRow(row, item)),
        button('Remove', () => {
          deleting = item;
          deletingFrom = status;
          deleteSummary.textContent = 'Remove ' + item.name + ' from the list? Games already saved keep its name.';
          deleteDialog.showModal();
        }));
      return row;
    }) : [Object.assign(document.createElement('li'), {
      className: 'staff-empty', textContent: 'Schools ADs save while entering games show up here.',
    })]));
    renderOwn();
    onChanged();
  }

  function renderOwn() {
    if (!ownList) return;
    const own = ownEntries();
    ownList.replaceChildren(...(own.length ? own.map(item => {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.className = 'opponent-entry-details';
      const name = document.createElement('strong');
      name.textContent = item.name;
      label.append(name);
      if (item.address) {
        const address = document.createElement('small');
        address.textContent = item.address;
        label.append(address);
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'button secondary';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove ' + item.name);
      remove.onclick = () => {
        deleting = item;
        deletingFrom = ownStatus;
        deleteSummary.textContent = 'Remove ' + item.name + '? It leaves every AD’s search. Games already saved keep its name.';
        deleteDialog.showModal();
      };
      row.append(label, remove);
      return row;
    }) : [Object.assign(document.createElement('li'), {
      className: 'staff-empty', textContent: 'Schools you save for all ADs while entering games show up here.',
    })]));
  }

  async function loadOwn() {
    if (ownStatus) ownStatus.textContent = 'Loading schools…';
    const ready = await loadDirectory(true);
    if (!active) return false;
    if (ownStatus) ownStatus.textContent = ready ? '' : 'Schools could not load. Check your connection and try again.';
    renderOwn();
    return ready;
  }

  function editRow(row, item) {
    const form = document.createElement('form');
    form.className = 'filters opponent-rename-form';
    const name = document.createElement('input');
    name.value = item.name;
    name.maxLength = 100;
    name.required = true;
    name.setAttribute('aria-label', 'School name');
    const address = document.createElement('input');
    address.value = item.address ?? '';
    address.maxLength = 300;
    address.setAttribute('aria-label', 'Address, optional');
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'button primary';
    save.textContent = 'Save';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'button secondary';
    cancel.textContent = 'Cancel';
    cancel.onclick = render;
    form.append(name, address, save, cancel);
    form.onsubmit = async event => {
      event.preventDefault();
      save.disabled = true;
      const { error } = await client.rpc('rename_custom_opponent', {
        p_slug: item.slug, p_name: name.value.trim(), p_address: address.value.trim() || null,
      });
      if (!active) return;
      if (error) {
        status.textContent = errorText(error, 'The school could not be changed. Try again.');
        save.disabled = false;
      } else {
        await loadDirectory(true);
        render();
        status.textContent = 'School updated.';
      }
    };
    row.replaceChildren(form);
    name.focus();
  }

  // Merge a duplicate into the school to keep: any listed school, picked by name.
  function mergeRow(row, item) {
    const form = document.createElement('form');
    form.className = 'filters opponent-rename-form';
    const keep = document.createElement('input');
    keep.required = true;
    keep.setAttribute('aria-label', 'Keep this school instead of ' + item.name);
    keep.placeholder = 'School to keep';
    const options = document.createElement('datalist');
    options.id = 'merge-' + item.slug;
    keep.setAttribute('list', options.id);
    const others = directory.filter(other => other.slug !== item.slug && !other.hidden_at);
    options.replaceChildren(...others.map(other => Object.assign(document.createElement('option'), { value: other.name })));
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'button primary';
    save.textContent = 'Merge';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'button secondary';
    cancel.textContent = 'Cancel';
    cancel.onclick = render;
    form.append(keep, options, save, cancel);
    form.onsubmit = async event => {
      event.preventDefault();
      const typed = keep.value.trim().toLocaleLowerCase();
      const order = { conference: 0, njsiaa: 1, custom: 2 };
      const target = others.filter(other => other.name.toLocaleLowerCase() === typed)
        .sort((a, b) => (order[a.source] ?? 3) - (order[b.source] ?? 3))[0];
      if (!target) { status.textContent = 'Pick the school to keep from the list.'; return; }
      save.disabled = true;
      const { error } = await client.rpc('merge_custom_opponent', { p_slug: item.slug, p_into: target.slug });
      if (!active) return;
      if (error) {
        status.textContent = errorText(error, 'The schools could not be merged. Try again.');
        save.disabled = false;
      } else {
        await loadDirectory(true);
        render();
        status.textContent = item.name + ' was merged into ' + target.name + '. Saved games keep their names.';
      }
    };
    row.replaceChildren(form);
    keep.focus();
  }

  async function loadDirectory(force = false) {
    if (state === 'ready' && !force) return true;
    const current = ++request;
    state = 'loading';
    try {
      const { data, error } = await client.from('opponent_directory')
        .select('slug,name,address,source,added_by_school,hidden_at').order('name');
      if (!active || current !== request) return false;
      if (error) throw error;
      directory = data ?? [];
      state = 'ready';
      onChanged();
      return true;
    } catch {
      if (!active || current !== request) return false;
      state = 'error';
      status.textContent = 'Schools could not load. Check your connection and try again.';
      return false;
    }
  }

  async function load() {
    status.textContent = 'Loading schools…';
    const ready = await loadDirectory(true);
    if (!active) return false;
    if (ready) status.textContent = '';
    render();
    return ready;
  }

  async function saveSchool(name, address = '') {
    const school = currentSchool();
    const cleaned = name.trim().replace(/\s+/g, ' ');
    if (!school || !cleaned) {
      status.textContent = 'Enter a school name.';
      return null;
    }
    if (cleaned.toLocaleLowerCase() === school.name.trim().toLocaleLowerCase()) {
      status.textContent = 'Your school cannot be its own opponent.';
      return null;
    }
    try {
      const { data, error } = await client.rpc('save_custom_opponent', {
        p_school: school.slug, p_name: cleaned, p_address: address.trim() || null,
      });
      if (!active) return null;
      if (error) {
        status.textContent = errorText(error, 'The school could not be saved. Try again.');
        return null;
      }
      await loadDirectory(true);
      render();
      status.textContent = data.added ? data.name + ' was saved.' : data.name + ' is ready to select.';
      return entry(data.slug) ?? data;
    } catch {
      if (active) status.textContent = 'The school could not be saved. Try again.';
      return null;
    }
  }

  deleteConfirm.onclick = async () => {
    if (!deleting) return;
    deleteConfirm.disabled = true;
    const item = deleting;
    const { error } = await client.rpc('delete_custom_opponent', { p_slug: item.slug });
    deleteConfirm.disabled = false;
    if (!active) return;
    if (error) {
      deletingFrom.textContent = errorText(error, 'The school could not be removed. Try again.');
      return;
    }
    deleting = null;
    deleteDialog.close();
    await loadDirectory(true);
    render();
    deletingFrom.textContent = item.name + ' was removed. Saved games keep its name.';
  };

  return {
    load, loadOwn, loadDirectory, saveSchool, entries, ownEntries, entry, directory: () => directory, state: () => state,
    reset() {
      request++;
      directory = [];
      state = 'loading';
      list.replaceChildren();
      ownList?.replaceChildren();
      status.textContent = '';
    },
    stop() {
      active = false;
      request++;
      deleteConfirm.onclick = null;
      list.replaceChildren();
    },
  };
}
