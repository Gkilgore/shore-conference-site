// Private conference assignments, NOT POSTED until the AD approves them. My Teams lists every game to finish, grouped
// by the schedule it came from. The Schedule tab shows only a short notice per shared schedule ("The Girls Varsity
// Volleyball · B North divisional schedule has been shared from the conference…") with a button to My Teams.
function startStaffBuilderInbox(client, { currentSchool, canEdit, openAssignment, openGame, games, openTeams = () => {} }) {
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
      // One group per schedule the conference sent (its build), in the order they arrived.
      const groups = [];
      for (const row of data) {
        let group = groups.find(item => item.build === row.build_id);
        if (!group) groups.push(group = { build: row.build_id, rows: [] });
        group.rows.push(row);
      }
      const scheduleName = group => {
        const doc = group.rows[0].document, genders = new Set(group.rows.map(row => row.team_gender || row.document.gender));
        const gender = genders.size > 1 ? 'Boys & Girls' : doc.gender;
        return [gender, doc.level, doc.sport].filter(Boolean).join(' ') + (doc.division ? ' \u00b7 ' + doc.division : '');
      };
      // A Boys and Girls pair still waiting counts as one game to finish.
      const matchups = rows => rows.filter(row => !row.partner || row.team_gender !== 'Girls' || row.posted_at || row.partner.posted_at);
      // Schedule tab: a short notice per schedule with games still to post.
      const [schedule, teams] = views;
      const open = groups.map(group => ({ group, left: matchups(group.rows).filter(row => !row.posted_at).length })).filter(item => item.left);
      schedule.panel.hidden = !open.length;
      schedule.status.textContent = '';
      for (const { group, left } of open) {
        const item = document.createElement('li');
        item.className = 'builder-inbox-notice';
        const text = document.createElement('p');
        const name = document.createElement('strong');
        name.textContent = 'The ' + scheduleName(group) + ' divisional schedule';
        text.append(name, ' has been shared from the conference. ' + left + (left === 1 ? ' game' : ' games') +
          ' to finish and post in My Teams.');
        const button = document.createElement('button'); button.type = 'button'; button.className = 'button primary';
        button.textContent = 'Go to My Teams';
        button.onclick = () => openTeams();
        item.append(text, button);
        schedule.list.append(item);
      }
      // My Teams: every game, under its schedule's name.
      for (const { panel, list, status } of [teams]) {
        panel.hidden = !data.length;
        status.textContent = waiting + (waiting === 1 ? ' game NOT POSTED' : ' games NOT POSTED') + ' — waiting for school approval.';
        for (const group of groups) {
          const heading = document.createElement('li');
          heading.className = 'builder-inbox-group';
          const left = matchups(group.rows).filter(row => !row.posted_at).length;
          heading.textContent = scheduleName(group) + ' divisional schedule \u00b7 ' + (left ? left + ' to finish' : 'all posted');
          list.append(heading);
        for (const assignment of group.rows) {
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
