// Checks reference provenance, matchup rotation, lower-level date comparisons and file isolation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const [m, c, s] = ['marlboro', 'colts-neck', 'shore-regional'];
const key = [c, m].join('|');
const game = (date, home, away) => ({ id: 1, date, home, away });
function schedule(year, level, games = [], changes = {}) {
  return { setup: { sport: 'Tennis', gender: 'Girls', season: 'Fall', roster: [m, c, s],
    division: 'North', meetings: 1, year, level, dates: [...new Set(games.map(game => game.date))], ...changes },
  games: games.map((game, i) => ({ ...game, id: i + 1 })), nextId: games.length + 1 };
}
const sent = document => ({ document, state: 'sent' });
const draft = document => ({ document, state: 'draft' });

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.textContent = ''; }
  replaceChildren(...nodes) { this.children = nodes; }
  append(...nodes) { this.children.push(...nodes); }
  setAttribute(name, value) { this[name] = value; }
  focus() {}
  all() { return [this, ...this.children.flatMap(node => node.all())]; }
  visibleText() { return this.hidden ? '' : [this.textContent, ...this.children.map(node => node.visibleText())].join('\n'); }
}
function fixture(current, records = []) {
  const context = vm.createContext({ document: { createElement: tag => new Element(tag) } });
  const references = vm.runInContext(['data/team-sports.js', 'js/committee-builder.js', 'js/builder-references.js']
    .map(read).join('\n') + '\nbuilderReferences', context);
  const root = new Element('section');
  let changes = 0;
  const controller = references.mount(root, () => { changes++; controller.render(current, records); });
  controller.render(current, records);
  const file = root.all().find(node => node.type === 'file');
  return { controller, root, changes: () => changes, async load(text, name = 'prior.json') {
    file.files = [{ name, size: 512, text: typeof text === 'function' ? text : async () => text }];
    await file.onchange();
  } };
}

test('rotates the last planned meeting for each pairing, not the master most recently saved or its first leg', () => {
  const past = schedule(2026, 'JV', [game('2026-09-05', m, c), game('2026-09-19', c, m)]);
  const current = schedule(2027, 'JV', [game('2027-09-28', m, c), game('2027-09-06', c, m)]);
  const records = [sent(past), sent(schedule(2025, 'JV', [game('2025-11-30', m, c), game('2025-09-08', s, m)])),
    draft(schedule(2026, 'JV', [game('2026-10-07', m, c)])),
    ...[{ sport: 'Soccer' }, { gender: 'Boys' }, { season: 'Spring' }, { level: 'Varsity' }].map(change =>
      sent(schedule(2026, 'JV', [game('2026-10-20', m, c)], change))),
    sent(schedule(2027, 'JV', [game('2027-09-01', m, c)]))];
  const { root, controller } = fixture(current, records);
  assert.equal(controller.history(current, records).get(key), c);
  assert.equal(controller.history(current, records).size, 2);
  assert.match(root.visibleText(), /2 of 3 pairings known · 1 missing · prior host repeated: 1/);
  assert.match(root.visibleText(), /First meeting repeats that host \(2027-09-06\)/);
  assert.match(root.visibleText(), /Sent master · North · 2026/);
  assert.match(root.visibleText(), /not a result/);
});

test('conflicting hosts on the latest date give no preference, even with older uncontested history', () => {
  const records = [m, c].map(host => sent(schedule(2026, 'Varsity', [game('2026-09-10', host, host === m ? c : m)])));
  records.push(sent(schedule(2025, 'Varsity', [game('2025-09-07', m, c)])));
  const current = schedule(2027, 'Varsity');
  const { root, controller } = fixture(current, records);
  assert.equal(controller.history(current, records).size, 0);
  assert.match(root.visibleText(), /1 conflicting/);
  assert.match(root.visibleText(), /Conflicting hosts on 2026-09-10; no preference/);
  assert.doesNotMatch(root.visibleText(), /Varsity coordination/);
});

test('Varsity views show only relevant games including away schools, clearly distinguish drafts, and flag hosting risk', () => {
  const current = schedule(2027, 'Freshman', [game('2027-09-10', m, c)], { roster: [m, c], dates: ['2027-09-10', '2027-09-14'] });
  const records = [sent(schedule(2027, 'Varsity', [game('2027-09-10', m, s), game('2027-09-14', s, c)])),
    draft(schedule(2027, 'Varsity', [game('2027-09-10', s, c)])),
    sent(schedule(2026, 'Varsity', [game('2026-09-01', s, c)])), sent(schedule(2027, 'JV', [game('2027-09-02', s, c)])),
    draft({ setup: schedule(2027, 'Varsity').setup, games: [null, game('2027-02-30', m, c)] })];
  const { root } = fixture(current, records);
  assert.match(root.visibleText(), /3 reference games · 1 possible facility conflict/);
  assert.match(root.visibleText(), /Shore Regional at Marlboro.*Sent master.*Both levels play: Marlboro.*hosts both levels/);
  assert.match(root.visibleText(), /Colts Neck at Shore Regional.*Unsent draft.*Both levels play: Colts Neck/);
  assert.match(root.visibleText(), /2027-09-14.*Selected playing date/);
  assert.doesNotMatch(root.visibleText(), /2026-09-01|2027-09-02|2027-02-30/);
});

test('a standalone backup is read-only, unverified, context-bound and superseded by sent evidence', async () => {
  const current = schedule(2027, 'JV'), snapshot = JSON.stringify(current);
  const past = schedule(2026, 'JV', [game('2026-09-08', m, c)]);
  const { root, controller, load } = fixture(current);
  assert.equal(controller.history(current).size, 0);
  await load(JSON.stringify(past));
  assert.equal(controller.history(current).get(key), m);
  assert.equal(JSON.stringify(current), snapshot);
  assert.match(root.visibleText(), /File: prior.json/);
  assert.match(root.visibleText(), /Send status unverified/);
  const source = sent(schedule(2025, 'JV', [game('2025-09-09', c, m)]));
  assert.equal(controller.history(current, [source]).get(key), c);
  assert.equal(controller.history(schedule(2027, 'Freshman')).size, 0);
  await load('broken');
  assert.match(root.visibleText(), /downloaded from Schedule Builder/);
  assert.equal(controller.history(current).get(key), m, 'failed loading must preserve the selected reference');
  await load(JSON.stringify(schedule(2026, 'Varsity', [game('2026-09-01', m, c)])));
  assert.match(root.visibleText(), /Choose an earlier schedule file for this team level/);
  await load(JSON.stringify(schedule(2027, 'Varsity', [game('2027-09-11', c, m)])), 'current.json');
  assert.match(root.visibleText(), /Varsity coordination · 1 reference game/);
  assert.match(root.visibleText(), /2027-09-11 · Marlboro at Colts Neck — File: current.json/);
  root.all().find(node => node.textContent === 'Remove that file').onclick();
  assert.doesNotMatch(root.visibleText(), /current.json/);
});

test('reset clears a prior account immediately and invalidates any pending file read', async () => {
  const current = schedule(2027, 'JV'), past = schedule(2026, 'JV', [game('2026-09-08', m, c)]);
  const { root, controller, load, changes } = fixture(current);
  await load(JSON.stringify(past), 'private-source.json');
  let finish;
  const late = load(() => new Promise(resolve => { finish = resolve; }));
  controller.clear();
  assert.doesNotMatch(root.visibleText(), /private-source.json|2026-09-08/);
  controller.render(current, []);
  finish(JSON.stringify(past)); await late;
  assert.equal(changes(), 1); assert.equal(controller.history(current).size, 0);
});
