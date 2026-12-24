// School settings → Schedule: whether this school runs its own schedule here or follows other schools' schedules. The
// school's AD, the conference office and site admins can change it (set_follows_schedules checks that). The public calendar
// function applies it (standing() in supabase/functions/public-calendar/calendar.mjs).
function startStaffFollowSchedules(client, { currentSchool }) {
  const form = document.getElementById('follow-form');
  const box = form.elements.follows_schedules;
  const save = form.querySelector('[type="submit"]');
  const status = document.getElementById('follow-status');
  const tab = document.getElementById('settings-tab-schedule');
  let busy = false, request = 0;

  // The tab stays out of the way before the database update, and for a school without its own schedule tools.
  function load() {
    request++;
    busy = false;
    const school = currentSchool();
    tab.hidden = typeof school?.follows_schedules !== 'boolean' || school.platform_access === false;
    box.checked = Boolean(school?.follows_schedules);
    box.disabled = save.disabled = false;
    status.textContent = '';
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const school = currentSchool();
    if (!school || busy) return;
    const current = request, on = box.checked;
    busy = box.disabled = save.disabled = true;
    status.textContent = 'Saving…';
    let error;
    try { ({ error } = await client.rpc('set_follows_schedules', { p_school: school.slug, p_on: on })); }
    catch (problem) { error = problem; }
    if (!error) school.follows_schedules = on;
    if (current !== request) return;
    busy = box.disabled = save.disabled = false;
    status.textContent = error ? 'The setting could not be saved. Check your connection and try again.'
      : on ? 'Saved. ' + school.name + ' now follows other schools\' schedules.'
        : 'Saved. ' + school.name + ' runs its own schedule here.';
  };

  return { load, stop() { request++; form.onsubmit = null; } };
}
