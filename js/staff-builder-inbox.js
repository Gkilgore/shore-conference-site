// Lists a school's private conference assignments and opens its own game editor to finish them.
function startStaffBuilderInbox(client, { currentSchool, canEdit, openAssignment, openGame, games }) {
  const panel = document.getElementById('builder-inbox');
  const list = document.getElementById('builder-inbox-games');
  const status = document.getElementById('builder-inbox-status');
  let requestNumber = 0, stopped = false;
  return {
    reset() { requestNumber++; panel.hidden = true; list.replaceChildren(); },
    async load() {
      const request = ++requestNumber, school = currentSchool()?.slug;
      panel.hidden = true; list.replaceChildren();
      if (!school || !canEdit()) return;
      const { data, error } = await client.from('schedule_assignments')
        .select('id,revision,school_id,document,game_id,posted_at').eq('school_id', school).order('created_at');
      if (stopped || request !== requestNumber) return;
      // Missing installation must not break the existing school schedule.
      if (error) return;
      panel.hidden = !data.length;
      status.textContent = data.filter(row => !row.posted_at).length + ' assignments waiting for school approval.';
      for (const assignment of data) {
        const item = document.createElement('li'), name = document.createElement('strong');
        const doc = assignment.document;
        name.textContent = [doc.game_date, doc.sport, doc.gender, doc.level, doc.display_opponent || doc.opponent_name || doc.opponent_school_id].join(' · ');
        const state = document.createElement('span'); state.textContent = assignment.posted_at ? 'Added to school schedule' : 'Private assignment';
        const button = document.createElement('button'); button.type = 'button'; button.className = 'button secondary';
        button.textContent = assignment.game_id ? 'Open game' : 'Finish assignment';
        const game = games().find(game => game.id === assignment.game_id);
        button.disabled = Boolean(assignment.posted_at && !game);
        button.onclick = () => assignment.game_id ? openGame(game) : openAssignment(assignment);
        item.append(name, state, button); list.append(item);
      }
    },
    async save(assignment, input, post) {
      const { data, error } = await client.rpc('save_schedule_assignment', {
        p_id: assignment.id, p_revision: assignment.revision, p_document: input, p_post: post,
      });
      return { data: data?.game_id ?? null, error };
    },
    stop() { stopped = true; requestNumber++; panel.hidden = true; list.replaceChildren(); },
  };
}
