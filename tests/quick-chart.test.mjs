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
const cell = (section, sport, label) => all(section).find(item => item.tag === 'tr' && item.children[0]?.textContent === sport)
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
  const notes = () => text(all(section).find(item => item.className === 'quick-notes'));
  assert.match(notes(), /\* Ice Hockey · Tentative: The chart marks these dates tentative/);
  const hockey = all(section).find(item => item.tag === 'th' && item.scope === 'row' && text(item) === 'Ice Hockey*');
  assert.ok(hockey, 'Ice Hockey carries a * for its note');
  assert.equal(cell(section, 'Bowling', 'Finals').textContent, 'Not set');
  assert.equal(all(section).find(item => item.tag === 'a').href, 'assets/documents/Shore_Conference_Quick_Chart_2025_2028_Winter.pdf');
  const heads = all(section).filter(item => item.tag === 'th' && item.scope === 'col').map(item => item.textContent);
  assert.deepEqual(heads, ['Sport', 'Cut-off', 'Start', '2nd round', '3rd round', 'Semifinals', 'Finals']);
});

test('seasons and years switch; names match the division lists; flags and labels stay', () => {
  const section = mount('2026-12-14');
  button(section, 'Spring').onclick();
  assert.deepEqual(pressed(section), ['Spring', '2026–27']);
  assert.equal(text(cell(section, 'Girls Lacrosse', 'Start')), 'Sat May 8*');
  assert.match(text(all(section).find(item => item.className === 'quick-notes')), /\* Girls Lacrosse · Start: The chart marks this date “Prelim\.”/);
  assert.ok(cell(section, 'Boys Volleyball', 'Finals'), 'spring volleyball is Boys Volleyball');
  button(section, 'Fall').onclick();
  assert.deepEqual(pressed(section), ['Fall', '2026–27']);
  assert.match(text(all(section).find(item => item.className === 'quick-notes')), /\* Girls Volleyball · Check: The 3rd round, October 25, 2026, is a Sunday/);
  button(section, '2025–26').onclick();
  assert.equal(text(cell(section, 'Cross Country', 'Cut-off')), 'Tue Oct 14 & Thu Oct 16');
  button(section, '2027–28').onclick();
  assert.equal(cell(section, 'Gymnastics', '2nd round').textContent, 'N/A');
  assert.equal(cell(section, 'Girls Tennis', 'Finals').textContent, 'Not set');
});
