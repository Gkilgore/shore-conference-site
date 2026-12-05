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

  const sameSchool = school => active && currentSchool()?.slug === school;
  // The Open and Remove buttons follow the saved link, not what is typed.
  function show(url) {
    saved = url;
    input.value = url;
    input.removeAttribute('aria-invalid');
    open.hidden = remove.hidden = !url;
    if (url) open.href = url;
    save.textContent = url ? 'Save changes' : 'Save link';
  }

  async function load() {
    const school = currentSchool();
    if (!school) return;
    const current = ++request;
    const { data, error } = await client.from('school_live_streams').select('school_id,url').eq('school_id', school.slug);
    if (!sameSchool(school.slug) || current !== request) return;
    if (error) {
      show('');
      status.textContent = ['42P01', 'PGRST205', '42703'].includes(error.code)
        ? 'Live stream links need the latest test database migration. Ask the site admin to apply it, then refresh.'
        : 'The live stream link could not load. Check your connection, then refresh.';
      return;
    }
    show(data?.[0]?.url ?? '');
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const school = currentSchool();
    if (!school) return;
    const link = liveStreamLink(input.value);
    if (!link.url) {
      input.setAttribute('aria-invalid', 'true');
      status.textContent = link.problem;
      input.focus();
      return;
    }
    save.disabled = true;
    const { data, error } = await client.from('school_live_streams')
      .upsert({ school_id: school.slug, url: link.url, updated_at: new Date().toISOString() }, { onConflict: 'school_id' })
      .select('url');
    if (!sameSchool(school.slug)) return;
    save.disabled = false;
    if (error || !data?.length) {
      status.textContent = 'The live stream link could not be saved. Try again.';
      return;
    }
    show(data[0].url);
    status.textContent = 'Live stream link saved. The Live stream button is on your school page now.';
  };
  input.oninput = () => input.removeAttribute('aria-invalid');

  remove.onclick = async () => {
    const school = currentSchool();
    if (!school || !saved) return;
    remove.disabled = true;
    const { data, error } = await client.from('school_live_streams').delete().eq('school_id', school.slug).select('school_id');
    if (!sameSchool(school.slug)) return;
    remove.disabled = false;
    if (error || !data?.length) {
      status.textContent = 'The live stream link could not be removed. Try again.';
      return;
    }
    show('');
    status.textContent = 'Live stream link removed. The button is off your school page.';
  };

  return {
    load() { status.textContent = ''; return load(); },
    reset() { request++; show(''); status.textContent = ''; },
    stop() { active = false; request++; form.onsubmit = input.oninput = remove.onclick = null; },
  };
}
