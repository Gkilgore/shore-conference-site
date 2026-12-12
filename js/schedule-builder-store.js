// Gives the signed-in builder only shared schedule operations; database rules enforce each role.
function startScheduleBuilderStore(client, { owner, onManage } = {}) {
  let removalAvailable = false;
  async function result(request) {
    const { data, error } = await request;
    if (error) throw new Error(error.code === '40001'
      ? 'Someone changed this schedule. Back up your work and reopen the shared copy.'
      : error.code === '22023' ? error.message
        : error.code === '42501' ? 'This account cannot access that saved schedule.'
          : 'Shared schedules are unavailable. Your browser work is still saved.');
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
    remove: record => result(client.rpc('delete_schedule_build', { p_id: record.id, p_revision: record.revision })),
  };
}
