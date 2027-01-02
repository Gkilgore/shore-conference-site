// Runs staff schedule, transportation, settings (with social media), access tabs and the game editor.
function startStaffSchedule(client, invite) {
  const selector = document.getElementById('schedule-school');
  const preview = document.getElementById('view-as');
  const previewPanel = document.getElementById('role-preview');
  const previewStatus = document.getElementById('preview-status');
  const title = document.getElementById('workspace-title');
  const roleLabel = document.getElementById('workspace-role');
  const roleLabels = { ad: 'Athletic director', conference_office: 'Conference admin', site_admin: 'Site admin' };
  const publicLink = document.getElementById('public-page-link');
  const unpublishedBar = document.getElementById('unpublished-bar');
  const discardDialog = document.getElementById('discard-dialog');
  let unpublished = new Map();
  let unpublishedRemoved = 0;
  let dirty = false;
  let leave = null;
  const account = document.getElementById('workspace-account');
  const signedInAccount = account.textContent;
  const isSiteAdmin = invite.role === 'site_admin';
  const mayManageAccess = isSiteAdmin || invite.role === 'conference_office';
  // The conference office and site admins clean up the shared lists: saved schools and every school's venues.
  const listAdmin = mayManageAccess;
  const accessTab = document.getElementById('staff-access-tab');
  const accessPanel = document.getElementById('staff-access-workspace');
  let opponents;
  let opponentPicker;
  // The other teams in a multi-team event (+ Add another team in the editor).
  let extraOpponents;
  const access = startStaffAccess(client, invite, () => schools,
    () => (opponents?.directory() ?? []).filter(item => item.source !== 'custom'));
  const tournamentsTab = document.getElementById('staff-tournaments-tab');
  // Tournament tools are off for now, except the conference admin view uploading a finished schedule.
  // selectView shows the tab for that view only.
  tournamentsTab.hidden = true;
  const tournamentsPanel = document.getElementById('staff-tournaments-panel');
  const tournaments = startStaffTournaments(client, { schools: () => schools });
  // Conference documents: the conference admin view only, like Tournaments.
  const documentsTab = document.getElementById('staff-documents-tab');
  const documentsPanel = document.getElementById('staff-documents-panel');
  const documents = startStaffDocuments(client);
  const committeeTab = document.getElementById('staff-committee-tab');
  const committeePanel = document.getElementById('staff-committee-panel');
  const committeeFrame = document.getElementById('staff-committee-frame');
  const savedSchedulesTab = document.getElementById('staff-saved-schedules-tab');
  const savedSchedulesPanel = document.getElementById('staff-saved-schedules-panel');
  const meetsTab = document.getElementById('staff-meets-tab');
  const meetsPanel = document.getElementById('staff-meets-panel');
  // Conference meets read the school list when the tab opens.
  const meets = startStaffMeets(client, { schools: () => schools });
  const builderOwner = invite.email.trim().toLowerCase();
  const builderStore = startScheduleBuilderStore(client, { owner: builderOwner, onManage: () => savedSchedulesTab.click() });
  let queuedSavedBuild;
  const savedSchedules = startStaffSavedSchedules(builderStore, {
    owner: () => builderOwner, canManageAll: () => conferenceView(), canBuild: () => conferenceView(),
    openBuild: id => { queuedSavedBuild = id; committeeTab.click(); },
    onDeleted: id => committeeFrame.contentWindow?.discardScheduleBuilderSave?.(id),
  });
  // Website updates: the conference admin view edits the public Information page, like Documents.
  const websiteTab = document.getElementById('staff-website-tab');
  // AD Resources: every AD (on the platform or not) and the conference office, for conference business such as Gold Pass.
  const adResourcesTab = document.getElementById('staff-ad-resources-tab');
  const adResourcesPanel = document.getElementById('staff-ad-resources-panel');
  const goldPass = typeof startGoldPass === 'function' && adResourcesPanel
    ? startGoldPass(client, document.getElementById('gold-pass'), {
      currentSchool: () => conferenceView() ? null : currentSchool(), adName: () => invite.name ?? '',
      officeView: () => conferenceView(), previewing: () => isSiteAdmin && Boolean(preview.value),
    })
    : { load() {}, reset() {} };
  // The conference office and site admins (not while previewing an AD) edit the Quick Chart in place.
  // SCT Rules and Regulations: each season's sports, a pop-up per sport (staff only). The conference office view
  // uploads each sport's rules PDF; everyone else opens it.
  const sctRules = typeof startSctRules === 'function'
    ? startSctRules(document.getElementById('sct-rules'), { client, canEdit: () => conferenceView() })
    : { render() {}, reset() {} };
  const quickChart = typeof startQuickChart === 'function'
    ? startQuickChart(document.getElementById('quick-chart'), { client, canEdit: () => conferenceView(),
      onSaved: chart => tournamentEditor.followChart?.(chart) })
    : { render() {}, reset() {} };
  const websitePanel = document.getElementById('staff-website-panel');
  const website = startStaffWebsite(client);
  // Its Shore Conference Athletic Hall of Fame section: edited the same way as About, as its own site page.
  const hallOfFame = startStaffWebsite(client, { slug: 'hall-of-fame', prefix: 'hof', editorId: 'website-hall-of-fame-editor',
    defaults: typeof hallOfFameDefaultBlocks !== 'undefined' ? hallOfFameDefaultBlocks : [] });
  const njcom = startStaffNjcom(client, () => schools);
  // Conference-wide alignments live in their own sidebar workspace.
  const divisionsTab = document.getElementById('staff-divisions-tab');
  const divisionsPanel = document.getElementById('staff-divisions-panel');
  const divisionsEditor = startStaffDivisions(client, { onPublished: () => startPublicDivisionEdits() });
  // The Tournaments tab's editor: each sport's season, regulations, bracket and past champions.
  const tournamentEditor = typeof startStaffTournamentEditor === 'function' ? startStaffTournamentEditor(client, {
    chart: () => quickChart.current?.(), ensureChart: () => quickChart.ensure?.(), openChart: () => openAdResources(),
  }) : { open() {}, stop() {} };
  // Tournaments: the conference office's own tab for each sport's tournament page (it used to sit in Website updates).
  const tournamentPagesTab = document.getElementById('staff-tournament-pages-tab');
  const tournamentPagesPanel = document.getElementById('staff-tournament-pages-panel');
  const status = document.getElementById('schedule-status');
  const list = document.getElementById('schedule-games');
  const calendarTarget = document.getElementById('calendar');
  const scheduleList = document.getElementById('schedule-list');
  const addGame = document.getElementById('add-calendar-game');
  const scheduleTab = document.getElementById('staff-schedule-tab');
  // Overview: every workspace opens here. A school's shows its games; the conference views show the office's own list.
  const startTab = document.getElementById('staff-start-tab');
  const startPanel = document.getElementById('staff-start-panel');
  let scheduleState = 'loading';
  let officeStart = { office: true, ready: false }, officeRequest = 0, startFor = null;
  const opponentsTab = document.getElementById('staff-opponents-tab');
  const opponentsPanel = document.getElementById('staff-opponents-panel');
  const venuesTab = document.getElementById('staff-venues-tab');
  const venuesPanel = document.getElementById('staff-venues-panel');
  const gamesFeedback = document.getElementById('games-feedback');
  const importSection = document.getElementById('import-section');
  const importTitle = document.getElementById('import-title');
  const importHint = document.getElementById('import-hint');
  const teamAddToggle = document.getElementById('team-add-toggle');
  const teamForm = document.getElementById('team-form');
  // The team an import is for, when it was started from that team in My Teams; null for a file of many teams.
  let importTeam = null;
  const teamsTab = document.getElementById('staff-teams-tab');
  const teamsPanel = document.getElementById('staff-teams-panel');
  // Where the game editor was opened from, so closing it returns there.
  let conferenceTheme = false;
  const schedulePanel = document.getElementById('staff-schedule-panel');
  const scheduleTitle = document.getElementById('schedule-title');
  const scheduleFeedback = document.getElementById('schedule-feedback');
  const closeEditor = document.getElementById('close-game-editor');
  const transportationTab = document.getElementById('staff-transportation-tab');
  const reportsTab = document.getElementById('staff-reports-tab');
  const reportsPanel = document.getElementById('staff-reports-panel');
  const transportationPanel = document.getElementById('staff-transportation-panel');
  const transportationTitle = document.getElementById('transportation-title');
  const settingsTab = document.getElementById('staff-settings-tab');
  const settingsPanel = document.getElementById('staff-settings-panel');
  // The conference office's Schedule / School settings switch under its Schools tab.
  const officeSwitch = document.getElementById('office-school-switch');
  const settingsTitle = document.getElementById('settings-title');
  // Social media links sit under School settings: every role can edit them, each for the schools Supabase allows.
  const social = startStaffSocial(client, { currentSchool: () => currentSchool() });
  // The live stream link sits beside it, with the same access.
  const liveStream = startStaffLiveStream(client, { currentSchool: () => currentSchool() });
  // School info (photo, address, athletic director) has the same access.
  const schoolInfo = startStaffSchoolInfo(client, { currentSchool: () => currentSchool(),
    signedIn: () => invite.role === 'ad' ? { name: invite.name, email: invite.email } : null });
  // Whether the school runs its own schedule or follows other schools' has the same access.
  const followSchedules = startStaffFollowSchedules(client, { currentSchool: () => currentSchool() });
  const filterForm = document.getElementById('staff-filters');
  const filterFields = filterForm.elements;
  const filterCount = document.getElementById('staff-filter-count');
  const filtersToggle = document.getElementById('staff-filters-toggle');
  const currentSchool = () => schools.find(school => school.slug === selector.value);
  const overview = startStaffOverview(client, {
    currentSchool, gameTitle, canEdit: () => canEdit,
    openEditor: game => openEditor(game),
    onLinks: () => { teams.render(); start.render(); },
  });
  const coachesTab = document.getElementById('staff-coaches-tab');
  const coachesPanel = document.getElementById('staff-coaches-panel');
  const coachesTitle = document.getElementById('coaches-title');
  const coachList = startStaffCoaches(client, { currentSchool, schools: () => schools, existingGames: () => allGames });
  const coachImport = startCoachImport(client, {
    currentSchool, coaches: () => coachList.coaches(), onImported: () => coachList.load(),
  });
  let importer;
  // Conference admins and site admins keep the Shore Conference logo and colors on every tab.
  let viewRole = invite.role;
  const conferenceView = () => viewRole === 'conference_office' || (isSiteAdmin && !preview.value);
  const workspaceSchool = () => conferenceView() ? null : currentSchool();
  const settings = startStaffSettings(client, currentSchool, () => applySchoolTheme(client, workspaceSchool()));
  const publication = startStaffPublication(client, currentSchool, {
    canEdit: () => canEdit, schools: () => schools,
    onPublished: withdrawn => {
      showUnpublished();
      start.render();
      if (calendar) showCalendar(visibleGames());
      // Posting a held-back schedule or taking one down, from Teams.
      feedback(withdrawn ? 'Schedule taken down. Families no longer see it.' : 'Schedule posted.');
      teams.render();
    },
  });
  // Transportation's bus sheet: each changed row saves through the game's normal save, then posts and emails as usual.
  const busSheet = startStaffBusSheet({
    games: () => allGames, currentSchool: () => currentSchool(),
    schoolName: slug => schools.find(school => school.slug === slug)?.name ?? '',
    save: saveBus, reload: () => loadGames(),
  });
  const reports = startStaffReports({
    games: () => allGames, currentSchool: () => currentSchool(), canEdit: () => canEdit,
    schoolName: slug => schools.find(school => school.slug === slug)?.name ?? '',
  });
  const start = startStaffStart(startPanel, {
    read: () => conferenceView() ? officeStart : ({ ready: scheduleState === 'ready', failed: scheduleState === 'failed', games: allGames,
      assignments: builderInbox.pending(), unposted: unpublished.size + unpublishedRemoved,
      differs: game => teams.otherListing(game), checking: overview.links() === null, checkFailed: overview.links() === 'unavailable' }),
    title: game => gameTitle(game),
    opponent: game => matchupOpponents(game, schoolNameOf(game.opponent_school_id) || game.opponent_name || 'Opponent', schoolNameOf),
    chart: () => quickChart.current?.(),
    actions: {
      add: () => addGameFor(null), game: game => openEditor(game), schedule: () => showSchedule(true), chart: () => openAdResources(),
      // The team is picked first: opening My Teams reloads the assignments, and this one would no longer be found.
      assignments: () => { const first = builderInbox.pending()[0]; if (first) teams.openForAssignment(first); openTeams(); },
      unposted: () => { teams.openForUnposted(); openTeams(); },
      different: item => openEditor(item.games[0]),
      buses: () => { openTransportation(); busSheet.showMissing(); },
      // The conference office's Overview.
      requests: () => { accessTab.click(); document.getElementById('staff-access-platform')?.scrollIntoView?.({ block: 'start' }); },
      goldPass: () => { openAdResources(); showAdResourcesSection('gold-pass'); },
      drafts: () => savedSchedulesTab.click(), builder: () => committeeTab.click(),
      sent: row => { openSavedSchedules(); savedSchedules.showSent(row?.id); },
    },
  });
  const teams = startStaffTeams(client, {
    currentSchool,
    assignments: () => builderInbox.pending(), openAssignment,
    homeVenues: () => venues.homeNames(), venuesFor: slug => venues.namesFor(slug), finishAssignments,
    games: () => allGames, groups: () => canEdit ? publication.groups() : [], states: () => publication.states(),
    links: () => overview.links(), coaches: () => null,
    schoolName: slug => schools.find(school => school.slug === slug)?.name,
    followsSchedules: slug => Boolean(schools.find(school => school.slug === slug)?.follows_schedules),
    filterValues: () => Object.fromEntries(new FormData(filterForm)),
    openGame: game => openEditor(game),
    addGame: team => addGameFor(team),
    importFor: team => startImport(team),
    // Copy schedule from a team's page starts with that team chosen.
    copyFor: team => copySchedule.open(team),
    reviewTeam: key => publication.reviewTeam(key),
    unpublishTeam: key => publication.reviewTeam(key, true),
    // Post season: every team in the season on screen with games not yet public, in one review.
    postSeason: (season, year, label) => publication.reviewSeason(season, year, label),
    editCoach: id => { openCoaches(false); coachList.edit(id); },
    addCoach: team => { openCoaches(false); coachList.addFor(team); },
  });
  const copySchedule = startStaffCopySchedule(client, {
    currentSchool,
    teams: () => teams.all(),
    games: () => allGames,
    homeVenues: () => venues.homeNames(),
    post: ids => publication.post(ids),
    onCopied: (copied, failed, posted) => {
      feedback(copied + ' game' + (copied === 1 ? '' : 's') + ' copied' + (failed ? '. ' + failed + ' failed.' : '.') +
        (posted && !posted.ok ? ' They are saved but not posted. Open My Teams and choose Post schedule.'
          : posted?.held?.length ? ' Open My Teams and choose Post schedule for ' + posted.held.join(', ') + '.' : ''));
      loadGames();
      teams.render();
    },
  });
  importer = startStaffImport(client, {
    currentSchool, schools: () => schools, opponents: () => opponents.directory(), existingGames: () => allGames,
    onImported: date => { feedback(''); loadGames(date); },
    post: ids => publication.post(ids),
    sendTransportationEmail: id => transportation.sendForSavedGame(id),
    getSelectedTeam: () => importTeam,
  });
  // Add game starts with a team filled in: the team open in My Teams, or the team picked in the Schedule filters.
  function addGameFor(team) {
    openEditor(null);
    if (!team) return;
    // Rebuild the dropdowns for this team: the empty editor has no gender or level options to pick from.
    refreshGameSports({ sport: team.sport, gender: team.gender, level: team.level, season: team.season });
    fields.game_date.focus();
  }
  function feedback(text) {
    scheduleFeedback.textContent = text;
    gamesFeedback.textContent = text;
    teams.setStatus(text);
  }
  const transportation = startStaffTransportation(client, invite,
    () => schools.find(school => school.slug === selector.value), gameName);
  const form = document.getElementById('game-form');
  const editorDialog = document.getElementById('game-editor');
  const formStatus = document.getElementById('game-form-status');
  const fields = form.elements;
  const gameSportHint = document.getElementById('game-sport-hint');
  const startTimeTbd = document.getElementById('start-time-tbd');
  const homeNeedsBus = document.getElementById('home-needs-bus');
  const saveButton = form.querySelector('#save-draft');
  const saveAnother = document.getElementById('save-add-another');
  const venues = startStaffVenues(client, { currentSchool, schools: () => schools, fields, listAdmin });
  opponents = startStaffOpponents(client, {
    currentSchool, onChanged: () => { opponentPicker?.refresh(); extraOpponents?.refresh(); },
  });
  opponentPicker = startStaffOpponentPicker({
    currentSchool, directory: () => opponents.directory(),
    saveSchool: (name, address) => opponents.saveSchool(name, address),
    onSelect: item => {
      const selected = opponentSelection(item);
      fields.opponent_school_id.value = selected.opponent_school_id ?? '';
      fields.opponent_directory_slug.value = selected.opponent_directory_slug ?? '';
      fields.opponent_name.value = selected.opponent_name ?? '';
      if (item) {
        fields.location.value = opponentAwayVenue(fields.home_away.value, fields.location.value, item);
        venues.sync(fields.location.value);
      }
    },
  });
  extraOpponents = startStaffExtraOpponents({
    currentSchool, directory: () => opponents.directory(),
    saveSchool: (name, address) => opponents.saveSchool(name, address),
    resolve: savedOpponentItem,
    onChange: () => { dirty = true; },
  });
  let canEdit = invite.role !== 'conference_office';
  const options = (schools) => schools.map(school => new Option(school.name, school.slug));
  const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const weekdayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  let calendar;
  let showDetails;
  let calendarGames = [];
  let stopFollowingView = () => {};
  let schools = [];
  let allGames = [];
  let showEarlier = false;
  let activeGame = null;
  let activeAssignment = null;
  const postAssignment = document.getElementById('post-assignment');
  const limitedView = typeof startLimitedView === 'function' ? startLimitedView(client, {
    layout: document.querySelector('.staff-layout'), panel: document.getElementById('staff-limited-panel'),
    tab: document.getElementById('staff-conference-schedules-tab'),
    // Opening Conference schedules closes AD Resources, the Off view's other tab.
    onOpen: () => { if (adResourcesPanel) { adResourcesPanel.hidden = true; adResourcesTab.removeAttribute('aria-current'); } },
    schoolName: slug => schools.find(item => item.slug === slug)?.name ?? opponents.directory?.().find(item => item.slug === slug)?.name ?? slug,
  }) : { show() {}, hide() {} };
  const builderInbox = startStaffBuilderInbox(client, { currentSchool, canEdit: () => canEdit, openTeams: () => teamsTab.click(),
    openSport: assignment => teams.openForAssignment(assignment),
    games: () => allGames, openGame: game => openEditor(game), openAssignment });
  committeeFrame.onload = async () => {
    if (stopped || !conferenceView()) return;
    await committeeFrame.contentWindow?.connectScheduleBuilder?.(builderStore);
    if (!stopped && conferenceView()) openQueuedSavedBuild();
  };
  let loadNumber = 0;
  let stopped = false;

  previewPanel.hidden = !isSiteAdmin;
  preview.replaceChildren(new Option('Site admin (my workspace)', ''));
  preview.disabled = true;
  previewStatus.textContent = '';
  selector.replaceChildren();
  list.replaceChildren();
  list.hidden = false;
  calendarTarget.hidden = true;
  addGame.hidden = true;
  transportationTab.hidden = true;
  settingsTab.hidden = true;
  coachesTab.hidden = true;
  selector.disabled = true;
  form.hidden = true;
  openStart(false);
  status.textContent = 'Loading schools…';
  loadSchools();
  opponents.loadDirectory();

  async function loadSchools() {
    // Every column: the branding ones (color, logo) arrive with their migration, and naming a missing one fails the
    // whole request. platform_access (Staff access → Using the platform) decides the limited page below.
    const { data, error } = await client.from('schools').select('*').order('name');
    if (stopped) return;
    if (error) {
      showSchedule();
      status.textContent = 'The school list could not load. Refresh to try again.';
      return;
    }
    schools = data;
    venues.load();
    if (isSiteAdmin) {
      preview.add(new Option('Conference office', 'office'));
      for (const school of schools) preview.add(new Option(school.name + ' AD', 'ad:' + school.slug));
      preview.disabled = false;
    }
    selectView();
    addressReady = true;
    openFromAddress();
  }

  // Each tab has its own address (admin.html#teams), so the browser's Back and Forward buttons move
  // between tabs instead of leaving the dashboard, and a refresh reopens the same tab.
  // Only these names are read from the address; anything else, such as a sign-in reply, is left alone.
  // "games" was the old Schedule table; its address now opens the Schedule tab. "opponents" was the Saved schools tab:
  // it is now a section of School settings (December 2026), and its address opens that section (see openFromAddress).
  const addressTabs = { overview: startTab, schedule: scheduleTab, games: scheduleTab, teams: teamsTab,
    transportation: transportationTab, reports: reportsTab, settings: settingsTab, 'bracket-builder': tournamentsTab, tournaments: tournamentsTab,
    documents: documentsTab, divisions: divisionsTab, 'tournament-pages': tournamentPagesTab, 'ad-resources': adResourcesTab, committee: committeeTab, 'saved-schedules': savedSchedulesTab, meets: meetsTab, website: websiteTab, access: accessTab,
    venues: venuesTab };
  const page = typeof window !== 'undefined' && typeof location !== 'undefined' && window.history?.pushState ? window : null;
  let addressReady = false;
  // The tab with no name in the address: Overview, except for a school with no Overview (off the platform).
  const homeName = () => hasStart() ? 'overview' : 'schedule';
  const addressName = () => {
    const name = location.hash.slice(1) === 'opponents' && !listAdmin ? 'settings' : location.hash.slice(1);
    return name in addressTabs ? name : location.hash ? null : homeName();
  };
  // School settings keeps its own address when the conference office opens it under the Schools tab.
  const currentTabName = () => !settingsPanel.hidden ? 'settings'
    : Object.keys(addressTabs).find(name => addressTabs[name].getAttribute?.('aria-current'));
  // Runs after a tab opens: adds the tab to the browser history unless the address already names it.
  function syncAddress() {
    if (!page || !addressReady || stopped) return;
    const name = currentTabName();
    if (!name || name === addressName()) return;
    page.history.pushState(null, '', name === homeName() ? location.pathname + location.search : '#' + name);
  }
  // Runs on Back, Forward and first load: opens the tab the address names, if this account has it.
  // The tab's own click runs, so the unsaved-changes question still appears.
  function openFromAddress() {
    if (!page || !addressReady || stopped) return;
    const name = addressName();
    const tab = name && addressTabs[name];
    if (name === 'settings' && settingsTab.hidden && conferenceView()) {
      if (currentTabName() !== 'settings') openSettings();
      return;
    }
    if (!tab || tab.hidden || tab.disabled || name === currentTabName()) return;
    if (location.hash === '#opponents' && (canEdit || listAdmin)) {
      openOpponents();
      return;
    }
    tab.click();
  }
  page?.addEventListener('popstate', openFromAddress);
  page?.addEventListener('shore:divisions-updated', showTeamInfo);
  if (typeof startPublicDivisionEdits === 'function') startPublicDivisionEdits();
  // Leaving the page with buses typed but not saved asks first.
  const warnUnsavedBuses = event => { if (busSheet.dirty()) { event.preventDefault(); event.returnValue = ''; } };
  page?.addEventListener('beforeunload', warnUnsavedBuses);

  function syncStartTime() {
    const isTbd = startTimeTbd.checked;
    fields.start_time.disabled = isTbd;
    fields.start_time.required = !isTbd;
    if (isTbd) fields.start_time.value = '';
  }

  function refreshGameSports(preferredTeam = {}) {
    const state = teams.loadState();
    const listedTeams = teams.listedTeams();
    const sports = teams.sports();
    if (preferredTeam.sport && !sports.includes(preferredTeam.sport)) sports.push(preferredTeam.sport);
    sports.sort((first, second) => first.localeCompare(second));
    const prompt = state === 'error' ? 'Team list unavailable'
      : state === 'loading' ? 'Loading listed sports…'
        : sports.length ? 'Choose a sport' : 'Add a team in My Teams first';
    fields.sport.replaceChildren(new Option(prompt, ''), ...sports.map(sport => new Option(sport, sport)));
    fields.sport.value = preferredTeam.sport && sports.includes(preferredTeam.sport) ? preferredTeam.sport : '';
    fields.sport.disabled = state !== 'ready' || !sports.length;

    // A team known only from its games or posting records may be missing from the list; keep it choosable.
    const preferredListed = preferredTeam.sport === fields.sport.value && preferredTeam.gender && preferredTeam.level;
    const sportTeams = listedTeams.filter(team => team.sport === fields.sport.value)
      .concat(preferredListed && !listedTeams.some(team => team.sport === preferredTeam.sport &&
        team.gender === preferredTeam.gender && team.level === preferredTeam.level)
        ? [{ sport: preferredTeam.sport, gender: preferredTeam.gender, level: preferredTeam.level, season: preferredTeam.season }] : []);
    const genders = [...new Set(sportTeams.map(team => team.gender))]
      .sort((first, second) => ['Boys', 'Girls', 'Coed'].indexOf(first) - ['Boys', 'Girls', 'Coed'].indexOf(second));
    fields.gender.replaceChildren(...genders.map(gender => new Option(gender, gender)));
    fields.gender.value = genders.includes(preferredTeam.gender) ? preferredTeam.gender : genders[0] ?? '';
    fields.gender.disabled = state !== 'ready' || !genders.length;

    const levels = [...new Set(sportTeams.filter(team => team.gender === fields.gender.value).map(team => team.level))]
      .sort((first, second) => ['Varsity', 'JV', 'Freshman'].indexOf(first) - ['Varsity', 'JV', 'Freshman'].indexOf(second));
    fields.level.replaceChildren(...levels.map(level => new Option(level, level)));
    fields.level.value = levels.includes(preferredTeam.level) ? preferredTeam.level : levels[0] ?? '';
    fields.level.disabled = state !== 'ready' || !levels.length;

    const seasons = sportTeams.filter(team => team.gender === fields.gender.value && team.level === fields.level.value);
    const conventionalSeason = typeof seasonOf === 'function' ? seasonOf(fields.sport.value, fields.gender.value) : '';
    const selectedTeam = seasons.find(team => team.season === preferredTeam.season) ??
      seasons.find(team => team.season === conventionalSeason) ?? seasons[0];
    fields.season.value = selectedTeam?.season ?? '';

    gameSportHint.hidden = state === 'ready' && sports.length > 0;
    gameSportHint.textContent = state === 'error' ? 'Your team list could not load. Refresh before adding a game.'
      : state === 'loading' ? 'Loading sports from your team list…'
        : 'Add a team in My Teams before adding a game.';
  }

  fields.sport.addEventListener('change', () => refreshGameSports({
    sport: fields.sport.value, gender: fields.gender.value, level: fields.level.value,
  }));
  fields.gender.addEventListener('change', () => refreshGameSports({
    sport: fields.sport.value, gender: fields.gender.value, level: fields.level.value,
  }));
  fields.level.addEventListener('change', () => refreshGameSports({
    sport: fields.sport.value, gender: fields.gender.value, level: fields.level.value,
  }));

  startTimeTbd.onchange = syncStartTime;

  function selectView() {
    savedSchedules.reset();
    const choice = isSiteAdmin ? preview.value : '';
    document.getElementById('workspace').classList.toggle('is-role-preview', Boolean(choice));
    const schoolId = choice.startsWith('ad:') ? choice.slice(3) : invite.school_id;
    const role = viewRole = choice === 'office' ? 'conference_office' : choice.startsWith('ad:') ? 'ad' : invite.role;
    accessTab.hidden = !mayManageAccess || Boolean(choice);
    // School previews do not have the conference bracket tools. Documents stay in Website updates.
    // Bracket Builder is hidden from the conference office view for now (Alexa, December 15). Its code stays; showing it
    // again is tournamentsTab.hidden = !conferenceView().
    tournamentsTab.hidden = true;
    documentsTab.hidden = true;
    committeeTab.hidden = !conferenceView();
    for (const heading of document.querySelectorAll('[data-office-group]')) heading.hidden = !conferenceView();
    // Saved schedules holds Schedule Builder saves, which only the conference view builds; a school's view doesn't get it.
    savedSchedulesTab.hidden = !conferenceView();
    // Meets is hidden for now (Alexa, December 15). Its code and database stay, so showing it again is this one line:
    // meetsTab.hidden = !conferenceView();
    meetsTab.hidden = true;
    divisionsTab.hidden = !conferenceView();
    websiteTab.hidden = role !== 'conference_office';
    tournamentPagesTab.hidden = role !== 'conference_office';
    if (adResourcesTab) adResourcesTab.hidden = !['ad', 'conference_office', 'site_admin'].includes(role);
    goldPass.reset();
    quickChart.reset();
    sctRules.reset();
    labelScheduleTab();
    njcom.setAccess(isSiteAdmin && role === 'conference_office');
    if ((tournamentsTab.hidden && !tournamentsPanel.hidden) || (documentsTab.hidden && !documentsPanel.hidden) ||
      (committeeTab.hidden && !committeePanel.hidden) || (divisionsTab.hidden && !divisionsPanel.hidden) || (tournamentPagesTab.hidden && !tournamentPagesPanel.hidden) ||
      (meetsTab.hidden && !meetsPanel.hidden) || (savedSchedulesTab.hidden && !savedSchedulesPanel.hidden) ||
      (websiteTab.hidden && !websitePanel.hidden)) showSchedule(true);
    access.reset();
    const school = schools.find(item => item.slug === schoolId);
    canEdit = role !== 'conference_office';
    // Saved schools and venues: each AD keeps their own in School settings. The office's tabs for every school's lists are
    // hidden for now (Alexa, December 15); showing them again is opponentsTab.hidden = venuesTab.hidden = !listAdmin.
    opponentsTab.hidden = venuesTab.hidden = true;
    roleLabel.textContent = roleLabels[role];
    title.textContent = roleLabels[role];
    account.textContent = choice ? '' : signedInAccount;
    previewStatus.textContent = choice === 'office'
      ? 'Viewing as the conference office. School schedules are read-only.'
      : choice && school
        ? 'Viewing as the ' + school.name + ' AD. Anything you save changes the real schedule.'
        : '';
    const allowed = role === 'ad' ? schools.filter(item => item.slug === schoolId) : schools;
    selector.replaceChildren(...options(allowed));
    selector.disabled = allowed.length < 2;
    // An AD has one school, already named in the heading, so the picker would be a dead control.
    selector.parentElement.classList.toggle('is-single', allowed.length < 2);
    if (allowed.length) selectSchool();
    else { showSchedule(); status.textContent = 'No school is assigned to this account.'; }
  }

  // A saved opponent (the game's first, or one of its extra teams) as the school search shows it.
  function savedOpponentItem(saved) {
    const savedSlug = saved?.opponent_directory_slug || saved?.opponent_school_id;
    return savedSlug
      ? opponents.entry(savedSlug) ?? (schools.find(school => school.slug === savedSlug
        && school.is_conference_member)
        ? { ...schools.find(school => school.slug === savedSlug), source: 'conference' }
        : null) ?? (saved?.opponent_name
        ? { slug: savedSlug, name: saved.opponent_name, source: 'custom' } : null)
      : saved?.opponent_name ? { name: saved.opponent_name } : null;
  }
  function syncOpponentOptions(game = activeGame) {
    opponentPicker.set(savedOpponentItem(game));
    extraOpponents.set(game?.game_opponents ?? []);
  }

  function edit(game) {
    activeAssignment = null;
    postAssignment.hidden = true;
    saveButton.textContent = 'Save game';
    saveButton.formNoValidate = false;
    activeGame = game;
    form.reset();
    formStatus.textContent = '';
    refreshGameSports(game?.teams ?? {});
    document.getElementById('game-form-title').textContent = game ? 'Edit game' : 'Add a game';
    // Say whose game this is and whether families can see it, so nobody edits the wrong record.
    const state = game ? unpublished.get(game.id) : null;
    document.getElementById('game-form-context').textContent = [currentSchool()?.name,
      game ? gameName(game) : 'New game',
      game ? weekdayFormat.format(new Date(game.game_date + 'T12:00')) : '',
      !game ? '' : state === 'Draft' ? 'Not posted' : state === 'Changed' ? 'Has a change that isn’t posted' : 'Posted',
      game?.divisional ? 'Divisional' : '',
    ].filter(Boolean).join(' · ');
    dirty = false;
    // Divisional games come from the conference schedule: ADs change any detail but can't delete them.
    document.getElementById('delete-game').hidden = !game || (game.divisional && !isSiteAdmin);
    // Adding games one after another (a season's schedule from the scheduling meeting): only for new games.
    saveAnother.hidden = Boolean(game);
    if (game) {
      const bus = game.transportation;
      const values = { ...game, ...game.teams, ...bus, notes: game.notes, transport_notes: bus?.notes };
      for (const field of fields) {
        if (field.name === 'opponent_school_id') continue;
        if (!field.name || !Object.hasOwn(values, field.name)) continue;
        if (field.type === 'checkbox') field.checked = Boolean(values[field.name]);
        // Game or scrimmage: two radio buttons sharing a name; a game saved before types existed is a game.
        else if (field.type === 'radio') field.checked = field.value === (values[field.name] ?? 'Game');
        else field.value = values[field.name] ?? '';
      }
    }
    syncOpponentOptions(game);
    startTimeTbd.checked = Boolean(game && !game.start_time);
    syncStartTime();
    syncStatusHint();
    venues.sync(game?.location ?? '');
    transportation.setPreview(game, true);
    homeNeedsBus.checked = fields.home_away.value === 'Home' &&
      (hasBusDetails() || venues.needsBus(fields.location.value));
    syncBusSection();
  }

  // Away games always have bus fields. A home game has them when it needs a bus: its venue is marked
  // off-site in School settings (ticked automatically) or the AD ticks the box for a one-off.
  function hasBusDetails() {
    return ['bus_departure', 'pickup_location', 'early_dismissal_time', 'return_time', 'transport_notes']
      .some(name => fields[name]?.value);
  }
  function syncBusSection({ venueChanged = false } = {}) {
    const home = fields.home_away.value === 'Home';
    if (home && venueChanged) homeNeedsBus.checked = venues.needsBus(fields.location.value) || hasBusDetails();
    document.getElementById('home-bus-toggle').hidden = !home;
    document.getElementById('game-transportation-fieldset').hidden = !(fields.home_away.value === 'Away' ||
      (home && homeNeedsBus.checked));
  }

  const busNotTold = 'This game has a bus. The transportation contacts aren’t emailed about this, so let them know.';
  function syncStatusHint() {
    document.getElementById('status-hint').textContent = fields.status.value === 'Postponed'
      ? 'Postponed: leave the original date for now. When the new date is set, change Date and switch Status back to Scheduled.'
      : fields.status.value === 'Canceled' ? (activeGame?.divisional
        ? 'Canceled: families see this game marked Canceled. Divisional games stay on the schedule; only the conference office can remove one.'
        : 'Canceled: families see this game marked Canceled. To remove a game entered by mistake, use Delete game.') : '';
    // Bus emails go out for Scheduled games only (saveGame), so nobody is told when a bus is no longer needed.
    if (fields.status.value !== 'Scheduled' && activeGame?.transportation?.bus_departure) {
      document.getElementById('status-hint').textContent += ' ' + busNotTold;
    }
  }

  function setHeading() {
    title.textContent = conferenceView() ? 'Shore Conference' : currentSchool()?.name ?? roleLabel.textContent;
    publicLink.hidden = !selector.value;
    if (selector.value) publicLink.href = 'school.html?school=' + encodeURIComponent(selector.value);
  }

  // Normally nothing is waiting. This counts games saved before posting became automatic, and any save whose posting failed.
  function showUnpublished() {
    const { map, removed } = canEdit ? publication.states() : { map: new Map(), removed: 0 };
    unpublished = map;
    unpublishedRemoved = removed;
    const count = map.size + removed;
    unpublishedBar.hidden = !count;
    document.getElementById('unpublished-text').textContent = count === 1
      ? '1 game isn’t on the public schedule. It’s outlined below.' : count + ' games aren’t on the public schedule. They’re outlined below.';
  }

  function askToLeave(action) {
    if (form.hidden || !dirty) return action();
    leave = action;
    discardDialog.showModal();
  }

  // The conference views, and a school on the platform as its AD sees it. An off-platform school has only its Conference
  // schedules page.
  function hasStart() {
    if (conferenceView()) return true;
    const school = workspaceSchool();
    return Boolean(canEdit && school && school.platform_access !== false);
  }

  function selectSchool() {
    // Moving between the conference view and a school's from the schedule opens the new view's Overview, where it lands.
    const view = !hasStart() ? null : conferenceView() ? 'office' : 'school';
    const showStart = view && (!startPanel.hidden || (startFor !== view && !schedulePanel.hidden));
    startFor = view;
    startTab.hidden = !hasStart();
    const showContact = canEdit && !transportationPanel.hidden;
    const showSettings = !settingsPanel.hidden;
    const showOpponents = canEdit && !opponentsPanel.hidden;
    const showVenues = !venuesTab.hidden && !venuesPanel.hidden;
    const showTournaments = !tournamentsPanel.hidden;
    const showCoaches = canEdit && !coachesPanel.hidden;
    const showTeams = canEdit && !teamsPanel.hidden;
    showImport(false);
    showTeamForm(false);
    gamesFeedback.textContent = '';
    teams.reset();
    teamsTab.hidden = !canEdit;
    transportation.reset();
    publication.reset();
    coachList.reset();
    coachImport.reset();
    opponents.reset();
    social.reset();
    liveStream.reset();
    schoolInfo.reset();
    overview.reset();
    importer.reset();
    allGames = [];
    filterForm.reset();
    applySchoolTheme(client, workspaceSchool());
    list.replaceChildren();
    calendar?.removeAllEvents();
    syncOpponentOptions(null);
    edit(null);
    opponents.load();
    showSchedule();
    setHeading();
    scheduleFeedback.textContent = '';
    addGame.hidden = !canEdit;
    transportationTab.hidden = !canEdit;
    reportsTab.hidden = !canEdit;
    reports.reset();
    busSheet.reset();
    // The conference office reaches School settings from the Schools tab.
    settingsTab.hidden = conferenceView();
    labelScheduleTab();
    // Saved schools and venues: each AD keeps their own in School settings. The office's tabs for every school's lists are
    // hidden for now (Alexa, December 15); showing them again is opponentsTab.hidden = venuesTab.hidden = !listAdmin.
    opponentsTab.hidden = venuesTab.hidden = true;
    // Coaches are tabled for now (Greg, November 12): no tab, no coach lists, no coach emails.
    coachesTab.hidden = true;
    if (showStart) openStart(false);
    if (showContact) openTransportation(false);
    if (showCoaches) openCoaches(false);
    if (showTeams) openTeams(false);
    else if (!canEdit && !teamsPanel.hidden) showSchedule();
    if (showSettings) openSettings(false);
    if (showOpponents) openOpponents(false);
    if (showVenues) openVenues(false);
    if (showTournaments) openTournaments(false);
    // An AD whose school is off the platform gets the Conference schedules page only (js/staff-limited.js).
    const current = workspaceSchool();
    if (viewRole === 'ad' && current?.platform_access === false) { limitedView.show(current); return; }
    limitedView.hide();
    loadGames(null, true);
  }

  async function loadGames(focusDate, newSchool = false, savedId) {
    const request = ++loadNumber;
    const school = selector.value;
    builderInbox.reset();
    // After the first load, a save refreshes Overview in place instead of blanking it.
    if (newSchool) { scheduleState = 'loading'; start.render(); }
    status.textContent = 'Loading schedule…';
    // Each game's extra teams (multi-team events) and Divisional mark come along; until the database has them,
    // games load without them.
    const query = (extras, divisional) => client.from('games')
      .select('*,teams(sport,gender,level,season)' + (canEdit ? ',transportation(*)' : '') + (extras ? ',game_opponents(*)' : '') +
        (divisional ? ',divisional' : ''))
      .eq('school_id', school).order('game_date').order('start_time').order('id');
    let { data, error } = await query(true, true);
    if (error && /divisional/.test(error.message ?? '')) ({ data, error } = await query(true, false));
    if (error && /game_opponents/.test(error.message ?? '')) ({ data, error } = await query(false, false));
    if (stopped || request !== loadNumber) return;
    if (error) {
      list.replaceChildren();
      calendar?.removeAllEvents();
      scheduleState = 'failed';
      start.render();
      status.textContent = 'The schedule could not load. Refresh to try again.';
      return;
    }
    allGames = data;
    await builderInbox.load();
    if (stopped || request !== loadNumber) return;
    fillTeamFilters();
    status.textContent = data.length
      ? data.length + (data.length === 1 ? ' saved game.' : ' saved games.') + (canEdit ? ' Select a game to edit it.' : '')
      : 'No games saved for this school.' + (canEdit ? ' Open Schedule to add the first one.' : '');
    // Opening a school's schedule always lands on today; saving a game still shows that game's date.
    if (savedId) transportation.setPreview(data.find(game => game.id === savedId));
    const visible = visibleGames();
    showCount(visible);
    overview.load(visible);
    if (canEdit) await publication.load();
    if (stopped || request !== loadNumber) return;
    showUnpublished();
    scheduleState = 'ready';
    start.render();
    // The schedule is usable even if the separate Teams request is slow or fails.
    showCalendar(visible, focusDate ?? (newSchool ? new Date() : null));
    if (!calendar) showList(visible);
    if (canEdit) await teams.load();
    if (stopped || request !== loadNumber) return;
    // Keep what the editor already shows (a team picked for a new game) when the team list arrives.
    refreshGameSports(activeGame?.teams ?? { sport: fields.sport.value, gender: fields.gender.value,
      level: fields.level.value, season: fields.season.value });
    teams.render();
    // The Team filter now also lists teams with no games yet.
    fillTeamFilters();
  }

  // Team and Level filters shared by the Schedule tab's views. Team is the school's sport for boys or girls ("Girls
  // Basketball"), grouped by season and in alphabetical order, from its own teams (My Teams, plus any team with saved
  // games). Level narrows it to Varsity, JV or Freshman.
  const staffSeasons = typeof seasonOrder !== 'undefined' ? seasonOrder : ['Fall', 'Winter', 'Spring', 'Other'];
  const staffLevels = ['Varsity', 'JV', 'Freshman'];
  // "Girls Basketball", without repeating Girls when the sport was saved as "Girls Basketball".
  const staffSport = team => String(team.sport ?? '').replace(new RegExp('^' + (team.gender ?? '') + ' ', 'i'), '');
  const staffTeamName = team => [team.gender, staffSport(team)].filter(Boolean).join(' ');
  // One Team choice is one sport for one gender in one season; its value names exactly that.
  const teamChoice = team => JSON.stringify([team.gender ?? '', team.sport ?? '', team.season ?? '']);
  function filterTeams() {
    const found = new Map();
    for (const team of canEdit ? teams.listedTeams() : []) if (team?.id) found.set(team.id, team);
    for (const game of allGames) if (game.team_id && !found.has(game.team_id)) found.set(game.team_id, { id: game.team_id, ...game.teams });
    return [...found.values()];
  }
  function fillTeamFilters() {
    const list = filterTeams();
    const keep = filterFields.team.value;
    const groups = [...staffSeasons, ''].map(season => {
      const inSeason = new Map();
      for (const team of list.filter(item => (staffSeasons.includes(item.season) ? item.season : '') === season)) {
        inSeason.set(teamChoice(team), team);
      }
      if (!inSeason.size) return null;
      const group = document.createElement('optgroup');
      group.label = season || 'Other';
      group.append(...[...inSeason].sort((a, b) => staffTeamName(a[1]).localeCompare(staffTeamName(b[1])))
        .map(([value, team]) => new Option(staffTeamName(team), value)));
      return group;
    }).filter(Boolean);
    filterFields.team.replaceChildren(new Option('All teams', ''), ...groups);
    filterFields.team.value = Array.from(filterFields.team.options ?? []).some(option => option.value === keep) ? keep : '';
    fillLevelOptions(list);
  }
  // The Level list offers only the levels the picked team (or the school) has.
  function fillLevelOptions(list = filterTeams()) {
    const keep = filterFields.level.value;
    const picked = filterFields.team.value;
    const levels = staffLevels.filter(level => list.some(team => team.level === level && (!picked || teamChoice(team) === picked)));
    filterFields.level.replaceChildren(new Option('All levels', ''), ...levels.map(level => new Option(level, level)));
    filterFields.level.value = levels.includes(keep) ? keep : '';
  }
  // The team picked in the filters (its sport, gender and season, and level when one is chosen), or null for all teams.
  const filterTeam = () => {
    if (!filterFields.team.value) return null;
    const [gender, sport, season] = JSON.parse(filterFields.team.value);
    return { gender, sport, season, ...(filterFields.level.value ? { level: filterFields.level.value } : {}) };
  };

  function visibleGames() {
    const team = filterTeam();
    const level = filterFields.level.value;
    return allGames.filter(game =>
      (!team || teamChoice(game.teams) === filterFields.team.value) &&
      (!level || game.teams.level === level));
  }

  // On phones the calendar header carries its own Filters button, kept in step with the one above the panels.
  function syncCalendarFilters() {
    const button = calendarTarget.querySelector?.('.fc-filtersToggle-button');
    if (!button) return;
    button.textContent = filtersToggle.textContent;
    button.setAttribute('aria-expanded', filtersToggle.getAttribute?.('aria-expanded') ?? 'false');
    button.setAttribute('aria-controls', 'staff-filters');
  }

  function showCount(visible) {
    const active = ['team', 'level'].filter(name => filterFields[name].value).length;
    filtersToggle.textContent = 'Filters' + (active ? ' · ' + active : '');
    syncCalendarFilters();
    filterCount.textContent = visible.length === allGames.length
      ? '' : 'Showing ' + visible.length + ' of ' + allGames.length + ' games';
  }

  // The division for the team picked in the filters, for the school year in progress.
  function showTeamInfo() {
    if (stopped) return;
    const today = new Date();
    const team = filterTeam();
    renderTeamInfo(document.getElementById('staff-team-info'), {
      school: selector.value, sport: team?.sport ?? '', gender: team?.gender ?? '', level: team?.level ?? '',
      date: today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0'),
    }, { quietWhenAll: true });
  }

  function applyFilters() {
    const visible = visibleGames();
    showTeamInfo();
    showCount(visible);
    overview.render(visible);
    teams.render();
    if (calendar) showCalendar(visible);
    else showList(visible);
  }

  function showList(games) {
    const rows = games.map(game => {
      const row = document.createElement('li');
      const date = document.createElement('time');
      const title = document.createElement('strong');
      const details = document.createElement('span');
      const start = new Date(game.game_date + 'T12:00');
      date.dateTime = game.game_date;
      date.textContent = dateFormat.format(start);
      title.textContent = gameTitle(game);
      const departure = game.transportation?.bus_departure;
      const bus = departure ? 'Bus ' + timeFormat.format(new Date(game.game_date + 'T' + departure)) : '';
      details.textContent = [game.start_time ? timeFormat.format(new Date(game.game_date + 'T' + game.start_time)) : 'TBD',
        game.location, game.status, bus].filter(Boolean).join(' · ');
      row.append(date, title, details);
      if (canEdit) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button secondary';
        button.textContent = 'Edit';
        button.setAttribute('aria-label', 'Edit ' + title.textContent);
        button.onclick = () => openEditor(game);
        details.append(document.createElement('br'), button);
      }
      return row;
    });
    const gameList = document.createElement('ul');
    gameList.className = 'game-list';
    gameList.append(...rows);
    list.replaceChildren(gameList);
  }

  function showCalendar(entries, focusDate) {
    if (!calendar && !window.FullCalendar) return;
    calendarGames = entries;
    renderScheduleList();
    const school = currentSchool();
    // Home games in the school's main color; away games light grey with a frame in that color (see staff.css).
    const getEventColor = (game) => {
      if (game.status !== 'Scheduled' || !school || game.home_away !== 'Home') return null;
      return school.primary_color;
    };
    const events = entries.map(game => ({
      id: game.id,
      start: game.start_time ? game.game_date + 'T' + game.start_time : game.game_date,
      title: gameTitle(game) + (game.start_time ? '' : ' · TBD') +
        (game.status === 'Scheduled' ? '' : ' · ' + game.status),
      backgroundColor: getEventColor(game),
      classNames: ['staff-game', 'staff-game-' + game.status.toLowerCase(), ...(unpublished.has(game.id) ? ['staff-game-unposted'] : []),
        ...(game.status === 'Scheduled' && game.home_away === 'Away' ? ['staff-game-away'] : [])],
      extendedProps: { game, location: game.location, status: game.status, unpublished: unpublished.get(game.id),
        home_away: game.home_away, schools: gameSchools(game),
        pickup: game.transportation?.pickup_location || '',
        earlyDismissal: game.transportation?.early_dismissal_time
          ? timeFormat.format(new Date(game.game_date + 'T' + game.transportation.early_dismissal_time)) : '' },
    }));
    if (!calendar) {
      showDetails = createGameDetails(calendarTarget, { schoolColors: true, school: () => currentSchool()?.slug,
        onEdit: event => openEditor(event.extendedProps.game), canEdit: () => canEdit,
        // School schedules are read-only for the conference office, except removing a divisional game.
        onDelete: event => confirmDelete(event.extendedProps.game),
        canDelete: event => !canEdit && Boolean(event.extendedProps.game?.divisional) });
      calendar = new FullCalendar.Calendar(calendarTarget, {
        // Month on desktops; phones and small tablets open on the list (from today on), as on the public calendar.
        initialView: preferredCalendarView(),
        headerToolbar: {
          start: 'title', center: 'dayGridMonth,listMonth,listDay filtersToggle', end: 'today prev,next',
        },
        customButtons: { filtersToggle: { text: 'Filters', click: () => filtersToggle.click() } },
        views: {
          dayGridMonth: { buttonText: 'Month', dayMaxEvents: 2 },
          listMonth: { buttonText: 'List' },
          listDay: { buttonText: 'Day' },
        },
        height: 'auto',
        moreLinkClick: 'listDay',
        navLinks: true,
        navLinkDayClick: 'listDay',
        eventInteractive: true,
        noEventsText: 'No saved games in this view.',
        buttonText: { today: 'Today' },
        datesSet({ view }) {
          showEarlier = false;
          const usesScheduleTable = view.type === 'listMonth' || view.type === 'listDay';
          calendarTarget.classList.toggle('staff-table-mode', usesScheduleTable);
          scheduleList.hidden = !usesScheduleTable;
          if (usesScheduleTable) renderScheduleList(view);
          syncCalendarFilters();
        },
        eventDidMount({ el, event }) {
          el.tabIndex = 0;
          el.setAttribute('role', 'button');
          el.addEventListener('keydown', key => {
            if (key.key !== 'Enter' && key.key !== ' ') return;
            key.preventDefault();
            key.stopPropagation();
            el.click();
          });
          // Outlined games are not on the public schedule. The list view and screen readers also get the words.
          const state = event.extendedProps.unpublished;
          const title = el.querySelector('.fc-event-title, .fc-list-event-title');
          const homeAway = event.extendedProps.game.home_away;
          if (title && (homeAway === 'Home' || homeAway === 'Away')) {
            const badge = document.createElement('span');
            badge.className = 'home-away-badge is-' + homeAway.toLowerCase();
            badge.textContent = homeAway;
            title.before(badge, ' ');
          }
          if (!state) return;
          el.title = state === 'Draft' ? 'Not posted' : 'Has a change that isn’t posted';
          const tag = document.createElement('span');
          tag.className = 'staff-tag';
          tag.textContent = state === 'Draft' ? 'Not posted' : 'Change not posted';
          (title ?? el).prepend(tag, ' ');
        },
        eventClick({ event }) {
          showDetails(event);
        },
        dateClick({ dateStr }) {
          if (canEdit) openEditor(null, dateStr);
        },
      });
      calendarTarget.hidden = false;
      list.hidden = true;
      calendar.render();
      stopFollowingView = followPreferredView(calendar);
    }
    calendar.batchRendering(() => {
      calendar.getEventSources().forEach(source => source.remove());
      calendar.addEventSource(events);
      if (focusDate) calendar.gotoDate(focusDate);
    });
    if (calendar.view.type === 'listMonth' || calendar.view.type === 'listDay') renderScheduleList(calendar.view);
  }

  function renderScheduleList(view = calendar?.view) {
    if (!view || (view.type !== 'listMonth' && view.type !== 'listDay')) return;
    const startDate = dateKey(view.activeStart);
    const endDate = dateKey(view.activeEnd);
    const inRange = calendarGames.filter(game => game.game_date >= startDate && game.game_date < endDate);
    // This month's list starts at today; earlier games wait behind a button.
    const today = dateKey(new Date());
    const earlier = view.type === 'listMonth' && startDate <= today && today < endDate && !showEarlier
      ? inRange.filter(game => game.game_date < today) : [];
    const games = inRange.filter(game => !earlier.includes(game));
    const agenda = document.createElement('div');
    agenda.className = 'staff-schedule-agenda';
    agenda.setAttribute('aria-label', 'Games by date');
    if (earlier.length) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'button secondary list-earlier';
      more.textContent = 'Show ' + earlier.length + ' earlier ' + (earlier.length === 1 ? 'game' : 'games') + ' this month';
      more.onclick = () => { showEarlier = true; renderScheduleList(); };
      agenda.append(more);
    }
    if (!games.length) {
      const empty = document.createElement('p');
      empty.className = 'schedule-agenda-empty';
      empty.textContent = 'No saved games in this view.';
      agenda.append(empty);
      scheduleList.replaceChildren(agenda);
      return;
    }
    const grouped = new Map();
    for (const game of games) {
      if (!grouped.has(game.game_date)) grouped.set(game.game_date, []);
      grouped.get(game.game_date).push(game);
    }
    for (const [date, dayGames] of grouped) {
      const day = document.createElement('section');
      day.className = 'schedule-agenda-day';
      const heading = document.createElement('h4');
      heading.className = 'schedule-agenda-heading';
      // A thin strip over each day, "Tuesday · Dec 22", as on the public calendars.
      const dateLabel = document.createElement('time');
      dateLabel.dateTime = date;
      dateLabel.textContent = agendaDayName.format(new Date(date + 'T12:00')) + ' · ' + agendaDayMonth.format(new Date(date + 'T12:00'));
      heading.append(dateLabel);
      const rows = document.createElement('ul');
      rows.className = 'schedule-agenda-games';
      for (const game of dayGames) {
        const matchupRow = matchupAgendaRow(game);
        if (matchupRow) { rows.append(matchupRow); continue; }
        const row = document.createElement('li');
        row.className = 'schedule-agenda-game staff-game-' + game.status.toLowerCase() + (game.home_away === 'Home' ? ' is-home' : '');
        const start = document.createElement('span');
        start.className = 'schedule-agenda-time';
        renderQuickTime(start, game, 'start_time');
        const main = document.createElement('div');
        main.className = 'schedule-agenda-main';
        const headline = document.createElement('div');
        headline.className = 'schedule-agenda-matchup';
        // The team name opens the game pop-up; on phones the details below are hidden and live there instead.
        const team = document.createElement('strong');
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'schedule-agenda-open';
        open.textContent = cardTeam(game.teams);
        open.onclick = () => {
          const event = calendar.getEventById(game.id);
          if (event) showDetails(event);
          else if (canEdit) openEditor(game);
        };
        team.append(open);
        row.addEventListener('click', click => {
          if (!click.target.closest('button, a, input, select, textarea, .quick-edit-controls')) open.click();
        });
        const badge = document.createElement('span');
        badge.className = 'home-away-badge is-' + game.home_away.toLowerCase();
        badge.textContent = game.home_away;
        const opponent = document.createElement('span');
        const firstName = schools.find(item => item.slug === game.opponent_school_id)?.name ?? game.opponent_name ?? 'Opponent';
        const others = extraOpponentNames(game, schoolNameOf);
        // An away meet with more teams: the host on this line, the others on a small line below.
        if (game.home_away === 'Away' && others.length) {
          const line = document.createElement('small');
          line.className = 'game-with';
          line.textContent = 'with ' + joinTeamNames(others);
          opponent.append('at ' + firstName, line);
        } else opponent.textContent = (game.home_away === 'Home' ? 'vs. ' : 'at ') + matchupOpponents(game, firstName, schoolNameOf);
        headline.append(team, badge, opponent);
        if (isScrimmage(game)) headline.append(createScrimmageTag());
        if (game.divisional) headline.append(' ', createDivisionalTag());
        const pending = unpublished.get(game.id);
        if (pending) {
          const tag = document.createElement('span');
          tag.className = 'staff-tag';
          tag.textContent = pending === 'Draft' ? 'Not posted' : 'Change not posted';
          headline.append(tag);
        }
        if (game.status !== 'Scheduled') {
          const tag = document.createElement('span');
          tag.className = 'staff-tag schedule-agenda-status is-' + game.status.toLowerCase();
          tag.textContent = game.status;
          headline.append(tag);
        }
        const details = document.createElement('div');
        details.className = 'schedule-agenda-details';
        const venue = document.createElement('span');
        venue.textContent = game.location;
        details.append(venue);
        if (game.transportation?.pickup_location) {
          const pickup = document.createElement('span');
          pickup.textContent = 'Pickup: ' + game.transportation.pickup_location;
          details.append(pickup);
        }
        if (game.transportation?.bus_departure) {
          const departure = document.createElement('span');
          departure.className = 'schedule-agenda-departure';
          departure.append('Bus: ');
          const departureTime = document.createElement('span');
          renderQuickTime(departureTime, game, 'bus_departure');
          departure.append(departureTime);
          details.append(departure);
        }
        if (game.transportation?.early_dismissal_time) {
          const dismissal = document.createElement('span');
          dismissal.textContent = 'Early dismissal: ' +
            timeFormat.format(new Date(game.game_date + 'T' + game.transportation.early_dismissal_time));
          details.append(dismissal);
        }
        if (game.transportation?.notes) details.title = game.transportation.notes;
        main.append(headline, details);
        const actions = document.createElement('div');
        actions.className = 'schedule-agenda-actions';
        const actionButton = document.createElement('button');
        actionButton.type = 'button';
        actionButton.className = 'button secondary';
        actionButton.textContent = canEdit ? 'Edit' : 'View';
        actionButton.setAttribute('aria-label', (canEdit ? 'Edit ' : 'View ') + gameTitle(game));
        actionButton.onclick = () => {
          if (canEdit) openEditor(game);
          else showDetails(calendar.getEventById(game.id));
        };
        actions.append(actionButton);
        row.append(start, main, actions);
        rows.append(row);
      }
      day.append(heading, rows);
      agenda.append(day);
    }
    scheduleList.replaceChildren(agenda);
  }

  // The schools in a game: this school, its opponent and any other teams at a meet.
  function gameSchools(game) {
    return [game.school_id, game.opponent_school_id, ...(game.game_opponents ?? []).map(item => item.opponent_school_id)].filter(Boolean);
  }
  const agendaDayName = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
  const agendaDayMonth = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  // A List row as the public school calendar draws it (schoolMatchupRow in js/calendar.js): both schools' logos with
  // their names faded behind, visitors on the left, and between them the team, the time, Home or Away, the bus and the
  // venue. The game and bus times stay quick edits, the staff tags join the middle, and Edit (or View) sits at the end.
  // Null when the schools can't be named, so the plain row is drawn instead.
  function matchupAgendaRow(game) {
    const school = currentSchool();
    if (!school || typeof schoolMatchupRow !== 'function') return null;
    const off = game.status === 'Postponed' || game.status === 'Canceled';
    const event = {
      title: gameTitle(game) + (game.status === 'Scheduled' ? '' : ' · ' + game.status),
      allDay: !game.start_time,
      start: new Date(game.game_date + 'T' + (game.start_time || '12:00')),
      extendedProps: { game, status: game.status, location: game.location, home_away: game.home_away, schools: gameSchools(game) },
    };
    const matchup = schoolMatchupRow(event, { team: cardTeam(game.teams) }, school.slug);
    if (!matchup) return null;
    const row = document.createElement('li');
    row.className = 'schedule-agenda-game is-matchup staff-game-' + game.status.toLowerCase() + (game.home_away === 'Home' ? ' is-home' : '');
    const middle = matchup.querySelector('.matchup-middle');
    // The team opens the game pop-up, by keyboard too; a click anywhere else on the row does the same.
    const sport = matchup.querySelector('.matchup-sport');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'schedule-agenda-open';
    open.textContent = cardTeam(game.teams);
    open.onclick = () => {
      const event = calendar.getEventById(game.id);
      if (event) showDetails(event);
      else if (canEdit) openEditor(game);
    };
    sport.firstChild.replaceWith(open);
    row.addEventListener('click', click => {
      if (!click.target.closest('button, a, input, select, textarea, .quick-edit-controls')) open.click();
    });
    const pending = unpublished.get(game.id);
    if (pending) {
      const tag = document.createElement('span');
      tag.className = 'staff-tag';
      tag.textContent = pending === 'Draft' ? 'Not posted' : 'Change not posted';
      sport.after(tag);
    }
    // The game time, a quick edit while the game is on (a postponed or canceled game keeps its struck time).
    if (!off) {
      const time = document.createElement('span');
      time.className = 'matchup-time';
      matchup.querySelector('.matchup-time').replaceWith(time);
      renderQuickTime(time, game, 'start_time');
    }
    // The bus, pickup and early dismissal, the bus time a quick edit too.
    const transport = game.transportation ?? {};
    if (transport.bus_departure || transport.pickup_location || transport.early_dismissal_time) {
      const line = document.createElement('span');
      line.className = 'matchup-bus';
      if (transport.bus_departure) {
        const departure = document.createElement('span');
        departure.className = 'schedule-agenda-departure';
        const departureTime = document.createElement('span');
        departure.append('Bus ', departureTime);
        renderQuickTime(departureTime, game, 'bus_departure');
        line.append(departure);
      }
      const more = [transport.pickup_location && 'Pickup ' + transport.pickup_location,
        transport.early_dismissal_time && 'Early dismissal ' + timeFormat.format(new Date(game.game_date + 'T' + transport.early_dismissal_time))];
      for (const text of more.filter(Boolean)) line.append(line.childNodes.length ? ' · ' : '', text);
      if (transport.notes) line.title = transport.notes;
      (middle.querySelector('.home-away-badge') ?? middle.querySelector('.matchup-when')).after(line);
    }
    const actions = document.createElement('div');
    actions.className = 'schedule-agenda-actions';
    const actionButton = document.createElement('button');
    actionButton.type = 'button';
    actionButton.className = 'button secondary';
    actionButton.textContent = canEdit ? 'Edit' : 'View';
    actionButton.setAttribute('aria-label', (canEdit ? 'Edit ' : 'View ') + gameTitle(game));
    actionButton.onclick = () => {
      if (canEdit) openEditor(game);
      else showDetails(calendar.getEventById(game.id));
    };
    actions.append(actionButton);
    row.append(matchup, actions);
    return row;
  }

  function renderQuickTime(cell, game, field) {
    const row = cell.closest('.schedule-agenda-game');
    (field === 'start_time' ? row : cell.parentElement)?.classList.remove('quick-time-editing');
    const value = field === 'start_time' ? game.start_time : game.transportation?.bus_departure;
    if (!canEdit) {
      cell.textContent = value ? timeFormat.format(new Date(game.game_date + 'T' + value)) : '—';
      return;
    }
    const label = field === 'start_time' ? 'game time' : 'bus departure';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quick-edit-time';
    button.textContent = value
      ? timeFormat.format(new Date(game.game_date + 'T' + value))
      : field === 'start_time' ? 'TBD' : '--:--';
    button.setAttribute('aria-label', 'Edit ' + label + ' for ' + gameTitle(game));
    button.onclick = () => openQuickTimeEditor(cell, game, field);
    cell.replaceChildren(button);
  }

  function openQuickTimeEditor(cell, game, field) {
    const row = cell.closest('.schedule-agenda-game');
    (field === 'start_time' ? row : cell.parentElement)?.classList.add('quick-time-editing');
    const label = field === 'start_time' ? 'game time' : 'bus departure';
    const value = field === 'start_time' ? game.start_time : game.transportation?.bus_departure;
    const input = document.createElement('input');
    input.type = 'time';
    input.value = value?.slice(0, 5) ?? '';
    input.setAttribute('aria-label', label + ' for ' + gameTitle(game));

    const controls = document.createElement('div');
    controls.className = 'quick-edit-controls';
    const update = document.createElement('button');
    update.type = 'button';
    update.className = 'quick-edit-action';
    update.textContent = 'Update';
    controls.append(update);
    cell.replaceChildren(input, controls);
    input.focus();

    update.onclick = async () => {
      const nextValue = input.value || null;
      const currentValue = (field === 'start_time' ? game.start_time : game.transportation?.bus_departure)?.slice(0, 5) ?? null;
      if (nextValue === currentValue) {
        renderQuickTime(cell, game, field);
        return;
      }
      update.disabled = true;
      update.textContent = 'Updating…';
      input.disabled = true;
      const inputValues = quickTimeSaveValues(game, field, nextValue);
      const { data: savedId, error } = await client.rpc('save_staff_game', { input: inputValues });
      if (stopped) return;
      if (error) {
        update.disabled = false;
        update.textContent = 'Update';
        input.disabled = false;
        if (error.code === '40001') {
          await loadGames();
          feedback('This game changed elsewhere. The schedule was refreshed; try the time edit again.');
        } else {
          feedback('The time wasn’t saved. Try again.');
        }
        return;
      }

      const completion = await finishGameSave(savedId, inputValues);
      if (!completion || stopped) return;
      await loadGames(game.game_date, false, savedId);
      if (stopped) return;
      const { posted, transportationEmail } = completion;
      const savedMessage = !posted.ok ? 'Time saved, but it didn’t post. Open My Teams and choose Post schedule for its team.'
        : posted.held.length ? 'Time saved, but not posted. ' + posted.held[0] +
          ' has other games that aren’t public. Open My Teams and choose Post schedule to post them together.'
          : 'Time updated.';
      feedback(savedMessage + (transportationEmail?.ok ? ' Transportation email sent.'
        : transportationEmail ? ' Transportation email not sent: ' + transportationEmail.message : ''));
    };
    input.onkeydown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        renderQuickTime(cell, game, field);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        update.click();
      }
    };
  }

  // One game's bus details from the Transportation sheet; everything else about the game stays as saved.
  async function saveBus(game, bus) {
    const input = { ...quickTimeSaveValues(game, '', null), ...bus };
    const { data: savedId, error } = await client.rpc('save_staff_game', { input });
    if (stopped) return { ok: false, message: 'The page was closed.' };
    if (error) return { ok: false, message: error.code === '40001' ? 'changed elsewhere; it was reloaded, try again' : 'not saved, try again' };
    const completion = await finishGameSave(savedId, input);
    if (!completion) return { ok: false, message: 'The page was closed.' };
    const { posted, transportationEmail } = completion;
    return { ok: true, emailed: Boolean(transportationEmail?.ok && !transportationEmail.skipped),
      problem: !posted.ok ? 'saved, but it didn’t post' : transportationEmail && !transportationEmail.ok
        ? 'email not sent (' + transportationEmail.message + ')' : '' };
  }

  function quickTimeSaveValues(game, field, value) {
    const transport = game.transportation ?? {};
    return {
      school_id: selector.value,
      id: game.id,
      revision: game.revision,
      sport: game.teams.sport,
      gender: game.teams.gender,
      level: game.teams.level,
      season: game.teams.season,
      game_date: game.game_date,
      start_time: field === 'start_time' ? value || null : game.start_time,
      home_away: game.home_away,
      game_type: game.game_type ?? 'Game',
      opponent_school_id: game.opponent_school_id,
      opponent_directory_slug: game.opponent_directory_slug,
      opponent_name: game.opponent_name,
      location: game.location,
      status: game.status,
      notes: game.notes,
      bus_departure: field === 'bus_departure' ? value || null : transport.bus_departure,
      pickup_location: transport.pickup_location,
      early_dismissal_time: transport.early_dismissal_time,
      return_time: transport.return_time,
      transport_notes: transport.notes,
    };
  }

  // partnerId: the other team's game when a Boys and Girls assignment posted both. Each game keeps its own email.
  // A team's conference assignments saved together from its My Teams page. Posting saves each finished game, then
  // posts all of them to the school calendar at once. No bus times are set here, so no transportation emails go out.
  async function finishAssignments(rows, posting) {
    const failed = [], ids = [];
    for (const { assignment, document: doc } of rows) {
      const { data, partner, error } = await builderInbox.save(assignment, { ...doc, school_id: selector.value }, posting);
      if (stopped) return { failed };
      if (error) failed.push(doc.game_date + (error.code === '40001' ? ' (changed elsewhere; reopen My Teams)' : ''));
      else ids.push(data, partner);
    }
    let message;
    if (posting && ids.filter(Boolean).length) {
      const posted = await publication.post(ids.filter(Boolean));
      if (stopped) return { failed };
      const count = rows.length - failed.length;
      message = !posted.ok ? 'Games saved, but they didn’t post. Choose Post schedule for this team.'
        : count + (count === 1 ? ' game' : ' games') + ' posted to the school calendar.';
    } else message = posting ? 'No games were posted.' : (rows.length - failed.length) + ' saved privately. They aren’t on a public calendar.';
    feedback(message + (failed.length ? ' ' + failed.length + ' couldn’t be saved.' : ''));
    await builderInbox.load();
    await teams.load();
    if (posting) await loadGames(undefined, false);
    return { failed };
  }

  async function finishGameSave(savedId, input, onEmailStart = () => {}, partnerId = null) {
    const ids = [savedId, partnerId].filter(Boolean);
    const posted = await publication.post(ids);
    if (stopped) return null;
    let transportationEmail = null;
    if (input.status === 'Scheduled' && input.bus_departure) {
      onEmailStart();
      for (const id of ids) {
        const result = await transportation.sendForSavedGame(id);
        if (stopped) return null;
        // Report the first email that failed, if any.
        if (!transportationEmail || transportationEmail.ok) transportationEmail = result;
      }
    }
    return { posted, transportationEmail };
  }

  function dateKey(date) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') +
      '-' + String(date.getDate()).padStart(2, '0');
  }

  // Every team in the game: "vs. Holmdel, Marlboro & Wall" at home, "at Holmdel (with Marlboro & Wall)" away.
  function gameTitle(game) {
    const opponent = schools.find(item => item.slug === game.opponent_school_id)?.name ?? game.opponent_name;
    return [game.teams.gender, game.teams.level, staffSport(game.teams),
      game.home_away === 'Home' ? 'vs.' : 'at', matchupOpponents(game, opponent, schoolNameOf)].join(' ');
  }
  function schoolNameOf(slug) {
    return slug ? schools.find(item => item.slug === slug)?.name ?? opponents?.entry(slug)?.name ?? '' : '';
  }
  // The same, with "(Scrimmage)" for a scrimmage: for words that stand alone (the editor heading, transportation
  // emails). Calendar entries show a Scrimmage tag instead.
  function gameName(game) {
    return gameTitle(game) + (game.game_type === 'Scrimmage' ? ' (Scrimmage)' : '');
  }

  // Hides every panel and clears the selected tab; each opener then shows its own panel.
  function hidePanels() {
    for (const [panel, tab] of [[startPanel, startTab], [schedulePanel, scheduleTab], [teamsPanel, teamsTab],
      [opponentsPanel, opponentsTab], [venuesPanel, venuesTab], [transportationPanel, transportationTab], [reportsPanel, reportsTab], [coachesPanel, coachesTab], [settingsPanel, settingsTab], [tournamentsPanel, tournamentsTab],
      [documentsPanel, documentsTab], [divisionsPanel, divisionsTab], [tournamentPagesPanel, tournamentPagesTab], [committeePanel, committeeTab], [savedSchedulesPanel, savedSchedulesTab], [meetsPanel, meetsTab], [websitePanel, websiteTab]]) {
      panel.hidden = true;
      tab.removeAttribute('aria-current');
    }
    accessPanel.hidden = true;
    accessTab.removeAttribute('aria-current');
    if (adResourcesPanel) { adResourcesPanel.hidden = true; adResourcesTab.removeAttribute('aria-current'); }
    // The Schools switch shows again only when Schedule or School settings opens in the office view.
    if (officeSwitch) officeSwitch.hidden = true;
    // Once the tab that is opening has marked itself, record it in the address.
    Promise.resolve().then(syncAddress);
    access.reset();
    tournaments.reset();
    // Leaving Tournaments or Staff access puts the school's colors back.
    if (conferenceTheme) { conferenceTheme = false; applySchoolTheme(client, workspaceSchool()); }
    selector.parentElement.hidden = false;
    addGame.hidden = !canEdit;
    setHeading();
    closeEditorDialog();
    filterForm.hidden = true;
  }

  async function loadOfficeStart() {
    const request = ++officeRequest;
    const loaded = await readOfficeStart(client, builderStore, !accessTab.hidden);
    if (stopped || request !== officeRequest) return;
    officeStart = loaded;
    if (conferenceView()) start.render();
  }
  // Overview, the first tab. The Quick Chart's published dates arrive on their own.
  function openStart(focus = true) {
    hidePanels();
    startPanel.hidden = false;
    startTab.setAttribute('aria-current', 'true');
    if (conferenceView()) {
      selector.parentElement.hidden = addGame.hidden = publicLink.hidden = true;
      loadOfficeStart();
    }
    start.render();
    if (quickChart.ensure) quickChart.ensure().then(() => { if (!stopped) start.render(); });
    if (focus) {
      refreshAssignments();
      document.getElementById('start-title').focus();
    }
  }
  // The Schedule tab: every team's games, opening on the list, for day-to-day adds and changes.
  function showSchedule(focus = false) {
    hidePanels();
    schedulePanel.hidden = false;
    scheduleTab.setAttribute('aria-current', 'true');
    placeOfficeSwitch(schedulePanel, 'schedule');
    filterForm.hidden = false;
    calendar?.updateSize();
    if (focus) refreshAssignments();
    if (focus) scheduleTitle.focus();
  }

  // The conference office opens a school's schedule and its settings from one Schools tab, rarely; a switch at the top of
  // each moves between them. Schools keep their two tabs.
  function placeOfficeSwitch(panel, shown) {
    if (!officeSwitch) return;
    officeSwitch.hidden = !conferenceView();
    if (officeSwitch.hidden) return;
    // First thing in the content column on both sides: above the schedule's filters, above the settings heading.
    (panel === schedulePanel ? filterForm : panel.querySelector?.('h3'))?.before?.(officeSwitch);
    for (const choice of officeSwitch.querySelectorAll?.('button') ?? []) choice.setAttribute('aria-pressed', String(choice.dataset.show === shown));
  }
  for (const choice of officeSwitch?.querySelectorAll?.('button') ?? []) {
    choice.onclick = () => choice.dataset.show === 'settings' ? openSettings(false) : showSchedule(false);
  }
  function labelScheduleTab() { scheduleTab.textContent = conferenceView() ? 'Schools' : 'Schedule'; }

  // Teams: the list, or the team that was open. Coaches load in the background and fill in when ready.
  function openTeams(focus = true) {
    if (!canEdit || !selector.value) return;
    hidePanels();
    teamsPanel.hidden = false;
    teamsTab.setAttribute('aria-current', 'true');
    // The Teams list is folded by sport, so it has no filters.
    filterForm.hidden = true;
    // A school with no teams yet starts with Add a team open.
    if (teams.loadState() === 'ready' && !teams.listedTeams().length) showTeamForm(true);
    teams.render();
    refreshAssignments();
    if (focus) (document.getElementById('team-title') ?? document.getElementById('teams-title')).focus();
  }
  async function refreshAssignments() {
    const school = selector.value;
    await builderInbox.load();
    if (stopped || school !== selector.value || !canEdit) return;
    await teams.load();
    if (!stopped && school === selector.value) { fillTeamFilters(); start.render(); }
  }
  // Import lives on each team's page in My Teams, for that team (files with no team columns use it).
  function showImport(open) {
    importSection.hidden = !open;
  }
  function startImport(team = null) {
    importTeam = team;
    importer.reset();
    importTitle.textContent = team ? 'Import ' + team.label + ' schedule' : 'Import schedules';
    importHint.textContent = (team ? 'Choose a CSV or PDF of this team’s games and check the rows.'
      : 'Choose one or more CSV or PDF files and check the rows.') +
      ' Importing posts the games to the public schedule.';
    if (teamsPanel.hidden) openTeams(false);
    showTeamForm(false);
    showImport(true);
    importSection.scrollIntoView?.({ block: 'start' });
    document.getElementById('import-file').focus();
  }
  // Add a team is folded away until asked for; a school with no teams yet starts with it open.
  function showTeamForm(open) {
    // A new team starts in the season My Teams is showing.
    if (open && teamForm.hidden) teamForm.elements.season.value = teams.shownSeason();
    teamForm.hidden = !open;
    teamAddToggle.setAttribute('aria-expanded', String(open));
  }
  // The editor is a pop-up over whichever tab is open, so closing it leaves the AD where they were.
  function closeEditorDialog() {
    form.hidden = true;
    if (editorDialog.open) editorDialog.close();
  }
  const leaveEditor = closeEditorDialog;


  // Reports: pick games by team, level, home or away, dates and status, then open a printable PDF.
  function openReports(focus = true) {
    if (!canEdit || !selector.value) return;
    hidePanels();
    reportsPanel.hidden = false;
    reportsTab.setAttribute('aria-current', 'true');
    reports.show();
    if (focus) document.getElementById('reports-title').focus();
  }

  function openTransportation(focus = true) {
    if (!canEdit || !selector.value) return;
    hidePanels();
    transportationPanel.hidden = false;
    transportationTab.setAttribute('aria-current', 'true');
    // The bus sheet has its own choices, so the Schedule filters stay hidden here.
    filterForm.hidden = true;
    overview.render(visibleGames());
    document.getElementById('transportation-school').textContent = selector.selectedOptions[0].text;
    transportation.load();
    busSheet.show();
    if (focus) transportationTitle.focus();
  }

  function openEditor(game, date) {
    if (!canEdit || saveButton.disabled) return;
    edit(game);
    if (date) fields.game_date.value = date;
    form.hidden = false;
    if (!editorDialog.open) editorDialog.showModal();
    // A new game starts at the top; an existing one is most often opened to change its date.
    (game ? fields.game_date : fields.sport).focus();
  }

  function openAssignment(assignment) {
    if (!canEdit || assignment.school_id !== selector.value || saveButton.disabled) return;
    const doc = assignment.document;
    const game = { ...doc, teams: doc, transportation: {
      bus_departure: doc.bus_departure, pickup_location: doc.pickup_location,
      early_dismissal_time: doc.early_dismissal_time, return_time: doc.return_time, notes: doc.transport_notes,
    } };
    openEditor(game);
    activeGame = null; activeAssignment = assignment;
    document.getElementById('game-form-title').textContent = 'Finish conference assignment';
    document.getElementById('game-form-context').textContent = currentSchool().name + ' \u00b7 NOT POSTED — ' +
      (assignment.partner && !assignment.partner.posted_at ? 'this fills in both the boys\' and girls\' games. ' : '') +
      'Divisional game: it counts toward the division title and shows a Divisional tag once posted. Choose Post game to school calendar when ready.';
    document.getElementById('delete-game').hidden = true;
    saveAnother.hidden = true;
    saveButton.textContent = 'Save assignment privately';
    saveButton.formNoValidate = true;
    postAssignment.hidden = false;
  }

  function openCoaches(focus = true) {
    if (!canEdit || !selector.value) return;
    hidePanels();
    coachesPanel.hidden = false;
    coachesTab.setAttribute('aria-current', 'true');
    coachList.load();
    if (focus) coachesTitle.focus();
  }

  // School settings tabs: Logo, colors and info (School info sits under the logo and colors), Venues, Saved schools,
  // Social media, Live Stream Link, Schedule, one section shown at a time.
  const settingsSections = ['branding', 'venues', 'opponents', 'social', 'stream', 'schedule'];
  function showSettingsSection(name) {
    for (const section of settingsSections) {
      const tab = document.getElementById('settings-tab-' + section);
      const selected = section === name;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById('settings-' + section).hidden = !selected;
    }
  }
  for (const section of settingsSections) {
    const tab = document.getElementById('settings-tab-' + section);
    tab.onclick = () => showSettingsSection(section);
    // Left and right arrows move between the visible tabs, as tab lists do.
    tab.onkeydown = event => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const visible = settingsSections.filter(name => !document.getElementById('settings-tab-' + name).hidden);
      const next = visible[(visible.indexOf(section) + (event.key === 'ArrowRight' ? 1 : -1) + visible.length) % visible.length];
      showSettingsSection(next);
      document.getElementById('settings-tab-' + next).focus();
      event.preventDefault();
    };
  }

  function openSettings(focus = true, section = null) {
    if (!selector.value) return;
    hidePanels();
    settingsPanel.hidden = false;
    // In the conference office view, School settings sits under the Schools tab with the school's schedule.
    (conferenceView() ? scheduleTab : settingsTab).setAttribute('aria-current', 'true');
    placeOfficeSwitch(settingsPanel, 'settings');
    // Conference admins manage only school info, social media, live stream links and the Schedule setting; logo, colors, venues and saved
    // schools stay with the school. They still get the first section, showing just its School info part.
    document.getElementById('branding-part').hidden = !canEdit;
    document.getElementById('settings-tab-venues').hidden = !canEdit;
    document.getElementById('settings-tab-opponents').hidden = !canEdit;
    // Opens on the first section unless asked for another.
    showSettingsSection(section && canEdit ? section : 'branding');
    document.getElementById('settings-school').textContent = currentSchool()?.name ?? '';
    if (canEdit) {
      settings.load();
      venues.showSettings();
      opponents.loadOwn();
    }
    social.load();
    liveStream.load();
    schoolInfo.load();
    followSchedules.load();
    if (focus) settingsTitle.focus();
  }

  // Saved schools now lives in School settings; an older link or call opens that section there.
  // List admins get the master list of every school's saved schools; an AD's own are a School settings section.
  function openOpponents(focus = true) {
    if (!listAdmin) {
      if (!canEdit || !selector.value) return;
      openSettings(false, 'opponents');
      if (focus) document.getElementById('settings-tab-opponents').focus();
      return;
    }
    hidePanels();
    opponentsPanel.hidden = false;
    opponentsTab.setAttribute('aria-current', 'true');
    filterForm.hidden = true;
    opponents.load();
    if (focus) document.getElementById('opponents-title').focus();
  }
  opponentsTab.onclick = () => openOpponents();

  // Every school's venues, for the conference office and site admins. Each school edits its own in School settings.
  function openVenues(focus = true) {
    if (!listAdmin) return;
    hidePanels();
    venuesPanel.hidden = false;
    venuesTab.setAttribute('aria-current', 'true');
    filterForm.hidden = true;
    selector.parentElement.hidden = true;
    venues.showAll();
    if (focus) document.getElementById('venues-all-title').focus();
  }
  venuesTab.onclick = () => openVenues();

  function openTournaments(focus = true) {
    // Hidden for now: nothing opens it, not even an old #bracket-builder link.
    if (!conferenceView() || tournamentsTab.hidden) return;
    hidePanels();
    tournamentsPanel.hidden = false;
    tournamentsTab.setAttribute('aria-current', 'true');
    selector.parentElement.hidden = true;
    addGame.hidden = true;
    title.textContent = 'Shore Conference';
    applySchoolTheme(client, null);
    conferenceTheme = true;
    publicLink.hidden = true;
    tournaments.load();
    if (focus) document.getElementById('tournaments-title').focus();
  }
  tournamentsTab.onclick = () => openTournaments();

  function openDocuments() {
    hidePanels();
    documentsPanel.hidden = false;
    documentsTab.setAttribute('aria-current', 'true');
    selector.parentElement.hidden = true;
    addGame.hidden = true;
    title.textContent = 'Shore Conference';
    applySchoolTheme(client, null);
    conferenceTheme = true;
    publicLink.hidden = true;
    documents.load();
    document.getElementById('documents-title').focus();
  }
  documentsTab.onclick = openDocuments;

  const combinedSports = startCombinedSports(client);
  committeeTab.onclick = () => {
    if (committeeTab.hidden || !conferenceView()) return;
    combinedSports.load();
    hidePanels();
    committeePanel.hidden = false;
    committeeTab.setAttribute('aria-current', 'true');
    selector.parentElement.hidden = true;
    addGame.hidden = true;
    publicLink.hidden = true;
    if (!committeeFrame.src) committeeFrame.src = 'committee-builder.html';
    else committeeFrame.contentWindow?.refreshScheduleBuilderDivisions?.();
    document.getElementById('staff-committee-title').focus();
    openQueuedSavedBuild();
  };

  function openQueuedSavedBuild() {
    if (queuedSavedBuild === undefined || !committeeFrame.contentWindow?.openScheduleBuilderSave) return;
    const id = queuedSavedBuild; queuedSavedBuild = undefined;
    committeeFrame.contentWindow.openScheduleBuilderSave(id);
  }
  function openSavedSchedules() {
    hidePanels();
    savedSchedulesPanel.hidden = false; savedSchedulesTab.setAttribute('aria-current', 'true');
    selector.parentElement.hidden = true; addGame.hidden = true; publicLink.hidden = true;
    document.getElementById('staff-saved-schedules-title').focus();
  }
  savedSchedulesTab.onclick = () => {
    if (savedSchedulesTab.hidden) return;
    openSavedSchedules();
    savedSchedules.load();
  };
  meetsTab.onclick = () => {
    if (meetsTab.hidden || !conferenceView()) return;
    hidePanels();
    meetsPanel.hidden = false; meetsTab.setAttribute('aria-current', 'true');
    selector.parentElement.hidden = true; addGame.hidden = true; publicLink.hidden = true;
    meets.load();
    document.getElementById('staff-meets-title').focus();
  };

  tournamentPagesTab.onclick = () => {
    if (tournamentPagesTab.hidden) return;
    hidePanels();
    tournamentPagesPanel.hidden = false;
    tournamentPagesTab.setAttribute('aria-current', 'true');
    selector.parentElement.hidden = true;
    addGame.hidden = true;
    publicLink.hidden = true;
    title.textContent = 'Shore Conference';
    applySchoolTheme(client, null);
    conferenceTheme = true;
    tournamentEditor.open();
    document.getElementById('staff-tournament-pages-title').focus();
  };
  divisionsTab.onclick = () => {
    if (divisionsTab.hidden || !conferenceView()) return;
    hidePanels();
    divisionsPanel.hidden = false;
    divisionsTab.setAttribute('aria-current', 'true');
    selector.parentElement.hidden = true;
    addGame.hidden = true;
    publicLink.hidden = true;
    title.textContent = 'Shore Conference';
    applySchoolTheme(client, null);
    conferenceTheme = true;
    divisionsEditor.open();
    document.getElementById('staff-divisions-title').focus();
  };

  // AD Resources tabs, like School settings: Conference Tournament Quick Chart and Gold Pass Application, one at a time.
  const adResourcesSections = ['quick-chart', 'sct-rules', 'gold-pass'];
  function showAdResourcesSection(name) {
    for (const section of adResourcesSections) {
      const tab = document.getElementById('ad-resources-tab-' + section);
      if (!tab) continue;
      const selected = section === name;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(section).hidden = !selected;
    }
    if (name === 'gold-pass') goldPass.load();
    if (name === 'sct-rules') sctRules.render();
  }
  for (const section of adResourcesSections) {
    const tab = document.getElementById('ad-resources-tab-' + section);
    if (!tab) continue;
    tab.onclick = () => showAdResourcesSection(section);
    tab.onkeydown = event => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const next = adResourcesSections[(adResourcesSections.indexOf(section) + (event.key === 'ArrowRight' ? 1 : -1) + adResourcesSections.length) % adResourcesSections.length];
      showAdResourcesSection(next);
      document.getElementById('ad-resources-tab-' + next).focus();
      event.preventDefault();
    };
  }

  function openAdResources() {
    hidePanels();
    // In an Off school's view, the Conference schedules page gives way too.
    const limitedPanel = document.getElementById('staff-limited-panel');
    if (limitedPanel) limitedPanel.hidden = true;
    document.getElementById('staff-conference-schedules-tab')?.removeAttribute('aria-current');
    adResourcesPanel.hidden = false;
    adResourcesTab.setAttribute('aria-current', 'true');
    selector.parentElement.hidden = conferenceView();
    addGame.hidden = true;
    quickChart.render();
    showAdResourcesSection('quick-chart');
    document.getElementById('ad-resources-title').focus();
  }

  function openWebsite() {
    hidePanels();
    websitePanel.hidden = false;
    websiteTab.setAttribute('aria-current', 'true');
    selector.parentElement.hidden = true;
    addGame.hidden = true;
    title.textContent = 'Shore Conference';
    applySchoolTheme(client, null);
    conferenceTheme = true;
    publicLink.hidden = true;
    website.load();
    document.getElementById('website-title').focus();
  }
  websiteTab.onclick = openWebsite;
  if (adResourcesTab) adResourcesTab.onclick = openAdResources;
  // Website updates sections: the Information page's About, History and Hall of Fame (as visitors see them), then the
  // Documents upload. One shows at a time. NJ.com coverage (js/staff-njcom.js) opens and closes itself beside them.
  const websiteSections = ['about', 'history', 'hall-of-fame', 'documents'];
  let hallOfFameLoaded = false;
  let historyLoaded = false;
  function showWebsiteSection(name) {
    for (const section of websiteSections) {
      const tab = document.getElementById('website-tab-' + section);
      document.getElementById('website-' + section + '-editor').hidden = section !== name;
      if (section === name) tab.setAttribute('aria-current', 'true');
      else tab.removeAttribute('aria-current');
    }
    if (name === 'documents') documents.load();
    if (name === 'history') loadHistory();
    if (name === 'hall-of-fame' && !hallOfFameLoaded) { hallOfFameLoaded = true; hallOfFame.load(); }
  }
  for (const section of websiteSections) document.getElementById('website-tab-' + section).onclick = () => showWebsiteSection(section);
  // History is the public section itself, copied from resources.html, so it always matches what visitors see.
  async function loadHistory() {
    if (historyLoaded) return;
    const status = document.getElementById('website-history-status');
    const target = document.getElementById('website-history-page');
    status.textContent = 'Loading the History section…';
    try {
      const html = await fetch('resources.html', { cache: 'no-cache' }).then(response => response.ok ? response.text() : Promise.reject());
      const history = new DOMParser().parseFromString(html, 'text/html').getElementById('history');
      if (!history) throw new Error('missing');
      history.hidden = false;
      // Links leave the staff view in a new tab; the era links move within the section.
      for (const link of history.querySelectorAll('a[href]')) {
        if (link.getAttribute('href').startsWith('#')) continue;
        link.target = '_blank';
        link.rel = 'noopener';
      }
      target.replaceChildren(document.importNode(history, true));
      historyLoaded = true;
      status.textContent = '';
    } catch {
      status.textContent = 'The History section could not load. Use Open the public page to see it.';
    }
  }

  async function openStaffAccess() {
    if (!mayManageAccess || accessTab.hidden) return;
    hidePanels();
    accessPanel.hidden = false;
    accessTab.setAttribute('aria-current','true');
    selector.parentElement.hidden = true;
    addGame.hidden = true;
    title.textContent = 'Shore Conference';
    applySchoolTheme(client, null);
    conferenceTheme = true;
    publicLink.hidden = true;
    const directoryReady = await opponents.loadDirectory();
    if (stopped) return;
    const accessReady = await access.load();
    if (!directoryReady && accessReady) {
      document.getElementById('staff-access-status').textContent =
        'The school directory could not load, so new schools cannot be enrolled right now.';
    }
    document.getElementById('staff-access-title').focus();
  }
  accessTab.onclick = openStaffAccess;

  transportationTab.onclick = () => openTransportation();
  reportsTab.onclick = () => openReports();
  coachesTab.onclick = () => openCoaches();
  teamsTab.onclick = () => openTeams();
  filterForm.onsubmit = event => event.preventDefault();
  filterForm.oninput = event => {
    if (event.target === filterFields.team) fillLevelOptions();
    applyFilters();
  };
  filterForm.onreset = () => setTimeout(() => {
    fillTeamFilters();
    applyFilters();
  }, 0);
  settingsTab.onclick = () => openSettings();
  startTab.onclick = () => openStart();
  addGame.onclick = () => addGameFor(filterTeam());
  // Escape asks before dropping unsaved changes, like Cancel.
  editorDialog.addEventListener('cancel', event => { event.preventDefault(); askToLeave(leaveEditor); });
  preview.onchange = selectView;
  selector.onchange = selectSchool;
  fields.home_away.onchange = () => {
    fields.location.value = opponentAwayVenue(fields.home_away.value, fields.location.value,
      opponentPicker.selected());
    venues.sync(fields.location.value);
    syncBusSection({ venueChanged: true });
  };
  homeNeedsBus.onchange = () => syncBusSection();
  // Picking or typing a venue checks whether it is off-site.
  document.getElementById('venue-select').addEventListener('change', () => syncBusSection({ venueChanged: true }));
  fields.location.addEventListener('change', () => syncBusSection({ venueChanged: true }));
  closeEditor.onclick = () => askToLeave(leaveEditor);
  form.oninput = () => { dirty = true; syncStatusHint(); };
  document.getElementById('discard-confirm').onclick = () => {
    dirty = false;
    discardDialog.close();
    const action = leave;
    leave = null;
    action?.();
  };
  // Switching tabs with unsaved edits in the editor asks first, instead of silently dropping them.
  const sidebar = document.querySelector?.('.staff-sidebar');
  const guardTabs = event => {
    const button = event.target.closest?.('button');
    if (!button || form.hidden || !dirty) return;
    event.stopPropagation();
    event.preventDefault();
    askToLeave(() => button.click());
  };
  sidebar?.addEventListener('click', guardTabs, true);
  document.getElementById('unpublished-review').onclick = () => { teams.openForUnposted(); openTeams(); };
  // Small screens keep the four filters behind one button so the games come sooner.
  filtersToggle.onclick = () => {
    const open = filterForm.classList.toggle('is-open');
    filtersToggle.setAttribute('aria-expanded', String(Boolean(open)));
    syncCalendarFilters();
  };
  teamAddToggle.onclick = () => {
    const open = teamForm.hidden;
    showTeamForm(open);
    if (open) teamForm.querySelector('input, select')?.focus();
  };
  scheduleTab.onclick = () => showSchedule(true);
  // Same team, same day: a warning before saving, not a block (a doubleheader or a tournament is real).
  const sameDayDialog = document.getElementById('same-day-dialog');
  const longDate = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const clockLabel = time => {
    if (!time) return 'Time TBD';
    const [hour, minute] = String(time).split(':').map(Number);
    return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
  };
  // One box for both checks: the same team that day, and the same home venue within an hour (any team).
  function confirmSameDay(input) {
    const sameTeam = typeof findSameDayGames === 'function' ? findSameDayGames(allGames, input) : [];
    const listed = new Set(sameTeam);
    const sameVenue = (typeof findVenueConflicts === 'function' ? findVenueConflicts(allGames, input) : []).filter(game => !listed.has(game));
    if ((!sameTeam.length && !sameVenue.length) || !sameDayDialog?.showModal) return Promise.resolve(true);
    const day = longDate.format(new Date(input.game_date + 'T12:00:00Z'));
    const time = input.start_time ? String(input.start_time).slice(0, 5) : null;
    const rows = games => games.map(game => {
      const item = document.createElement('li');
      const sameTime = time && game.start_time && String(game.start_time).slice(0, 5) === time;
      item.append(Object.assign(document.createElement('strong'), { textContent: clockLabel(game.start_time) }), ' · ' + gameName(game));
      if (sameTime) item.append(Object.assign(document.createElement('span'), { className: 'same-day-flag', textContent: 'Same start time' }));
      return item;
    });
    const team = [input.gender, input.level, staffSport({ sport: input.sport, gender: input.gender })].filter(Boolean).join(' ');
    document.getElementById('same-day-team').hidden = !sameTeam.length;
    document.getElementById('same-day-summary').textContent = team + ' already has ' +
      (sameTeam.length === 1 ? 'a game' : sameTeam.length + ' games') + ' on ' + day + ':';
    document.getElementById('same-day-list').replaceChildren(...rows(sameTeam));
    document.getElementById('same-day-venue').hidden = !sameVenue.length;
    document.getElementById('same-day-venue-summary').textContent = String(input.location).trim() + ' has ' +
      (sameVenue.length === 1 ? 'another game' : sameVenue.length + ' other games') + ' within an hour of ' + clockLabel(input.start_time) + ' on ' + day + ':';
    document.getElementById('same-day-venue-list').replaceChildren(...rows(sameVenue));
    // One part: its own heading says it, so the box takes that as its title.
    document.getElementById('same-day-title').textContent = sameTeam.length && sameVenue.length ? 'Check this game before saving'
      : sameTeam.length ? 'This team already has a game that day' : 'This venue is already booked within an hour';
    for (const heading of sameDayDialog.querySelectorAll('.same-day-heading')) heading.hidden = !(sameTeam.length && sameVenue.length);
    return new Promise(resolve => {
      let saved = false;
      document.getElementById('same-day-confirm').onclick = () => { saved = true; sameDayDialog.close(); };
      sameDayDialog.onclose = () => { sameDayDialog.onclose = null; resolve(saved); };
      sameDayDialog.showModal();
    });
  }

  // Deleting is for mistakes. The public copy is removed right after the delete succeeds.
  const deleteDialog = document.getElementById('delete-game-dialog');
  const deleteStatus = document.getElementById('delete-game-status');
  const deleteConfirm = document.getElementById('delete-game-confirm');
  let deleteTarget = null;
  function confirmDelete(game) {
    if (!game) return;
    deleteTarget = game;
    document.getElementById('delete-game-summary').textContent = gameTitle(game) + ' · ' +
      dateFormat.format(new Date(game.game_date + 'T12:00')) + (game.divisional ? ' · Divisional' : '') + (game.transportation?.bus_departure ? '. ' + busNotTold : '');
    deleteStatus.textContent = '';
    deleteConfirm.disabled = false;
    deleteDialog.showModal();
  }
  document.getElementById('delete-game').onclick = () => {
    if (activeGame && canEdit) confirmDelete(activeGame);
  };
  deleteConfirm.onclick = async () => {
    const game = deleteTarget;
    if (!game) return;
    deleteConfirm.disabled = true;
    deleteStatus.textContent = 'Deleting game…';
    const { error } = await client.rpc('delete_staff_game', { p_id: game.id, p_revision: game.revision });
    if (stopped) return;
    deleteConfirm.disabled = false;
    if (error) {
      deleteStatus.textContent = error.code === '40001'
        ? 'Someone else changed this game. Close this and open the game again.'
        : /^Divisional games/.test(error.message ?? '') ? error.message
          : 'The game wasn’t deleted. Try again.';
      return;
    }
    deleteDialog.close();
    deleteTarget = null;
    // The office's delete removes the public copy in the database; it can't post school schedules.
    if (!canEdit) {
      feedback('Game deleted. It’s off the public schedule.');
      await loadGames(game.game_date);
      return;
    }
    edit(null);
    leaveEditor();
    feedback('Game deleted. Taking it off the public schedule…');
    const posted = await publication.post([game.id]);
    if (stopped) return;
    feedback(posted.ok && !posted.held.length ? 'Game deleted. It’s off the public schedule.'
      : 'Game deleted, but it still shows on the public schedule. Open My Teams and choose Post schedule for ' + (posted.held[0] ?? 'its team') + '.');
    await loadGames(game.game_date);
  };

  form.onsubmit = async event => {
    event.preventDefault();
    // Save and add another keeps the team and opens a blank game for it once this one is saved.
    const another = event.submitter === saveAnother && !activeGame && !activeAssignment;
    const assignment = activeAssignment;
    const postingAssignment = Boolean(assignment && event.submitter === postAssignment);
    if (teams.loadState() !== 'ready' || !fields.sport.value) {
      formStatus.textContent = gameSportHint.textContent || 'Choose a sport from the Teams list.';
      return;
    }
    if (opponents.state() !== 'ready') {
      formStatus.textContent = 'Schools could not load. Refresh before saving this game.';
      return;
    }
    const input = Object.fromEntries(new FormData(form));
    for (const name of Object.keys(input)) {
      if (typeof input[name] === 'string') input[name] = input[name].trim() || null;
    }
    const chosenOpponent = opponentPicker.selected();
    if (!chosenOpponent) {
      formStatus.textContent = 'Choose a school from the results.';
      document.getElementById('game-opponent-search').focus();
      return;
    }
    Object.assign(input, opponentSelection(chosenOpponent));
    const extraProblem = extraOpponents.problem();
    if (extraProblem) {
      formStatus.textContent = extraProblem;
      return;
    }
    // Every save from the editor sends the extra teams, so removing the last one clears them.
    input.extra_opponents = extraOpponents.values();
    input.start_time = startTimeTbd.checked ? null : fields.start_time.value || null;
    // Hidden bus fields still submit; a home game that doesn't need a bus saves none.
    if (input.home_away === 'Home' && !homeNeedsBus.checked) {
      for (const name of ['bus_departure', 'pickup_location', 'early_dismissal_time', 'return_time', 'transport_notes']) input[name] = null;
    }
    input.school_id = selector.value;
    input.id = activeGame?.id ?? null;
    input.revision = activeGame?.revision ?? null;
    // The same team already playing that day, or the home venue booked within an hour: ask before saving.
    if (!(await confirmSameDay(input))) {
      fields.game_date.focus();
      return;
    }
    if (stopped) return;
    saveButton.disabled = saveAnother.disabled = postAssignment.disabled = true;
    const fieldsets = form.querySelectorAll('fieldset');
    fieldsets.forEach(fieldset => fieldset.disabled = true);
    closeEditor.disabled = true;
    scheduleTab.disabled = true;
    coachesTab.disabled = true;
    addGame.disabled = true;
    opponentsTab.disabled = true;
    transportationTab.disabled = true;
    settingsTab.disabled = true;
    accessTab.disabled = true;
    tournamentsTab.disabled = true;
    preview.disabled = true;
    selector.disabled = true;
    list.querySelectorAll('button').forEach(button => button.disabled = true);
    formStatus.textContent = 'Saving game…';
    const { data: savedId, partner: partnerId, error } = assignment
      ? await builderInbox.save(assignment, input, postingAssignment)
      : await client.rpc('save_staff_game', { input });
    if (stopped) return;
    // Saving is only half of it: copy the saved game to the public schedule before reporting anything.
    let completion = null;
    if (!error && (!assignment || postingAssignment)) {
      formStatus.textContent = 'Posting…';
      completion = await finishGameSave(savedId, input, () => { formStatus.textContent = 'Sending transportation email…'; }, partnerId);
      if (!completion || stopped) return;
    }
    saveButton.disabled = saveAnother.disabled = postAssignment.disabled = false;
    fieldsets.forEach(fieldset => fieldset.disabled = false);
    closeEditor.disabled = false;
    scheduleTab.disabled = false;
    coachesTab.disabled = false;
    addGame.disabled = false;
    opponentsTab.disabled = false;
    transportationTab.disabled = false;
    settingsTab.disabled = false;
    accessTab.disabled = false;
    tournamentsTab.disabled = false;
    preview.disabled = !isSiteAdmin;
    selector.disabled = selector.options.length < 2;
    if (error) {
      list.querySelectorAll('button').forEach(button => button.disabled = false);
      formStatus.textContent = error.code === '40001'
        ? 'Someone else changed this game. Open it again to see the latest version.'
        : 'The game wasn’t saved. Check the required fields and try again.';
      if (error.code === '40001') await loadGames();
      return;
    }
    edit(null);
    leaveEditor();
    if (assignment && !postingAssignment) {
      feedback('Assignment saved privately. It is not on a public calendar.');
      await builderInbox.load();
      await teams.load();
      return;
    }
    const { posted, transportationEmail } = completion;
    const savedMessage = !posted.ok ? 'Game saved, but it didn’t post. Open My Teams and choose Post schedule for its team.'
      : posted.held.length ? 'Game saved, but not posted. ' + posted.held[0] + ' has other games that aren’t public. Open My Teams and choose Post schedule to post them together.'
      : 'Game posted.';
    const message = savedMessage + (transportationEmail?.ok ? ' Transportation email sent.'
      : transportationEmail ? ' Transportation email not sent: ' + transportationEmail.message : '');
    feedback(message);
    list.replaceChildren();
    await loadGames(input.game_date, false, savedId);
    if (!another || stopped) return;
    // A blank game for the same team, with what was just saved named at the top so the AD can keep count.
    const team = { sport: input.sport, gender: input.gender, level: input.level, season: input.season };
    addGameFor(team);
    // Games set at one meeting often share a start time, and home games a venue: both are filled in, still editable.
    if (input.start_time) fields.start_time.value = String(input.start_time).slice(0, 5);
    else { startTimeTbd.checked = true; syncStartTime(); }
    // A run of scrimmages (a preseason weekend) stays on Scrimmage for the next one.
    if (input.game_type === 'Scrimmage') fields.game_type.value = 'Scrimmage';
    if (input.home_away === 'Home' && input.location) {
      fields.home_away.value = 'Home';
      venues.sync(input.location);
      syncBusSection({ venueChanged: true });
    }
    dirty = false;
    const opponent = chosenOpponent.name ?? input.opponent_name ?? '';
    formStatus.textContent = message + ' Saved: ' + weekdayFormat.format(new Date(input.game_date + 'T12:00')) +
      (opponent ? (input.home_away === 'Home' ? ' vs. ' : ' at ') + opponent : '') + '. Add the next ' +
      [team.gender, team.level, String(team.sport ?? '').replace(new RegExp('^' + team.gender + ' ', 'i'), '')].join(' ') + ' game.';
  };

  // Switching to another of the person's access (Working as) asks first when a game or bus sheet is unsaved.
  const stopWorkspace = () => {
    stopped = true;
    document.getElementById('workspace').classList.remove('is-role-preview');
    limitedView.hide();
    startTab.onclick = null;
    startTab.hidden = startPanel.hidden = true;
    sidebar?.removeEventListener('click', guardTabs, true);
    page?.removeEventListener('popstate', openFromAddress);
    page?.removeEventListener('shore:divisions-updated', showTeamInfo);
    page?.removeEventListener('beforeunload', warnUnsavedBuses);
    transportation.stop();
    settings.stop();
    publication.stop();
    access.stop();
    opponents.stop();
    tournaments.stop();
    documents.stop();
    website.stop();
    njcom.stop();
    divisionsEditor.stop();
    divisionsTab.onclick = null;
    divisionsTab.hidden = true;
    divisionsPanel.hidden = true;
    tournamentEditor.stop();
    tournamentPagesTab.onclick = null;
    tournamentPagesTab.hidden = true;
    tournamentPagesPanel.hidden = true;
    social.stop();
    liveStream.stop();
    schoolInfo.stop();
    followSchedules.stop();
    committeeTab.onclick = null;
    committeeTab.hidden = true;
    committeePanel.hidden = true;
    committeeFrame.onload = null;
    builderInbox.stop();
    savedSchedules.stop();
    savedSchedulesTab.onclick = null; savedSchedulesTab.hidden = true; savedSchedulesPanel.hidden = true;
    meets.stop(); meetsTab.onclick = null; meetsTab.hidden = true; meetsPanel.hidden = true;
    committeeFrame.removeAttribute('src');
    documentsTab.onclick = null;
    websiteTab.onclick = null;
    if (adResourcesTab) adResourcesTab.onclick = null;
    for (const section of websiteSections) document.getElementById('website-tab-' + section).onclick = null;
    hallOfFame.stop();
    tournamentsTab.onclick = null;
    tournamentsTab.disabled = false;
    accessTab.onclick = null;
    accessTab.disabled = false;
    opponentsTab.onclick = null;
    opponentsTab.disabled = false;
    venuesTab.onclick = null;
    overview.stop();
    teams.stop();
    importer.stop();
    coachList.stop();
    venues.stop();
    extraOpponents.stop();
    coachImport.stop();
    coachesTab.onclick = null;
    teamsTab.onclick = null;
    teamAddToggle.onclick = null;
    coachesTab.disabled = false;
    filterForm.oninput = filterForm.onreset = filterForm.onsubmit = null;
    transportationTab.onclick = null;
    reportsTab.onclick = null;
    reports.stop();
    busSheet.stop();
    settingsTab.onclick = null;
    settingsTab.disabled = false;
    stopFollowingView();
    calendar?.destroy();
    calendarTarget.parentElement.querySelector('.game-details')?.remove();
    preview.onchange = null;
    saveButton.disabled = false;
    form.querySelectorAll('fieldset').forEach(fieldset => fieldset.disabled = false);
    closeEditor.disabled = false;
    scheduleTab.disabled = false;
    addGame.disabled = false;
    transportationTab.disabled = false;
    list.replaceChildren();
  };
  stopWorkspace.leave = action => {
    if (busSheet.dirty() && !window.confirm('Leave without saving the bus times you typed?')) return false;
    askToLeave(action);
    return true;
  };
  return stopWorkspace;
}
