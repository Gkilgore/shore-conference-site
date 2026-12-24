// Saves school transportation contacts, previews requests, and sends them after a bus is scheduled.
function startStaffTransportation(client, invite, selectedSchool, gameTitle) {
  const form = document.getElementById('transportation-contact-form');
  const email = document.getElementById('transportation-email');
  const status = document.getElementById('transportation-contact-status');
  const contactsList = document.getElementById('transportation-contacts');
  const preview = document.getElementById('preview-transportation-email');
  const previewFromEditor = document.getElementById('preview-editor-transportation-email');
  const dialog = document.getElementById('transportation-draft');
  const submit = form.querySelector('button[type="submit"]');
  let active = true;
  // Only the latest contact list and the latest preview may draw; each keeps its own count.
  let listRequest = 0;
  let draftRequest = 0;

  const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'full' });
  const timeFormat = new Intl.DateTimeFormat('en-US', { timeStyle: 'short' });

  function readContacts(school) {
    return client.from('school_transportation_contacts')
      .select('id,email').eq('school_id', school).order('created_at');
  }

  function contactRow(contact) {
    const item = document.createElement('li');
    const address = document.createElement('span');
    address.className = 'contact-email';
    address.textContent = contact.email;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button secondary';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + contact.email);
    remove.onclick = async () => {
      // One change at a time: Add is off while a contact is being added, removed or loaded.
      if (submit.disabled) return;
      const request = ++listRequest;
      submit.disabled = remove.disabled = true;
      status.textContent = 'Removing contact…';
      const { error } = await client.from('school_transportation_contacts').delete().eq('id', contact.id);
      if (!active || request !== listRequest) return;
      if (error) {
        status.textContent = 'The contact could not be removed. Try again.';
        submit.disabled = remove.disabled = false;
        return;
      }
      await load(contact.email + ' removed.');
      // The pressed button is gone, so keyboard users continue from the address box.
      if (active) email.focus();
    };
    item.append(address, remove);
    return item;
  }

  function renderContacts(contacts) {
    if (contacts.length) {
      contactsList.replaceChildren(...contacts.map(contact => contactRow(contact)));
      return;
    }
    const empty = document.createElement('li');
    empty.className = 'staff-empty';
    empty.textContent = 'No contacts yet. Bus emails can’t be sent until you add one.';
    contactsList.replaceChildren(empty);
  }

  // Reads the school's contacts again. message is the result of the change that led here, shown once the list is current.
  async function load(message = '') {
    const request = ++listRequest;
    const school = selectedSchool().slug;
    if (!message) {
      form.reset();
      contactsList.replaceChildren();
    }
    submit.disabled = true;
    status.textContent = message || 'Loading contacts…';
    const { data, error } = await readContacts(school);
    if (!active || request !== listRequest) return;
    if (error) {
      status.textContent = (message ? message + ' ' : '') + 'Contacts could not be loaded. Open Transportation again to retry.';
      return;
    }
    status.textContent = message;
    submit.disabled = false;
    renderContacts(data ?? []);
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const request = ++listRequest;
    const school = selectedSchool().slug;
    const address = email.value.trim();
    submit.disabled = true;
    status.textContent = 'Adding contact…';
    const { error } = await client.from('school_transportation_contacts').insert({ school_id: school, email: address });
    if (!active || request !== listRequest) return;
    if (error) {
      // 23505: the database already has this address for this school. 23514: it isn't a usable address.
      status.textContent = error.code === '23505' ? address + ' is already on the list.'
        : error.code === '23514' ? 'Enter a full email address, like coordinator@school.edu.'
          : 'The contact could not be added. Try again.';
      submit.disabled = false;
      return;
    }
    email.value = '';
    await load(address + ' added.');
  };

  function clear(button) {
    button.hidden = true;
    button.onclick = null;
  }

  function setPreview(game, fromEditor = false) {
    const button = fromEditor ? previewFromEditor : preview;
    clear(button);
    const bus = game?.transportation;
    if (!bus?.bus_departure || game.status !== 'Scheduled') return;
    button.hidden = false;
    button.onclick = () => openDraft(game);
  }

  async function sendForSavedGame(gameId) {
    if (!active) return { ok: false, message: 'Transportation email could not be sent because the schedule was closed.' };
    try {
      const { data, error } = await client.functions.invoke('transportation-email', { body: { game_id: gameId } });
      if (error) {
        let detail = '';
        if (error.context && typeof error.context.json === 'function') {
          try { detail = (await error.context.json()).error ?? ''; } catch {}
        }
        return { ok: false, message: detail || error.message || 'The email service could not be reached.' };
      }
      if (data?.sent) return { ok: true };
      if (data?.skipped) return { ok: true, skipped: true };
      return { ok: false, message: data?.error || 'The email service returned an unexpected response.' };
    } catch (error) {
      return { ok: false, message: error?.message || 'The email service could not be reached.' };
    }
  }

  async function openDraft(game) {
    if (!active) return;
    const school = selectedSchool();
    const request = ++draftRequest;
    const bus = game.transportation;
    const date = new Date(game.game_date + 'T12:00');
    const time = value => value ? timeFormat.format(new Date(game.game_date + 'T' + value)) + ' ET' : 'Not specified';
    document.getElementById('transportation-draft-to').textContent = 'Looking up contacts…';
    document.getElementById('transportation-draft-cc').textContent =
      invite.role === 'ad' ? invite.email : 'The school AD’s email will be copied when an AD sends it.';
    document.getElementById('transportation-draft-subject').textContent =
      'Scheduled bus · ' + school.name + ' · ' + gameTitle(game) + ' · ' + game.game_date;
    document.getElementById('transportation-draft-body').textContent = [
      'Bus transportation details for ' + school.name + '.',
      'This is an information email; no confirmation is needed.',
      '',
      'Game: ' + gameTitle(game),
      'Date: ' + dateFormat.format(date),
      'Start: ' + (game.start_time ? time(game.start_time) : 'TBD'),
      'Venue: ' + game.location,
      'Bus departure: ' + time(bus.bus_departure),
      'Pickup: ' + (bus.pickup_location || 'Not specified'),
      'Early dismissal: ' + time(bus.early_dismissal_time),
      'Return: ' + time(bus.return_time),
      ...(bus.notes ? ['Transportation notes: ' + bus.notes] : []),
    ].join('\n');
    dialog.showModal();
    const { data, error } = await readContacts(school.slug);
    if (!active || request !== draftRequest || !dialog.open) return;
    if (error) {
      document.getElementById('transportation-draft-to').textContent = 'Contacts could not be loaded. Close this and try again.';
    } else if (!data?.length) {
      document.getElementById('transportation-draft-to').textContent = 'No contacts saved. Add one in Transportation.';
    } else {
      document.getElementById('transportation-draft-to').textContent = data.map(c => c.email).join(', ');
    }
  }

  return {
    load: () => load(),
    setPreview,
    sendForSavedGame,
    reset() {
      listRequest++;
      draftRequest++;
      clear(preview);
      clear(previewFromEditor);
      if (dialog.open) dialog.close();
    },
    stop() {
      active = false;
      if (dialog.open) dialog.close();
      form.onsubmit = null;
      clear(preview);
      clear(previewFromEditor);
    },
  };
}
