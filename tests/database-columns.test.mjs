// The site may only ask for tables and columns the database has: naming a missing one fails the whole request. The files
// in supabase/migrations match what production has run (drafts live apart), so the list is read from them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

// Known gaps, each waiting on a draft migration. Remove a line when its migration has run.
const waiting = {
  'coaches': 'supabase/drafts/20261108000100_coach_emails.sql',
  'coach_email_outbox': 'supabase/drafts/20261108000100_coach_emails.sql',
  'school_transportation_contacts.id': 'supabase/drafts/20261122000100_transportation_contacts_multiple.sql',
};

// Splits on commas that are not inside parentheses: "id,coaches(name,email)" is two parts.
function parts(text) {
  const found = [''];
  let depth = 0;
  for (const letter of text) {
    if (letter === '(') depth++;
    if (letter === ')') depth--;
    if (letter === ',' && !depth) found.push(''); else found[found.length - 1] += letter;
  }
  return found.map(part => part.trim()).filter(Boolean);
}

function migratedColumns() {
  const tables = {};
  for (const name of readdirSync(new URL('supabase/migrations/', root)).filter(file => file.endsWith('.sql')).sort()) {
    const sql = read('supabase/migrations/' + name).replace(/--.*$/gm, '');
    for (const [, table, rest] of sql.matchAll(/create table (?:if not exists )?public\.(\w+)\s*\(([\s\S]*?)\n\);/gi)) {
      tables[table] = new Set(parts(rest).map(part => part.match(/^\w+/)?.[0])
        .filter(word => word && !/^(primary|foreign|unique|check|constraint|exclude)$/i.test(word)));
    }
    for (const [, table, changes] of sql.matchAll(/alter table (?:only )?public\.(\w+)\s([^;]*);/gi)) {
      for (const [, column] of changes.matchAll(/\badd column (?:if not exists )?(\w+)/gi)) tables[table]?.add(column);
      for (const [, column] of changes.matchAll(/\bdrop column (?:if exists )?(\w+)/gi)) tables[table]?.delete(column);
      for (const [, from, to] of changes.matchAll(/\brename column (\w+) to (\w+)/gi)) { tables[table]?.delete(from); tables[table]?.add(to); }
    }
  }
  return tables;
}

function requests() {
  const found = [];
  for (const file of readdirSync(new URL('js/', root)).filter(name => name.endsWith('.js'))) {
    const code = read('js/' + file);
    // client.from('teams')...select('id,sport'), up to the next request.
    for (const chunk of code.split(/(?=\.from\('\w+'\))/).slice(1)) {
      const table = chunk.match(/^\.from\('(\w+)'\)/)[1];
      const select = chunk.split(';')[0].match(/\.select\('([^']*)'/)?.[1];
      found.push({ file, table, columns: parts(select ?? '') });
    }
    // Public pages: /rest/v1/teams, with its columns in select= or searchParams.set('select', ...).
    for (const chunk of code.split(/(?=\/rest\/v1\/(?!rpc\/)\w)/).slice(1)) {
      const table = chunk.match(/^\/rest\/v1\/(\w+)/)[1];
      const near = chunk.slice(0, 700);
      const select = near.match(/^\/rest\/v1\/\w+\?select=([\w,]+)/)?.[1] ?? near.match(/searchParams\.set\('select', '([^']+)'\)/)?.[1];
      found.push({ file, table, columns: parts(select ?? '') });
    }
  }
  return found;
}

test('requests name only tables and columns that production has', () => {
  const tables = migratedColumns();
  assert.ok(tables.games.has('start_time') && tables.schools.has('platform_access'), 'the migrations are read');
  const missing = new Set(), where = {};
  const asked = requests();
  for (const { file, table, columns } of asked) {
    const note = name => { missing.add(name); where[name] = file; };
    if (!tables[table]) { note(table); continue; }
    for (const column of columns) {
      if (column !== '*' && !column.includes('(') && !tables[table].has(column)) note(table + '.' + column);
    }
  }
  assert.ok(asked.length > 40, 'the check still finds the requests');
  const unknown = [...missing].filter(name => !waiting[name]);
  assert.deepEqual(unknown.map(name => where[name] + ': ' + name), []);
  assert.deepEqual(Object.keys(waiting).filter(name => !missing.has(name)), [], 'these gaps are closed: remove them from the list');
});
