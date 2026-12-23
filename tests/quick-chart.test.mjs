// AD Resources → Quick Chart: the transcribed fall chart and how the section shows it.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(read('data/quick-chart.js') + '\nthis.chart = shoreQuickChart;', context);
const chart = JSON.parse(JSON.stringify(context.chart));

test('every chart date is real, and any date outside its school year is flagged for the office', () => {
  const sports = {
    Fall: ['Boys Soccer', 'Girls Soccer', 'Gymnastics', 'Girls Tennis', 'Girls Volleyball', 'Cross Country', 'Field Hockey'],
    Winter: ['Boys Basketball', 'Girls Basketball', 'Winter Track', 'Bowling', 'Ice Hockey', 'Swimming', 'Wrestling'],
    Spring: ['Baseball', 'Softball', 'Spring Track', 'Boys Volleyball', 'Boys Golf', 'Girls Golf', 'Boys Lacrosse', 'Girls Lacrosse', 'Boys Tennis'],
  };
  assert.deepEqual(chart.seasons.map(season => season.season), ['Fall', 'Winter', 'Spring']);
  for (const season of chart.seasons) for (const year of season.years) {
    assert.deepEqual(year.sports.map(entry => entry.sport), sports[season.season], season.season + ' ' + year.label);
    for (const entry of year.sports) {
      for (const [column] of chart.columns) {
        const value = entry[column];
        for (const date of (Array.isArray(value) ? value : /^\d/.test(value) ? [value] : []).flatMap(item => item.split('/'))) {
          assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
          const parsed = new Date(date + 'T12:00:00Z');
          assert.equal(parsed.toISOString().slice(0, 10), date, 'a real date: ' + date);
          // Fall dates fall in the school year's first calendar year; winter and spring may run into the second.
          const inYear = date >= year.schoolYear + '-07-01' && date < (year.schoolYear + 1) + '-07-01';
          if (!inYear || (season.season === 'Fall' && !date.startsWith(year.schoolYear + '-'))) assert.ok(entry.note, season.season + ' ' + year.label + ' ' + entry.sport + ' ' + date + ' needs a note');
        }
        if (!Array.isArray(value) && !/^\d/.test(value)) assert.ok(value === '' || value === 'N/A', entry.sport + ' ' + column);
      }
    }
  }
  for (const season of chart.seasons) assert.ok(read(season.source).length > 0, season.season + ' chart is saved');
});

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.attributes = {}; this.dataset = {}; this.textContent = ''; this.className = ''; }
  append(...items) { this.children.push(...items.map(item => typeof item === 'string' ? Object.assign(new Element('#text'), { textContent: item }) : item)); }
  replaceChildren(...items) { this.children = []; this.append(...items); }
  setAttribute(name, value) { this.attributes[name] = value; }
}
const all = element => element && typeof element === 'object' ? [element, ...element.children.flatMap(all)] : [];
const text = element => element.textContent + element.children.map(text).join('');
function mount(day) {
  const ctx = vm.createContext({ document: { createElement: tag => new Element(tag) }, Intl, Date, shoreQuickChart: context.chart });
  vm.runInContext(read('js/staff-quick-chart.js') + '\nthis.start = startQuickChart;', ctx);
  const section = new Element('section');
  const view = ctx.start(section, { today: () => new Date(day + 'T12:00:00') });
  view.render();
  return section;
}
const sportOf = th => th && all(th).find(item => item.className === 'quick-sport-name')?.textContent;
const cell = (section, sport, label) => all(section).find(item => item.tag === 'tr' && sportOf(item.children[0]) === sport)
  ?.children.find(item => item.dataset?.label === label);

const pressed = section => all(section).filter(item => item.attributes['aria-pressed'] === 'true').map(item => item.textContent);
const button = (section, label) => all(section).find(item => item.tag === 'button' && item.textContent === label);

test('the chart opens on the season and school year today falls in, with no next-up line or highlights', () => {
  for (const [day, expected] of [['2026-12-14', ['Winter', '2026–27']], ['2026-10-20', ['Fall', '2026–27']],
    ['2027-04-02', ['Spring', '2026–27']], ['2027-08-15', ['Fall', '2027–28']]]) {
    assert.deepEqual(pressed(mount(day)), expected, day);
  }
  const section = mount('2026-10-20');
  assert.equal(all(section).some(item => /quick-next|is-next|is-past/.test(item.className)), false);
});

test('every date reads the same way; a span of days stays on one line', () => {
  const section = mount('2026-12-14');
  assert.equal(text(cell(section, 'Wrestling', 'Cut-off')), 'Tue Jan 19');
  assert.equal(text(cell(section, 'Boys Basketball', 'Finals')), 'Fri–Sun Feb 19–21');
  // A note is a tag under the sport's name in its type's word; pointing at it shows the note. No footnotes.
  const hockey = all(section).find(item => item.tag === 'th' && item.scope === 'row' && sportOf(item) === 'Ice Hockey');
  const tag = all(hockey).find(item => item.className === 'quick-flag is-tentative');
  assert.equal(tag.textContent, 'Tentative');
  assert.match(tag.title, /tentative, pending a committee meeting/);
  assert.equal(all(section).some(item => item.className === 'quick-notes' || item.className === 'quick-mark'), false);
  assert.equal(cell(section, 'Bowling', 'Championship').textContent, 'TBD');
  assert.equal(all(section).find(item => item.tag === 'a').href, 'assets/documents/Shore_Conference_Quick_Chart_2025_2028_Winter.pdf');
  const tables = all(section).filter(item => item.tag === 'table');
  assert.equal(tables.length, 1, 'one table per season and school year');
  const heads = all(tables[0]).filter(item => item.tag === 'th' && item.scope === 'col').map(item => item.textContent);
  assert.deepEqual(heads, ['Sport', 'Cut-off', 'Start', '2nd round', '3rd round', 'Semifinals', 'Finals']);
  const bar = all(tables[0]).find(item => item.tag === 'caption');
  assert.equal(text(all(bar).find(item => item.className === 'quick-title-text')), 'Winter 2026–27', 'the bar over the table names them');
  assert.ok(all(bar).some(item => item.tag === 'a'), 'with the season’s original chart beside it');
});

test('seasons and years switch; names match the division lists; flags and labels stay', () => {
  const section = mount('2026-12-14');
  button(section, 'Spring').onclick();
  assert.deepEqual(pressed(section), ['Spring', '2026–27']);
  assert.equal(text(cell(section, 'Girls Lacrosse', 'Start')), 'Prelim · Sat May 8', 'the chart’s word leads the weekday line');
  assert.ok(cell(section, 'Boys Volleyball', 'Finals'), 'spring volleyball is Boys Volleyball');
  button(section, 'Fall').onclick();
  assert.deepEqual(pressed(section), ['Fall', '2026–27']);
  const volleyball = all(section).find(item => item.tag === 'th' && item.scope === 'row' && sportOf(item) === 'Girls Volleyball');
  assert.match(all(volleyball).find(item => item.className === 'quick-flag is-check').title, /The 3rd round, October 25, 2026, is a Sunday/);
  button(section, '2025–26').onclick();
  assert.equal(text(cell(section, 'Cross Country', 'Cut-off')), 'Tue Oct 14 & Thu Oct 16');
  button(section, '2027–28').onclick();
  assert.equal(text(cell(section, 'Gymnastics', 'Championship')), 'Sat Oct 30');
  assert.equal(cell(section, 'Gymnastics', '2nd round'), undefined, 'one-day events have no rounds');
  assert.equal(cell(section, 'Girls Tennis', 'Finals').textContent, 'TBD');
});

// Edit chart: the conference office types dates in and Save changes publishes them for every AD.
function mountWith({ published = null, canEdit = true, fail = false } = {}) {
  const calls = [];
  const client = {
    async rpc(name, args) {
      calls.push([name, JSON.parse(JSON.stringify(args))]);
      if (fail && name !== 'read_site_page') return { error: { message: 'Only conference admins can update the website.' } };
      return { data: name === 'read_site_page' ? published : '2026-12-15T12:00:00Z', error: null };
    },
  };
  const ctx = vm.createContext({ document: { createElement: tag => new Element(tag) }, Intl, Date, JSON, Promise, shoreQuickChart: context.chart });
  vm.runInContext(read('js/staff-quick-chart.js') + '\nthis.start = startQuickChart;', ctx);
  const section = new Element('section');
  const view = ctx.start(section, { today: () => new Date('2026-10-20T12:00:00'), client, canEdit: () => canEdit, confirmDiscard: () => true });
  view.render();
  return { section, view, calls };
}
const inputs = section => all(section).filter(item => item.tag === 'input' || item.tag === 'textarea');
const field = (section, label) => inputs(section).find(item => item.attributes['aria-label'] === label);
const type = (item, value) => { item.value = value; item.oninput(); };
// Edit chart: open a sport's panel, then use a round's buttons or the sport's own.
const edit = (section, sport) => all(section).find(item => item.tag === 'button' && item.attributes['aria-label'] === 'Edit ' + sport).onclick();
const pressIn = (box, label) => all(box).find(item => item.tag === 'button' && item.textContent === label).onclick();
const round = (section, label) => all(section).find(item => item.className === 'quick-field' && item.dataset.label === label);
const panel = section => all(section).find(item => item.className === 'quick-editor');

test('ADs see no Edit chart button; the office edits once the saved chart has loaded', async () => {
  const ad = mountWith({ canEdit: false });
  await ad.view.loaded();
  assert.equal(button(ad.section, 'Edit chart'), undefined);
  const office = mountWith();
  await office.view.loaded();
  assert.deepEqual(office.calls[0], ['read_site_page', { p_slug: 'quick-chart' }]);
  assert.ok(button(office.section, 'Edit chart'));
  assert.equal(all(office.section).find(item => item.tag === 'a').textContent, 'Original chart (PDF)');
});

test('a published chart replaces the built-in one and says when the office last changed it', async () => {
  const published = JSON.parse(JSON.stringify({ seasons: chart.seasons.map(({ source, ...season }) => season), updatedAt: '2026-12-10T15:00:00Z' }));
  published.seasons[0].years[1].sports[0].finals = '2026-11-14';
  const { section, view } = mountWith({ published, canEdit: false });
  await view.loaded();
  assert.equal(text(cell(section, 'Boys Soccer', 'Finals')), 'Sat Nov 14');
  assert.match(text(section), /Last updated by the conference office on December 10, 2026\./);
  assert.equal(all(section).find(item => item.tag === 'a').href, 'assets/documents/Shore_Conference_Quick_Chart_2025_2028_Fall.pdf');
});

test('typing a date and saving publishes the whole chart at once', async () => {
  const { section, view, calls } = mountWith();
  await view.loaded();
  button(section, 'Edit chart').onclick();
  assert.equal(button(section, 'Save changes').disabled, true);
  assert.equal(field(section, 'Boys Soccer Finals'), undefined, 'the chart stays readable until a sport is opened');
  edit(section, 'Boys Soccer');
  assert.equal(all(section).filter(item => item.className === 'quick-editor').length, 1);
  type(field(section, 'Boys Soccer Finals'), '2026-11-15');
  button(section, 'Save changes').onclick();
  await new Promise(resolve => setTimeout(resolve, 0));
  const [save, publish] = calls.slice(1);
  assert.equal(save[0], 'save_site_page_draft');
  assert.equal(save[1].p_slug, 'quick-chart');
  const fall = save[1].p_content.seasons.find(item => item.season === 'Fall');
  const soccer = fall.years.find(item => item.schoolYear === 2026).sports.find(item => item.sport === 'Boys Soccer');
  assert.equal(soccer.finals, '2026-11-15');
  assert.equal(fall.source, undefined, 'PDF links stay in the site');
  assert.ok(save[1].p_content.updatedAt);
  assert.deepEqual(publish, ['publish_site_page', { p_slug: 'quick-chart' }]);
  assert.equal(button(section, 'Save changes'), undefined, 'back to the chart');
  assert.equal(text(cell(section, 'Boys Soccer', 'Finals')), 'Sun Nov 15');
  assert.match(text(section), /Every AD sees the new chart now/);
});

test('an end date, N/A, a note and a new school year all save in the chart’s own format', async () => {
  const { section, view, calls } = mountWith();
  await view.loaded();
  button(section, 'Edit chart').onclick();
  edit(section, 'Girls Tennis');
  pressIn(round(section, 'Finals'), '+ End date');
  type(field(section, 'Girls Tennis Finals'), '2026-11-06');
  type(field(section, 'Girls Tennis Finals end'), '2026-11-07');
  edit(section, 'Gymnastics');
  assert.equal(field(section, 'Girls Tennis Finals'), undefined, 'one sport open at a time');
  pressIn(round(section, 'Cut-off'), 'Mark N/A');
  pressIn(panel(section), 'Add a note');
  type(field(section, 'Gymnastics note'), 'No cut-off this year.');
  button(section, '+ Start 2028–29').onclick();
  assert.deepEqual(pressed(section), ['Fall', '2028–29']);
  edit(section, 'Boys Soccer');
  type(field(section, 'Boys Soccer Cut-off'), '2028-10-10');
  button(section, 'Save changes').onclick();
  await new Promise(resolve => setTimeout(resolve, 0));
  const fall = calls[1][1].p_content.seasons.find(item => item.season === 'Fall');
  const year = schoolYear => fall.years.find(item => item.schoolYear === schoolYear).sports;
  assert.equal(year(2026).find(item => item.sport === 'Girls Tennis').finals, '2026-11-06/2026-11-07');
  const gymnastics = year(2026).find(item => item.sport === 'Gymnastics');
  assert.equal(gymnastics.cutoff, 'N/A');
  assert.equal(gymnastics.note, 'No cut-off this year.');
  assert.equal(gymnastics.flag, 'Note');
  assert.deepEqual(fall.years.at(-1).label, '2028–29');
  assert.deepEqual(year(2028).map(item => item.sport), year(2027).map(item => item.sport));
  assert.equal(year(2028)[0].cutoff, '2028-10-10');
  assert.equal(year(2028)[1].cutoff, '');
});

test('a half-finished date, a nameless sport or a failed save keeps the office in the editor', async () => {
  const { section, view, calls } = mountWith({ fail: true });
  await view.loaded();
  const before = text(cell(section, 'Boys Soccer', 'Finals'));
  button(section, 'Edit chart').onclick();
  edit(section, 'Boys Soccer');
  pressIn(round(section, 'Finals'), '+ End date');
  button(section, '+ Add a sport').onclick();
  assert.ok(field(section, 'Sport 8 name'), 'a new sport opens ready to name');
  button(section, 'Save changes').onclick();
  assert.equal(calls.length, 1, 'nothing is sent');
  const problems = text(all(section).find(item => item.className === 'quick-message is-error'));
  assert.match(problems, /Fall 2026–27 · Boys Soccer · Finals: pick an end date, or remove it\./);
  assert.match(problems, /Fall 2026–27: every sport needs a name\./);
  pressIn(panel(section), 'Remove this sport');
  edit(section, 'Boys Soccer');
  pressIn(round(section, 'Finals'), 'Remove end date');
  button(section, 'Save changes').onclick();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(calls[1][0], 'save_site_page_draft');
  assert.match(text(all(section).find(item => item.className === 'quick-message is-error')), /The chart was not saved: Only conference admins/);
  assert.ok(button(section, 'Save changes'), 'still editing');
  button(section, 'Cancel').onclick();
  assert.equal(text(cell(section, 'Boys Soccer', 'Finals')), before, 'Cancel puts the saved chart back');
});

test('sports with just a championship follow the rest in the same table, one Championship cell across the rounds', async () => {
  const section = mount('2026-10-20');
  const tables = all(section).filter(item => item.tag === 'table');
  assert.equal(tables.length, 1);
  const sports = table => all(table).filter(item => item.tag === 'th' && item.scope === 'row').map(sportOf);
  assert.deepEqual(sports(tables[0]), ['Boys Soccer', 'Girls Soccer', 'Girls Tennis', 'Girls Volleyball', 'Field Hockey', 'Gymnastics', 'Cross Country']);
  assert.equal(all(section).some(item => /quick-subhead/.test(item.className) || /One-day/.test(item.textContent)), false, 'no "one-day" heading');
  const across = cell(section, 'Cross Country', 'Championship');
  assert.equal(across.colSpan, 5, 'the championship runs across Start to Finals');
  assert.match(across.className, /is-championship/);
  assert.equal(cell(section, 'Cross Country', '2nd round'), undefined, 'no N/A rounds for it');
  assert.equal(text(across), 'Thu Oct 22');
  // Winter's championship-only sports are track, bowling, swimming and wrestling; spring's are track and golf.
  button(section, 'Winter').onclick();
  const winter = all(section).filter(item => item.tag === 'table');
  assert.deepEqual(sports(winter[0]), ['Boys Basketball', 'Girls Basketball', 'Ice Hockey', 'Winter Track', 'Bowling', 'Swimming', 'Wrestling']);
  // Wrestling starts Friday and finishes Saturday on the chart; the two days read as one span.
  assert.equal(text(cell(section, 'Wrestling', 'Championship')), 'Fri–Sat Jan 22–23');
  assert.equal(text(cell(section, 'Winter Track', 'Championship')), 'Thu Jan 28');
  button(section, 'Spring').onclick();
  const spring = all(section).filter(item => item.tag === 'table');
  assert.deepEqual(sports(spring[0]).slice(-3), ['Spring Track', 'Boys Golf', 'Girls Golf']);
  assert.equal(text(cell(section, 'Boys Golf', 'Championship')), 'Mon Apr 26');
  // 2025–26 spring track ran two days on the chart; both show.
  button(section, '2025–26').onclick();
  assert.equal(text(cell(section, 'Spring Track', 'Championship')), 'Wed May 20 & Tue May 26');
  assert.equal(cell(section, 'Boys Golf', 'Cut-off').textContent, 'N/A');
});

test('the office can make a sport championship-only and back; those save their start as the championship day', async () => {
  const { section, view, calls } = mountWith();
  await view.loaded();
  button(section, 'Edit chart').onclick();
  edit(section, 'Gymnastics');
  type(field(section, 'Gymnastics Championship'), '2026-10-31');
  edit(section, 'Girls Tennis');
  pressIn(panel(section), 'Championship only (no rounds)');
  assert.ok(field(section, 'Girls Tennis Championship'), 'tennis now has just a championship date');
  assert.equal(cell(section, 'Girls Tennis', 'Championship').colSpan, 5);
  edit(section, 'Cross Country');
  pressIn(panel(section), 'Give it tournament rounds');
  assert.ok(field(section, 'Cross Country 2nd round'), 'cross country now has rounds to fill in');
  type(field(section, 'Cross Country 2nd round'), '2026-10-24');
  button(section, 'Save changes').onclick();
  await new Promise(resolve => setTimeout(resolve, 0));
  const sports = calls[1][1].p_content.seasons[0].years.find(item => item.schoolYear === 2026).sports;
  const by = name => sports.find(item => item.sport === name);
  assert.deepEqual([by('Gymnastics').format, by('Gymnastics').start, by('Gymnastics').finals, by('Gymnastics').round2], ['one-day', '2026-10-31', '2026-10-31', 'N/A']);
  assert.deepEqual([by('Girls Tennis').format, by('Girls Tennis').start, by('Girls Tennis').semifinals], ['one-day', '2026-10-01', 'N/A']);
  assert.deepEqual([by('Cross Country').format, by('Cross Country').round2, by('Cross Country').round3], [undefined, '2026-10-24', '']);
});

test('a one-day event with two championship days keeps both through an edit and save', async () => {
  const { section, view, calls } = mountWith();
  await view.loaded();
  button(section, 'Spring').onclick();
  button(section, '2025–26').onclick();
  button(section, 'Edit chart').onclick();
  edit(section, 'Spring Track');
  assert.equal(field(section, 'Spring Track Championship date 1').value, '2026-05-20');
  assert.equal(field(section, 'Spring Track Championship date 2').value, '2026-05-26');
  edit(section, 'Girls Golf');
  type(field(section, 'Girls Golf Cut-off'), '2026-04-13');
  button(section, 'Save changes').onclick();
  await new Promise(resolve => setTimeout(resolve, 0));
  const sports = calls[1][1].p_content.seasons.find(item => item.season === 'Spring').years.find(item => item.schoolYear === 2025).sports;
  const track = sports.find(item => item.sport === 'Spring Track');
  assert.deepEqual([track.start, track.finals, track.round2], ['2026-05-20', ['2026-05-20', '2026-05-26'], 'N/A']);
  assert.equal(text(cell(section, 'Spring Track', 'Championship')), 'Wed May 20 & Tue May 26');
  assert.equal(text(cell(section, 'Girls Golf', 'Cut-off')), 'Mon Apr 13');
});

test('wrestling’s Friday-to-Saturday championship saves as a span with Friday as its start', async () => {
  const { section, view, calls } = mountWith();
  await view.loaded();
  button(section, 'Winter').onclick();
  button(section, 'Edit chart').onclick();
  edit(section, 'Wrestling');
  assert.equal(field(section, 'Wrestling Championship').value, '2027-01-22');
  assert.equal(field(section, 'Wrestling Championship end').value, '2027-01-23');
  type(field(section, 'Wrestling Cut-off'), '2027-01-18');
  button(section, 'Save changes').onclick();
  await new Promise(resolve => setTimeout(resolve, 0));
  const wrestling = calls[1][1].p_content.seasons.find(item => item.season === 'Winter').years.find(item => item.schoolYear === 2026).sports.find(item => item.sport === 'Wrestling');
  assert.deepEqual([wrestling.format, wrestling.start, wrestling.finals, wrestling.semifinals], ['one-day', '2027-01-22', '2027-01-22/2027-01-23', 'N/A']);
  assert.equal(text(cell(section, 'Wrestling', 'Championship')), 'Fri–Sat Jan 22–23');
});

test('the office marks a multi-day sport Play by or Play on; it shows under the name with a key, and carries to next year', async () => {
  const { section, view, calls } = mountWith();
  await view.loaded();
  button(section, 'Edit chart').onclick();
  edit(section, 'Boys Soccer');
  const choice = label => all(panel(section)).find(item => item.tag === 'button' && item.textContent === label);
  assert.equal(choice('Not set').attributes['aria-pressed'], 'true', 'the charts don’t say, so it starts unset');
  choice('Play by').onclick();
  assert.equal(choice('Play by').attributes['aria-pressed'], 'true');
  edit(section, 'Field Hockey');
  choice('Play on').onclick();
  edit(section, 'Gymnastics');
  assert.equal(choice('Play by'), undefined, 'one-day championships have no rounds to play by');
  // A new school year copies the year before it.
  button(section, '2027–28').onclick();
  edit(section, 'Boys Soccer');
  choice('Play by').onclick();
  button(section, '+ Start 2028–29').onclick();
  button(section, 'Save changes').onclick();
  await new Promise(resolve => setTimeout(resolve, 0));
  const fall = calls[1][1].p_content.seasons.find(item => item.season === 'Fall');
  const sport = (schoolYear, name) => fall.years.find(item => item.schoolYear === schoolYear).sports.find(item => item.sport === name);
  assert.equal(sport(2026, 'Boys Soccer').play, 'by');
  assert.equal(sport(2026, 'Field Hockey').play, 'on');
  assert.equal(sport(2026, 'Girls Soccer').play, undefined);
  assert.equal(sport(2028, 'Boys Soccer').play, 'by', 'a new school year keeps the setting');
  button(section, '2026–27').onclick();
  const soccer = all(section).find(item => item.tag === 'th' && item.scope === 'row' && sportOf(item) === 'Boys Soccer');
  assert.equal(text(soccer), 'Boys SoccerPlay by');
  assert.ok(all(section).some(item => item.className === 'quick-play is-by'));
  assert.ok(all(section).some(item => item.className === 'quick-play is-on'), 'Play on is shaded');
  const key = text(all(section).find(item => item.className === 'quick-play-key'));
  assert.match(key, /Play by each round must be finished by its date\./);
  assert.match(key, /Play on each round is played on its date\./);
  button(section, 'Winter').onclick();
  assert.equal(all(section).some(item => item.className === 'quick-play-key'), false, 'no key when no sport uses it');
});
