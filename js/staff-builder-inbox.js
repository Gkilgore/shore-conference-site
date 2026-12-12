// Shows private conference assignments as NOT POSTED in My Teams and Schedule until the AD approves them.
function startStaffBuilderInbox(client, { currentSchool, canEdit, openAssignment, openGame, games }) {
  const views = ['builder-inbox', 'teams-builder-inbox'].map(id => ({
    panel: document.getElementById(id),
    list: document.getElementById(id + '-games'),
    status: document.getElementById(id + '-status'),
  }));
  let requestNumber = 0, stopped = false;
  let records = [];
  function clear() {
    records = [];
    for (const { panel, list, status } of views) {
      panel.hidden = true; list.replaceChildren(); status.textContent = '';
    }
  }
  return {
    reset() { requestNumber++; clear(); },
    async load() {
      const request = ++requestNumber, school = currentSchool()?.slug;
      clear();
      if (!school || !canEdit()) return;
      const { data, error } = await client.from('schedule_assignments')
        .select('id,revision,school_id,document,game_id,posted_at,build_id,match_id,team_gender').eq('school_id', school).order('created_at');
      if (stopped || request !== requestNumber || school !== currentSchool()?.slug || !canEdit()) return;
      // Missing installation must not break the existing school schedule.
      if (error) return;
      records = data;
      // A Boys and Girls schedule gives a school two assignments per matchup; the AD finishes them together.
      for (const row of data) row.partner = data.find(other => other !== row && other.build_id === row.build_id && other.match_id === row.match_id) ?? null;
      const waiting = data.filter(row => !row.posted_at).length;
      for (const { panel, list, status } of views) {
        panel.hidden = !data.length;
        status.textContent = waiting + (waiting === 1 ? ' game NOT POSTED' : ' games NOT POSTED') + ' — waiting for school approval.';
        for (const assignment of data) {
          // One row for a pair that is still waiting; the boys' assignment opens it.
          const pair = assignment.partner && !assignment.posted_at && !assignment.partner.posted_at;
          if (pair && assignment.team_gender !== 'Boys') continue;
          const item = document.createElement('li'), name = document.createElement('strong');
          const doc = assignment.document;
          name.textContent = [doc.game_date, doc.sport, pair ? 'Boys & Girls' : doc.gender, doc.level, doc.home_away,
            doc.display_opponent || doc.opponent_name || doc.opponent_school_id].filter(Boolean).join(' · ');
          const state = document.createElement('span');
          state.textContent = assignment.posted_at ? 'Added to school schedule' : 'NOT POSTED';
          state.className = assignment.posted_at ? 'committee-game-meta' : 'team-tag is-draft';
          const button = document.createElement('button'); button.type = 'button'; button.className = 'button secondary';
          button.textContent = assignment.game_id ? 'Open game' : 'Finish assignment';
          const game = games().find(game => game.id === assignment.game_id);
          button.disabled = Boolean(assignment.posted_at && !game);
          button.onclick = () => assignment.game_id ? openGame(game) : openAssignment(assignment);
          const actions = document.createElement('div'); actions.className = 'actions'; actions.append(button);
          item.append(name, state, actions); list.append(item);
        }
      }
    },
    async save(assignment, input, post) {
      const { data, error } = await client.rpc('save_schedule_assignment', {
        p_id: assignment.id, p_revision: assignment.revision, p_document: input, p_post: post,
      });
      return { data: data?.game_id ?? null, partner: data?.partner?.game_id ?? null, error };
    },
    pending: () => records.filter(row => !row.posted_at),
    stop() { stopped = true; requestNumber++; clear(); },
  };
}
