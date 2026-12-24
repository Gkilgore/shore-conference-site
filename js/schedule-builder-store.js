// Gives the signed-in builder only shared schedule operations; database rules enforce each role.
function startScheduleBuilderStore(client, { owner, onManage } = {}) {
  let removalAvailable = false;
  async function result(request) {
    const { data, error } = await request;
    if (error) throw new Error(error.code === '40001'
      ? 'Someone saved this schedule after you. Download a copy of yours, then open the latest from Saved schedules.'
      : error.code === '22023' ? error.message
        : error.code === '42501' ? 'This account cannot access that saved schedule.'
          : 'Saved schedules can’t be reached. Your work is still in this browser.');
    return data;
  }
  return {
    identity: owner,
    manage: onManage,
    get removalAvailable() { return removalAvailable; },
    async list() {
      let response = await client.from('schedule_builds').select('id,revision,state,document,updated_at,created_by_email').order('updated_at', { ascending: false });
      removalAvailable = !response.error;
      if (response.error && /created_by_email/.test(response.error.message ?? '')) {
        response = await client.from('schedule_builds').select('id,revision,state,document,updated_at').order('updated_at', { ascending: false });
      }
      return result(response);
    },
    get: id => result(client.from('schedule_builds').select('id,revision,state,document').eq('id', id).single()),
    save: (record, document) => result(client.rpc('save_schedule_build', {
      p_id: record?.id ?? null, p_revision: record?.revision ?? null, p_document: document,
    })),
    send: record => result(client.rpc('send_schedule_build', { p_id: record.id, p_revision: record.revision })),
    // How far each school has got with posting each sent schedule; null until the database has the update.
    async progress() {
      const { data, error } = await client.rpc('read_schedule_progress');
      return error || !Array.isArray(data) ? null : data;
    },
    // Emails the ADs of a sent schedule who haven't had an email about it. The schedule is already delivered, so a
    // problem here is only reported, in a sentence to show after the result.
    async email(id) {
      let result;
      try { result = await client.functions.invoke('schedule-email', { body: { build_id: id } }); } catch { /* Reported below. */ }
      const sent = result?.data?.sent;
      if (result && !result.error && Number.isInteger(sent)) {
        return { ok: true, text: sent ? sent + (sent === 1 ? ' AD was emailed.' : ' ADs were emailed.') : 'No ADs were left to email.' };
      }
      let reason = '';
      try { reason = (await result.error.context.json()).error ?? ''; } catch { /* The function gave no answer. */ }
      return { ok: false, text: 'The ADs weren’t all emailed' + (/set up/.test(reason) ? ' because email isn’t set up yet' : '') +
        '. They still see the schedule when they sign in.' };
    },
    remove: record => result(client.rpc('delete_schedule_build', { p_id: record.id, p_revision: record.revision })),
  };
}
