// AD Resources → Quick Chart: the transcribed fall chart and how the section shows it.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(read('data/quick-chart.js') + '\nthis.chart = shoreQuickChart;', context);
const chart = JSON.parse(JSON.stringify(context.chart));

test('every chart date is real, and any date outside its fall is flagged for the office', () => {
  const sports = ['Boys Soccer', 'Girls Soccer', 'Gymnastics', 'Tennis', 'Volleyball', 'Cross Country', 'Field Hockey'];
  for (const year of chart.years) {
    assert.deepEqual(year.sports.map(entry => entry.sport), sports, year.label);
    for (const entry of year.sports) {
      for (const [column] of chart.columns) {
        const value = entry[column];
        for (const date of Array.isArray(value) ? value : /^\d/.test(value) ? [value] : []) {
          assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
          const parsed = new Date(date + 'T12:00:00Z');
          assert.equal(parsed.toISOString().slice(0, 10), date, 'a real date: ' + date);
          if (!date.startsWith(year.schoolYear + '-')) assert.ok(entry.note, year.label + ' ' + entry.sport + ' ' + date + ' needs a note');
        }
        if (!Array.isArray(value) && !/^\d/.test(value)) assert.ok(value === '' || value === 'N/A', entry.sport + ' ' + column);
      }
    }
  }
  assert.ok(read('assets/documents/Shore_Conference_Quick_Chart_2025_2028_Fall.pdf').length > 0, 'the original chart is saved');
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

test('after the fall, the chart opens on next year and names the next date', () => {
  const section = mount('2026-12-14');
  assert.equal(all(section).find(item => item.attributes['aria-pressed'] === 'true').textContent, '2027–28');
  assert.equal(text(all(section).find(item => item.className === 'quick-next')), 'Next up Sunday, October 10, 2027: Boys Soccer and Girls Soccer cut-off date');
  assert.equal(cell(section, 'Boys Soccer', 'Cut-off date').className, 'is-next');
  assert.equal(cell(section, 'Tennis', 'Finals').textContent, 'Not set');
  assert.equal(cell(section, 'Gymnastics', '2nd round').textContent, 'N/A');
});

test('during the fall, past rounds dim and flagged entries say why', () => {
  const section = mount('2026-10-20');
  assert.equal(all(section).find(item => item.attributes['aria-pressed'] === 'true').textContent, '2026–27');
  assert.equal(cell(section, 'Girls Soccer', 'Tournament start').className, 'is-past');
  assert.equal(cell(section, 'Girls Soccer', '3rd round').className, 'is-next');
  assert.ok(all(section).some(item => item.className === 'quick-flag'), 'Volleyball is flagged');
  assert.match(text(all(section).find(item => item.className === 'quick-notes')), /Volleyball: The 3rd round, October 25, 2026, is a Sunday/);
  const year2025 = all(section).find(item => item.textContent === '2025–26');
  year2025.onclick();
  assert.equal(text(cell(section, 'Cross Country', 'Cut-off date')), 'Tue Oct 14 & Thu Oct 16');
});
