// School venue lists: edited under School settings and offered as a dropdown in the game editor.
// Home games list the school's own venues; away games against a conference school list that school's.
const otherVenue = '__other';

function startStaffVenues(client, { currentSchool, schools, fields }) {
  const list = document.getElementById('venue-list');
  const addForm = document.getElementById('venue-add');
  const status = document.getElementById('venue-status');
  const picker = document.getElementById('venue-select');
  const pickerLabel = document.getElementById('venue-pick');
  const typedLabel = document.getElementById('venue-typed');
  let venues = [];
  let editable = false;
  let active = true;
  let request = 0;
  let loadErrorMessage = '';
  // False until the off-site migration is applied; the venue lists keep working without it.
  let hasBusColumn = true;

  function namesFor(slug) {
    return venues.filter(venue => venue.school_id === slug).map(venue => venue.name)
      .sort((a, b) => a.localeCompare(b));
  }

  // Until the venue migration is applied, the demo schools use the lists in data/sample-data.js.
  function demoVenues() {
    if (typeof sampleSchools === 'undefined') return [];
    return Object.entries(sampleSchools).flatMap(([slug, school]) =>
      (school.venues ?? []).map(name => ({ id: slug + ':' + name, school_id: slug, name, address: null })));
  }

  async function load() {
    const current = ++request;
    let { data, error } = await client.from('school_venues').select('id,school_id,name,address,needs_bus');
    hasBusColumn = !error;
    if (error) ({ data, error } = await client.from('school_venues').select('id,school_id,name,address'));
    if (!active || current !== request) return;
    editable = !error;
    venues = error ? demoVenues() : data;
    loadErrorMessage = error
      ? ['42P01', 'PGRST205'].includes(error.code)
        ? 'Venue editing is unavailable until the school venues table is set up in Supabase. Ask the site admin to apply the venue migration in the test project, then refresh.'
        : 'Venue lists could not load. Check your connection or access, then refresh.'
      : '';
    showSettings();
    showOffsiteSetup();
    syncPicker(fields.location.value);
  }

  // Before the off-site database update, the option stays in view but greyed out, with the reason.
  const offsiteMissing = 'Off-site venues need a database update before they can be saved. Ask the site admin to apply it.';
  function showOffsiteSetup() {
    const box = addForm.elements.venue_needs_bus;
    if (box) box.disabled = !hasBusColumn;
    const note = document.getElementById('venue-offsite-note');
    if (note) {
      note.textContent = hasBusColumn || !editable ? '' : offsiteMissing;
      note.hidden = !note.textContent;
    }
  }

  // ----- Game editor dropdown -----
  // Whose list applies: the school's own for home games, the opponent's for away games
  // against a conference school, and none (type it) for away games against anyone else.
  function venueOwner() {
    if (fields.home_away.value === 'Home') return currentSchool();
    return schools().find(school => school.slug === fields.opponent_school_id.value) ?? null;
  }

  function syncPicker(keep = fields.location.value) {
    const owner = venueOwner();
    const names = owner ? namesFor(owner.slug) : [];
    pickerLabel.hidden = !names.length;
    if (!names.length) {
      showTyped(true);
      fields.location.value = keep;
      return;
    }
    pickerLabel.firstChild.textContent = owner.name + ' venue ';
    picker.replaceChildren(new Option('Choose a ' + owner.name + ' venue', ''),
      ...names.map(name => new Option(name, name)), new Option('Other venue…', otherVenue));
    const match = names.find(name => name.toLowerCase() === keep.trim().toLowerCase());
    picker.value = match ?? (keep ? otherVenue : '');
    fields.location.value = match ?? keep;
    showTyped(picker.value === otherVenue);
  }

  function showTyped(typed) {
    typedLabel.hidden = !typed;
    fields.location.required = typed;
    picker.required = !pickerLabel.hidden && !typed;
  }

  picker.onchange = () => {
    const typed = picker.value === otherVenue;
    fields.location.value = typed ? '' : picker.value;
    showTyped(typed);
    if (typed) fields.location.focus();
  };
  const resync = () => syncPicker('');
  fields.home_away.addEventListener('change', resync);
  fields.opponent_school_id.addEventListener('change', resync);

  // ----- School settings list -----
  function button(label, onclick, aria) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'button secondary';
    element.textContent = label;
    element.setAttribute('aria-label', aria);
    element.onclick = onclick;
    return element;
  }

  function input(value, label, placeholder, maxLength) {
    const element = document.createElement('input');
    element.value = value ?? '';
    element.placeholder = placeholder;
    element.maxLength = maxLength;
    element.setAttribute('aria-label', label);
    return element;
  }

  function showSettings() {
    const school = currentSchool();
    if (!school) return;
    addForm.hidden = !editable;
    if (!editable) status.textContent = loadErrorMessage;
    const own = venues.filter(venue => venue.school_id === school.slug).sort((a, b) => a.name.localeCompare(b.name));
    list.replaceChildren(...(own.length ? own.map(venue => {
      const item = document.createElement('li');
      const name = input(venue.name, 'Venue name', 'Venue name', 160);
      const address = input(venue.address, 'Address for ' + venue.name, 'Address (optional)', 200);
      name.disabled = address.disabled = !editable;
      // Off-site home venues (a pool, a bowling alley) need a bus; home games there open the bus fields.
      const offsite = document.createElement('label');
      offsite.className = 'staff-check venue-offsite';
      const offsiteBox = document.createElement('input');
      offsiteBox.type = 'checkbox';
      offsiteBox.checked = Boolean(venue.needs_bus);
      offsiteBox.disabled = !editable || !hasBusColumn;
      offsite.append(offsiteBox, ' Off-site, needs a bus');
      offsite.hidden = !hasBusColumn;
      // A saved off-site venue says so at a glance, beside its name.
      const tag = document.createElement('span');
      tag.className = 'venue-offsite-tag';
      tag.textContent = 'Off-site · bus';
      tag.hidden = !venue.needs_bus;
      const save = button('Save', async () => {
        if (!name.value.trim()) { status.textContent = 'A venue needs a name.'; return; }
        save.disabled = true;
        const { error } = await client.from('school_venues')
          .update({ name: name.value.trim(), address: address.value.trim() || null,
            ...(hasBusColumn ? { needs_bus: offsiteBox.checked } : {}) }).eq('id', venue.id);
        if (!active) return;
        const changed = hasBusColumn && offsiteBox.checked !== Boolean(venue.needs_bus);
        status.textContent = error
          ? 'That venue could not be saved. Each venue name must be different.'
          : 'Venue saved.' + (changed ? (offsiteBox.checked ? ' It is now off-site: home games there will show bus times.'
            : ' It is no longer off-site.') : '') + ' Games already saved keep the old name.';
        load();
      }, 'Save ' + venue.name);
      save.hidden = true;
      name.oninput = address.oninput = offsiteBox.onchange = () => { save.hidden = false; };
      const remove = button('Delete', async () => {
        if (remove.dataset.confirm !== 'yes') {
          remove.dataset.confirm = 'yes';
          remove.textContent = 'Confirm delete';
          remove.classList.add('is-danger');
          return;
        }
        remove.disabled = true;
        const { error } = await client.from('school_venues').delete().eq('id', venue.id);
        if (!active) return;
        status.textContent = error ? 'That venue could not be deleted.' : venue.name + ' was removed. Saved games keep it.';
        load();
      }, 'Delete ' + venue.name);
      remove.hidden = !editable;
      item.append(name, tag, address, offsite, save, remove);
      return item;
    }) : [Object.assign(document.createElement('li'), { className: 'staff-empty', textContent: 'No venues yet. Add your fields, gyms and courts below.' })]));
  }

  addForm.onsubmit = async event => {
    event.preventDefault();
    const name = addForm.elements.venue_name.value.trim();
    if (namesFor(currentSchool().slug).some(saved => saved.toLowerCase() === name.toLowerCase())) {
      status.textContent = name + ' is already on the list.';
      return;
    }
    const offsite = hasBusColumn && addForm.elements.venue_needs_bus.checked;
    const row = { school_id: currentSchool().slug, name, address: addForm.elements.venue_address.value.trim() || null };
    let { error } = await client.from('school_venues').insert(offsite ? { ...row, needs_bus: true } : row);
    let offsiteLost = false;
    // The database doesn't have the off-site column yet: add the venue anyway and say the setting was not saved.
    if (error && offsite && ['42703', 'PGRST204'].includes(error.code)) {
      ({ error } = await client.from('school_venues').insert(row));
      offsiteLost = !error;
    }
    if (!active) return;
    status.textContent = error ? 'That venue could not be added. Try again.'
      : offsiteLost ? name + ' was added, but not as off-site. ' + offsiteMissing
      : name + ' was added' + (offsite ? ' as an off-site venue. Home games there will show bus times.' : '.');
    if (!error) addForm.reset();
    load();
  };

  return {
    load,
    sync: syncPicker,
    // Whether this name is one of the school's own venues marked off-site (needs a bus for home games).
    needsBus: name => Boolean(name) && venues.some(venue => venue.school_id === currentSchool()?.slug &&
      venue.needs_bus && venue.name.toLowerCase() === name.trim().toLowerCase()),
    // The school's own venues, for bulk-changing home games in Copy schedule.
    homeNames: () => currentSchool() ? namesFor(currentSchool().slug) : [],
    showSettings() {
      status.textContent = '';
      showSettings();
    },
    stop() {
      active = false;
      addForm.onsubmit = picker.onchange = null;
      fields.home_away.removeEventListener('change', resync);
      fields.opponent_school_id.removeEventListener('change', resync);
    },
  };
}
