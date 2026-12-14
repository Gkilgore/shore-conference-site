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
    Fall: ['Boys Soccer', 'Girls Soccer', 'Gymnastics', 'Tennis', 'Volleyball', 'Cross Country', 'Field Hockey'],
    Winter: ['Boys Basketball', 'Girls Basketball', 'Winter Track', 'Bowling', 'Ice Hockey', 'Swimming', 'Wrestling'],
    Spring: ['Baseball', 'Softball', 'Spring Track', 'Volleyball', 'Boys Golf', 'Girls Golf', 'Boys Lacrosse', 'Girls Lacrosse', 'Tennis'],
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

test('in December, the chart opens on winter and names the next date', () => {
  const section = mount('2026-12-14');
  assert.deepEqual(pressed(section), ['Winter', '2026–27']);
  assert.equal(text(all(section).find(item => item.className === 'quick-next')), 'Next up · Winter Tuesday, January 19, 2027: Wrestling cut-off date');
  assert.equal(cell(section, 'Wrestling', 'Cut-off date').className, 'is-next');
  assert.equal(text(cell(section, 'Boys Basketball', 'Finals')), 'Fri Feb 19 – Sun Feb 21', 'a span of days');
  assert.ok(all(section).some(item => item.className === 'quick-flag' && item.textContent === 'Tentative'), 'Ice Hockey is tentative');
  assert.equal(cell(section, 'Bowling', 'Finals').textContent, 'Not set');
  assert.equal(all(section).find(item => item.tag === 'a').href, 'assets/documents/Shore_Conference_Quick_Chart_2025_2028_Winter.pdf');
});

test('seasons and years switch; spring shows the chart’s Prelim label', () => {
  const section = mount('2026-12-14');
  button(section, 'Spring').onclick();
  assert.deepEqual(pressed(section), ['Spring', '2026–27']);
  assert.equal(text(cell(section, 'Girls Lacrosse', 'Tournament start')), 'Sat May 8 Prelim');
  button(section, 'Fall').onclick();
  button(section, '2027–28').onclick();
  assert.deepEqual(pressed(section), ['Fall', '2027–28']);
  assert.equal(cell(section, 'Gymnastics', '2nd round').textContent, 'N/A');
  assert.equal(cell(section, 'Tennis', 'Finals').textContent, 'Not set');
});

test('during the fall, past rounds dim and flagged entries say why', () => {
  const section = mount('2026-10-20');
  assert.deepEqual(pressed(section), ['Fall', '2026–27']);
  assert.equal(cell(section, 'Girls Soccer', 'Tournament start').className, 'is-past');
  assert.equal(cell(section, 'Girls Soccer', '3rd round').className, 'is-next');
  assert.ok(all(section).some(item => item.className === 'quick-flag' && item.textContent === 'Check'), 'Volleyball is flagged');
  assert.match(text(all(section).find(item => item.className === 'quick-notes')), /Volleyball: The 3rd round, October 25, 2026, is a Sunday/);
  button(section, '2025–26').onclick();
  assert.equal(text(cell(section, 'Cross Country', 'Cut-off date')), 'Tue Oct 14 & Thu Oct 16');
});
