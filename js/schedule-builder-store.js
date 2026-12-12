// Gives the signed-in builder only shared schedule operations; database rules enforce each role.
function startScheduleBuilderStore(client) {
  async function result(request) {
    const { data, error } = await request;
    if (error) throw new Error(error.code === '40001'
      ? 'Someone changed this schedule. Back up your work and reopen the shared copy.'
      : error.code === '22023' ? error.message : 'Shared schedules are unavailable. Your browser work is still saved.');
    return data;
  }
  return {
    list: () => result(client.from('schedule_builds').select('id,revision,state,document,updated_at').order('updated_at', { ascending: false })),
    get: id => result(client.from('schedule_builds').select('id,revision,state,document').eq('id', id).single()),
    save: (record, document) => result(client.rpc('save_schedule_build', {
      p_id: record?.id ?? null, p_revision: record?.revision ?? null, p_document: document,
    })),
    send: record => result(client.rpc('send_schedule_build', { p_id: record.id, p_revision: record.revision })),
  };
}
