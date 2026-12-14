// An AD whose school is off the platform (Staff access → Using the platform) signs in to the Conference schedules
// tab: the school's divisional schedules from the conference, to print or download, and a "Turn on full access"
// request that goes to the conference office. The menu shows only tabs marked data-all-ads (admin.html); every other
// tab is hidden, and the database refuses their changes for an Off school. To give every AD another tab (say,
// conference information), mark its button and panel data-all-ads.
function startLimitedView(client, { layout, panel, tab = null, schoolName = slug => slug, onOpen = () => {} } = {}) {
  if (!layout || !panel) return { show() {}, hide() {} };
  const dateFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const stamp = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' });
  let school = null, games = [], access = null, requestNumber = 0, message = '', sending = false;

  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const time = value => {
    if (!value) return 'TBD';
    const [hour, minute] = value.split(':').map(Number);
    return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
  };
  const opponent = doc => doc.display_opponent || doc.opponent_name || schoolName(doc.opponent_school_id) || 'Opponent';
  // One schedule per team and division: "Girls Varsity Volleyball · B North".
  const scheduleName = row => [row.team_gender || row.document.gender, row.document.level, row.document.sport].filter(Boolean).join(' ') +
    (row.division ? ' · ' + row.division : '');
  const rowsFor = row => [dateFormat.format(new Date(row.document.game_date + 'T12:00:00Z')),
    row.document.home_away === 'Away' ? '@ ' + opponent(row.document) : 'vs. ' + opponent(row.document),
    row.document.home_away || '', time(row.document.start_time), row.document.location || 'TBD'];

  async function show(next) {
    school = next;
    layout.classList.add('is-limited');
    panel.hidden = false;
    if (tab) {
      tab.hidden = false;
      tab.setAttribute('aria-current', 'true');
      tab.onclick = () => { onOpen(); panel.hidden = false; tab.setAttribute('aria-current', 'true'); };
    }
    message = '';
    games = [];
    access = null;
    const request = ++requestNumber;
    render('Loading your conference schedules…');
    const [schedule, state] = await Promise.all([
      client.rpc('read_conference_schedule', { p_school: school.slug }),
      client.rpc('read_platform_access', { p_school: school.slug }),
    ]);
    if (request !== requestNumber) return;
    games = Array.isArray(schedule.data) ? schedule.data : [];
    access = state.data ?? null;
    render(schedule.error ? 'Your conference schedules could not load. Refresh to try again.' : '');
  }

  function hide() {
    requestNumber++;
    school = null;
    layout.classList.remove('is-limited');
    panel.hidden = true;
    panel.replaceChildren();
    if (tab) { tab.hidden = true; tab.removeAttribute?.('aria-current'); tab.onclick = null; }
  }

  async function ask() {
    if (sending || !school) return;
    sending = true;
    render('');
    const { data, error } = await client.rpc('request_platform_access', { p_school: school.slug });
    sending = false;
    if (error) message = 'Your request could not be sent. Check your connection and try again.';
    else { access = data; message = ''; }
    render('');
  }

  function download() {
    const quote = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const lines = [['Schedule', 'Date', 'Opponent', 'Home/Away', 'Time', 'Location'].map(quote).join(',')];
    for (const row of games) {
      const doc = row.document;
      lines.push([scheduleName(row), doc.game_date, opponent(doc), doc.home_away || '', doc.start_time ? time(doc.start_time) : 'TBD',
        doc.location || 'TBD'].map(quote).join(','));
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv' }));
    link.download = school.slug + '-conference-schedules.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function render(loading) {
    const parts = [node('h3', 'Conference schedules'),
      node('p', school.name + '’s divisional schedules from the Shore Conference. Print them or download a spreadsheet for your own calendar.', 'staff-hint')];

    // What full access adds, and the way to ask for it.
    const offer = node('section', '', 'limited-offer');
    offer.setAttribute('aria-label', 'Full access');
    offer.append(node('h4', 'Let the platform do the work'));
    const list = node('ul');
    for (const text of ['Finish all of these games at once: set your home time and gym once, and they post to your calendar',
      'Your school’s full calendar, kept public for families and subscribed phones',
      'Bus times, transportation sheets and reports in one place',
      'Changes reach the conference calendar and your opponents automatically']) list.append(node('li', text));
    offer.append(list);
    if (access?.request) {
      offer.append(node('p', '✓ Request sent ' + stamp.format(new Date(access.request.requested_at)) +
        '. The conference office will turn on full access.', 'limited-requested'));
    } else {
      const turnOn = node('button', sending ? 'Sending…' : 'Turn on full access', 'button primary');
      turnOn.type = 'button';
      turnOn.disabled = sending;
      turnOn.onclick = ask;
      offer.append(turnOn);
    }
    if (message) {
      const status = node('p', message, 'limited-status');
      status.setAttribute('role', 'status');
      offer.append(status);
    }
    parts.push(offer);

    const actions = node('div', '', 'limited-actions');
    const print = node('button', 'Print', 'button secondary');
    print.type = 'button';
    print.onclick = () => window.print();
    const save = node('button', 'Download spreadsheet', 'button secondary');
    save.type = 'button';
    save.onclick = download;
    print.disabled = save.disabled = !games.length;
    actions.append(print, save);
    parts.push(actions);

    if (loading) parts.push(node('p', loading, 'staff-hint'));
    else if (!games.length) parts.push(node('p', 'No divisional schedules have been shared with your school yet. They appear here as soon as the conference sends them.', 'staff-empty'));
    const groups = new Map();
    for (const row of games) {
      const name = scheduleName(row);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(row);
    }
    for (const [name, rows] of groups) {
      const group = node('section', '', 'limited-schedule');
      group.setAttribute('aria-label', name);
      group.append(node('h4', name + ' · ' + rows.length + (rows.length === 1 ? ' game' : ' games')));
      const table = node('table', '', 'limited-table');
      const head = node('tr');
      for (const label of ['Date', 'Opponent', 'Home/Away', 'Time', 'Location']) {
        const cell = node('th', label);
        cell.scope = 'col';
        head.append(cell);
      }
      const thead = node('thead');
      thead.append(head);
      const body = node('tbody');
      for (const row of rows) {
        const line = node('tr', '', row.document.home_away === 'Home' ? 'is-home' : '');
        for (const value of rowsFor(row)) line.append(node('td', value));
        body.append(line);
      }
      table.append(thead, body);
      const wrap = node('div', '', 'staff-table-wrap');
      wrap.append(table);
      group.append(wrap);
      parts.push(group);
    }
    panel.replaceChildren(...parts);
  }

  return { show, hide };
}
