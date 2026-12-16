// Private conference assignments, NOT POSTED until the AD approves them. The Schedule tab and My Teams each show a short
// notice per shared schedule ("The Girls Varsity Volleyball · B North divisional schedule has been shared from the
// conference…"). The Schedule tab's button goes to My Teams; My Teams' button opens that sport's team page, where the
// games are finished.
function startStaffBuilderInbox(client, { currentSchool, canEdit, openAssignment, openTeams = () => {}, openSport = () => false, games = () => [] }) {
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
      // Conference games on a day this team already plays (the conference sends regardless; the AD fixes them).
      const word = value => String(value ?? '').trim().toLowerCase();
      const sport = (value, gender) => word(value).replace(new RegExp('^' + word(gender) + ' '), '');
      const clashes = rows => rows.filter(row => {
        const doc = row.document, gender = row.team_gender || doc.gender;
        return games().some(game => game.game_date === doc.game_date && game.status !== 'Canceled' && game.teams &&
          word(game.teams.gender) === word(gender) && word(game.teams.level) === word(doc.level) &&
          sport(game.teams.sport, game.teams.gender) === sport(doc.sport, gender));
      }).length;
      // Both tabs show a short notice per schedule with games still to post. The Schedule tab's button goes to My Teams;
      // My Teams' button opens that sport's team page, where the games are finished. A Boys and Girls schedule is two
      // teams, so My Teams gives each its own notice.
      const [schedule, teams] = views;
      const open = groups.map(group => ({ group, left: matchups(group.rows).filter(row => !row.posted_at).length })).filter(item => item.left);
      const teamNotices = open.flatMap(({ group }) => {
        const genders = [...new Set(group.rows.filter(row => !row.posted_at).map(row => row.team_gender || row.document.gender))];
        return genders.map(gender => {
          const rows = group.rows.filter(row => !row.posted_at && (row.team_gender || row.document.gender) === gender);
          const doc = rows[0].document;
          return { name: [gender, doc.level, doc.sport].filter(Boolean).join(' ') + (doc.division ? ' \u00b7 ' + doc.division : ''),
            left: rows.length, first: rows[0], clashing: clashes(rows) };
        });
      });
      const notice = (list, name, left, where, label, action, clashing = 0) => {
        const item = document.createElement('li');
        item.className = 'builder-inbox-notice';
        const text = document.createElement('p');
        const strong = document.createElement('strong');
        strong.textContent = 'The ' + name + ' divisional schedule';
        text.append(strong, ' has been shared from the conference. ' + left + (left === 1 ? ' game' : ' games') +
          ' to finish and post' + where + '.');
        if (clashing) {
          text.append(' ', Object.assign(document.createElement('strong'), { className: 'builder-inbox-clash',
            textContent: clashing === 1 ? '1 lands on a day this team already plays.' : clashing + ' land on days this team already plays.' }));
        }
        const button = document.createElement('button'); button.type = 'button'; button.className = 'button primary';
        button.textContent = label;
        button.onclick = action;
        item.append(text, button);
        list.append(item);
      };
      schedule.panel.hidden = !open.length;
      for (const { group, left } of open) {
        notice(schedule.list, scheduleName(group), left, ' in My Teams', 'Go to My Teams', () => openTeams(),
          clashes(group.rows.filter(row => !row.posted_at)));
      }
      teams.panel.hidden = !teamNotices.length;
      for (const { name, left, first, clashing } of teamNotices) {
        notice(teams.list, name, left, ' on its sport page', 'Go to Sport Page', () => {
          if (!openSport(first)) openAssignment(first);
        }, clashing);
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
