// Lets staff save, change and remove their school's live stream link (School settings → Live Stream Link).
// One link per school. It shows as a "Live stream" button on the school's public calendar page straight away.
function startStaffLiveStream(client, { currentSchool }) {
  const form = document.getElementById('stream-form');
  const input = form.elements.url;
  const status = document.getElementById('stream-status');
  const open = document.getElementById('stream-open');
  const remove = document.getElementById('stream-remove');
  const save = form.querySelector('[type="submit"]');
  let saved = '';
  let active = true;
  let request = 0;
  let loaded = false;
  let busy = false;

  const sameSchool = school => active && currentSchool()?.slug === school;
  const currentRequest = (school, version) => sameSchool(school) && version === request;
  function controls() {
    input.disabled = save.disabled = remove.disabled = !loaded;
    input.readOnly = busy;
    // Keep the initiating button focused during a request. Handlers also check busy.
    for (const button of [save, remove]) button.setAttribute('aria-disabled', String(!loaded || busy));
  }
  // The Open and Remove buttons follow the saved link, not what is typed.
  function show(url) {
    saved = url;
    input.value = url;
    input.removeAttribute('aria-invalid');
    open.hidden = remove.hidden = !url;
    const checked = liveStreamLink(url).url;
    open.hidden = !checked;
    if (checked) open.href = checked; else open.removeAttribute('href');
    save.textContent = url ? 'Save changes' : 'Save link';
  }

  async function load() {
    const school = currentSchool();
    if (!school || busy) return;
    const current = ++request;
    loaded = false;
    busy = false;
    show('');
    controls();
    status.textContent = 'Loading live stream link…';
    try {
      const { data, error } = await client.from('school_live_streams').select('school_id,url').eq('school_id', school.slug);
      if (!currentRequest(school.slug, current)) return;
      if (error) {
        status.textContent = ['42P01', 'PGRST205', '42703'].includes(error.code)
          ? 'Live stream links need the database migration. Ask the site admin to check setup, then refresh.'
          : 'The live stream link could not load. Check your connection, then refresh.';
        return;
      }
      show(data?.[0]?.url ?? '');
      loaded = true;
      status.textContent = '';
    } catch {
      if (currentRequest(school.slug, current)) status.textContent = 'The live stream link could not load. Check your connection, then refresh.';
    } finally {
      if (currentRequest(school.slug, current)) controls();
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const school = currentSchool();
    if (!school || !loaded || busy) return;
    const link = liveStreamLink(input.value);
    if (!link.url) {
      input.setAttribute('aria-invalid', 'true');
      status.textContent = link.problem;
      input.focus();
      return;
    }
    const current = request;
    busy = true;
    controls();
    status.textContent = 'Saving live stream link…';
    try {
      // Match the migration's column grants: inserts use the default timestamp;
      // updates never include school_id, which staff cannot change.
      const table = client.from('school_live_streams');
      const write = saved
        ? table.update({ url: link.url, updated_at: new Date().toISOString() }).eq('school_id', school.slug)
        : table.insert({ school_id: school.slug, url: link.url });
      const { data, error } = await write.select('url');
      if (!currentRequest(school.slug, current)) return;
      if (error || !data?.length) {
        status.textContent = 'The live stream link could not be saved. Refresh to reload the saved link, then try again.';
        return;
      }
      show(data[0].url);
      status.textContent = 'Live stream link saved. The Live stream button is on your school page now.';
    } catch {
      if (currentRequest(school.slug, current)) status.textContent = 'The live stream link could not be saved. Refresh to check it before trying again.';
    } finally {
      if (currentRequest(school.slug, current)) { busy = false; controls(); }
    }
  };
  input.oninput = () => input.removeAttribute('aria-invalid');

  remove.onclick = async () => {
    const school = currentSchool();
    if (!school || !saved || !loaded || busy) return;
    const current = request;
    busy = true;
    controls();
    status.textContent = 'Removing live stream link…';
    let removed = false;
    try {
      const { data, error } = await client.from('school_live_streams').delete().eq('school_id', school.slug).select('school_id');
      if (!currentRequest(school.slug, current)) return;
      if (error || !data?.length) {
        status.textContent = 'The live stream link could not be removed. Refresh to reload the saved link, then try again.';
        return;
      }
      show('');
      removed = true;
      status.textContent = 'Live stream link removed. The button is off your school page.';
    } catch {
      if (currentRequest(school.slug, current)) status.textContent = 'The live stream link could not be removed. Refresh to check it before trying again.';
    } finally {
      if (currentRequest(school.slug, current)) {
        busy = false;
        controls();
        // Remove is now hidden; leave keyboard focus on a visible control.
        if (removed && !form.closest('[hidden]')) input.focus();
      }
    }
  };

  controls();
  return {
    load,
    reset() { request++; loaded = busy = false; show(''); controls(); status.textContent = ''; },
    stop() { active = false; request++; form.onsubmit = input.oninput = remove.onclick = null; },
  };
}
