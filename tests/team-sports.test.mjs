// Keeps school-team and builder sport choices aligned with the database's identity resolver.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const api = vm.runInNewContext(read('data/team-sports.js') + '\n({teamSports,teamSportName})');

test('sport identity handles existing gender prefixes and track names without mixing different sports', () => {
  for (const sport of api.teamSports) assert.equal(api.teamSportName(' Girls  ' + sport.toUpperCase(), 'Girls'), sport);
  assert.equal(api.teamSportName('Track & Field', 'Boys'), 'Track');
  assert.equal(api.teamSportName('Winter Track', 'Girls'), 'Track');
  assert.equal(api.teamSportName('Winter Track and Field', 'Coed'), 'Track');
  assert.equal(api.teamSportName('Boys Spring Track & Field', 'Boys'), 'Track');
  assert.equal(api.teamSportName('Girls Soccer', 'Boys'), '');
  assert.equal(api.teamSportName('Tenis', 'Girls'), '');
  assert.notEqual(api.teamSportName('Football'), api.teamSportName('Flag Football'));
  assert.notEqual(api.teamSportName('Field Hockey'), api.teamSportName('Ice Hockey'));
});

test('browser and server controlled sport lists agree', () => {
  const sql = read('supabase/migrations/20261212131825_builder_school_teams.sql');
  const list = sql.match(/unnest\(array\[([\s\S]*?)\]\)/)[1];
  assert.deepEqual([...list.matchAll(/'([^']+)'/g)].map(match => match[1]), Array.from(api.teamSports));
  const quoted = text => [...text.matchAll(/'([^']+)'/g)].map(match => match[1]);
  const sqlTrack = sql.match(/if name in \(([^)]*)\) then name := 'track'/)[1];
  const jsTrack = read('data/team-sports.js').match(/if \(\[([^\]]*)\]\.includes\(name\)\) name = 'track'/)[1];
  assert.deepEqual(quoted(sqlTrack), quoted(jsTrack));
});

test('both team-creation screens load the shared list and provide a required select', () => {
  for (const file of ['admin.html', 'committee-builder.html']) {
    const html = read(file);
    assert.match(html, /<select name="sport" required>/);
    assert.match(html, /src="data\/team-sports.js"/);
  }
});
