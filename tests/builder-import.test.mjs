// Reads made-up division schedules (Excel, PDF pieces and plain rows) through the real reader, parser and builder model.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { deflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const context = vm.createContext({ Blob, DecompressionStream, TextDecoder, DataView, Uint8Array });
vm.runInContext(['data/school-directory.js', 'data/team-sports.js', 'js/staff-import.js', 'js/builder-generator.js', 'js/committee-builder.js',
  'js/builder-file-reader.js', 'js/builder-import.js'].map(file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')).join('\n') +
  '\n;globalThis.out = { builderFileReader, builderImport, committeeBuilder, teamSports, shoreSchoolInitials };', context);
const { builderFileReader: reader, builderImport: importer, committeeBuilder: model, teamSports, shoreSchoolInitials } = context.out;
const names = importer.schoolNames(model.schools, shoreSchoolInitials);
const plain = value => JSON.parse(JSON.stringify(value));
const parse = (rows, name = '') => importer.parse(Array.isArray(rows[0]) ? [{ name, rows }] : rows, { names, divisions: ['A North', 'B North'] });
const read = (parsed, options = {}) => importer.games(parsed, { names, year: 2027, season: 'Fall', ...options });
const ready = result => plain(result.games.filter(game => !game.skip && !game.problems.length).map(game => `${game.date} ${game.away} at ${game.home}`).sort());

const threeGames = ['2027-09-08 marlboro at colts-neck', '2027-09-10 colts-neck at manalapan', '2027-09-14 manalapan at marlboro'];
const grid = [['2027 Girls Varsity Tennis'], ['A North'], ['School', '9/8', '9/10', '9/14'],
  ['Colts Neck', 'MARL', '@ MAN', ''], ['Marlboro', '@ CN', '', 'MAN'], ['Manalapan', 'BYE', 'CN', '@ MARL']];

test('a grid pairs both schools\' lines, reads codes and takes a plain code\'s host from the other line', () => {
  const parsed = parse(grid), result = read(parsed);
  assert.deepEqual(plain(parsed.groups), ['A North']);
  assert.deepEqual(ready(result), threeGames);
  assert.equal(result.games.length, 3);
  assert.deepEqual(plain(importer.details(['file', ...parsed.headings], parsed, { sports: teamSports })),
    { sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall', year: 2027 });
});

test('a grid turned on its side and a list by school give the same games', () => {
  const turned = [['Date', 'Colts Neck', 'Marlboro', 'Manalapan'], ['9/8', 'MARL', '@ CN', ''], ['9/10', '@ MAN', '', 'CN'], ['9/14', '', 'MAN', '@ MARL']];
  assert.deepEqual(ready(read(parse(turned))), threeGames);
  const header = ['Date', 'H/A', 'Opponent'];
  const sheets = [{ name: 'Colts Neck', rows: [header, ['9/8/2027', 'H', 'vs Marlboro'], ['9/10/2027', 'A', '@ Manalapan']] },
    { name: 'Marlboro', rows: [header, ['9/8/2027', 'A', 'Colts Neck'], ['9/14/2027', 'H', 'Manalapan']] },
    { name: 'Manalapan', rows: [header, ['9/10/2027', 'Home', 'Colts Neck'], ['9/14/2027', 'Away', 'Marlboro']] }];
  assert.deepEqual(ready(read(parse(sheets))), threeGames);
});

test('lists read home and away columns, matchup lines and a date shared by several rows', () => {
  assert.deepEqual(ready(read(parse([['Date', 'Time', 'Home', 'Away'], ['Wed 9/8', '4:00 PM', 'Colts Neck', 'Marlboro'],
    ['', '4:00 PM', 'Shore', 'RBC'], ['9/10', '', 'Manalapan', 'Colts Neck']]))),
  ['2027-09-08 marlboro at colts-neck', '2027-09-08 red-bank-catholic at shore-regional', '2027-09-10 colts-neck at manalapan']);
  const lines = parse([['Wednesday, September 8'], ['Marlboro at Colts Neck, 4:00 PM'], ['Home team lines the field'], ['September 10'], ['Manalapan vs Colts Neck']]);
  assert.deepEqual(ready(read(lines)), ['2027-09-08 marlboro at colts-neck', '2027-09-10 colts-neck at manalapan']);
  assert.equal(lines.versus, true);
  assert.equal(lines.unread.length, 1);
});

test('unclear hosts, dates and schools wait for the office, and its answers settle them', () => {
  const parsed = parse([['School', '9/8', '9/10'], ['Colts Neck', 'MARL', 'Marlboro'], ['Marlboro', 'CN', 'vs CN']]);
  let result = read(parsed);
  assert.deepEqual(plain(result.games.map(game => game.problems)), [['The file doesn’t say who is home'], []]);
  result = read(parsed, { fixes: new Map([[result.games[0].id, { home: 'marlboro', away: 'colts-neck' }]]) });
  assert.deepEqual(ready(result), ['2027-09-08 colts-neck at marlboro', '2027-09-10 colts-neck at marlboro']);

  assert.match(read(parse([['School', '9/8', '9/10'], ['Colts Neck', 'vs MARL', ''], ['Marlboro', 'vs CN', '']])).games[0].problems[0], /disagrees/);

  const list = parse([['Date', 'Home', 'Away'], ['Rain', 'Marlboro', 'Holmdel'], ['9/9', 'Brick', 'Marlboro'], ['9/9/2026', 'Holmdel', 'Howell']]);
  result = read(list);
  assert.deepEqual(plain(result.games.map(game => game.problems[0])), ['Check the date', 'School not recognized', 'Not in the 2027 fall season']);
  assert.deepEqual(ready(read(list, { choices: new Map([['brick', 'brick-memorial']]) })), ['2027-09-09 marlboro at brick-memorial']);
});

test('games against a school the site doesn\'t have can be left out by name', () => {
  const parsed = parse([['Date', 'Home', 'Away'], ['9/8', 'Marlboro', 'Holmdel'], ['9/10', 'Marlboro', 'Princeton'], ['9/14', 'Princeton', 'Holmdel']]);
  assert.equal(read(parsed).games.filter(game => !game.skip && game.problems.length).length, 2);
  const result = read(parsed, { choices: new Map([['princeton', false]]) });
  assert.equal(result.games.filter(game => game.left && game.skip).length, 2);
  assert.deepEqual(ready(result), ['2027-09-08 holmdel at marlboro']);
});

test('nothing in a file disappears silently', () => {
  const parsed = parse([['School', '9/8', 'Sept', '9/10'], ['Colts Neck', 'vs MARL', '@ MAN', '@ HOL'], ['Marlboro', '@ CN', '', ''], ['Notes', 'Rain dates to follow', '', '']]);
  assert.deepEqual(plain(parsed.undated), ['Sept']);
  assert.equal(parsed.unread.length, 1);
  const outside = read(parsed).games.find(game => game.date === '2027-09-10');
  assert.equal(outside.outside && outside.skip, true);
});

test('school names from every saved division list are understood; shared short names are not guessed', () => {
  const map = JSON.parse(readFileSync(new URL('../docs/source-archive/division-name-map.json', import.meta.url), 'utf8'));
  for (const [printed, slug] of Object.entries(map.slugs)) {
    if (!map.typos[printed]) assert.equal(names.find(printed, new Set()).slug, slug, printed);
  }
  for (const printed of Object.keys(map.ambiguous)) assert.equal(names.find(printed, new Set()).slug, null, printed);
  assert.equal(names.find('SR', new Set()).slug, null);
  assert.equal(names.find('SR', new Set(['saint-rose'])).slug, 'saint-rose');
});

test('dates: winter runs into the next year, a wrong weekday is noticed, records are not dates', () => {
  const winter = { year: 2026, season: 'Winter' };
  assert.equal(importer.dateValue(importer.dateParts('1/5'), winter).date, '2027-01-05');
  assert.equal(importer.dateValue(importer.dateParts('Dec. 18'), winter).date, '2026-12-18');
  assert.equal(importer.dateValue(importer.dateParts('Tue 9/8'), { year: 2027, season: 'Fall' }).weekdayDiffers, true);
  assert.equal(importer.dateValue(importer.dateParts('2/30'), winter), null);
  for (const text of ['3-4', '13/1', 'Monmouth', '4:00 PM']) assert.equal(importer.dateParts(text), null, text);
});

test('the finished schedule opens in the builder locked, with its own dates and no streak limit', () => {
  const schedule = importer.schedule(read(parse(grid)), { sport: 'Tennis', gender: 'Girls', level: 'Varsity', season: 'Fall', year: 2027, division: 'A North' });
  const opened = model.restore(schedule);
  assert.equal(opened.games.length, 3);
  assert.ok(opened.games.every(game => game.locked));
  assert.deepEqual(plain(opened.setup.dates), ['2027-09-08', '2027-09-10', '2027-09-14']);
  assert.equal(opened.setup.meetings, 1);
  assert.equal(opened.setup.maxStreak, 0);
  assert.deepEqual(plain(model.review(opened).issues), []);
});

function workbook(files) {
  const chunks = [], directory = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text)), title = Buffer.from(name), local = Buffer.alloc(30), entry = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(title.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(title.length, 28); entry.writeUInt32LE(at, 42);
    chunks.push(local, title, data); directory.push(entry, title); at += 30 + title.length + data.length;
  }
  const end = Buffer.alloc(22), count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...chunks, ...directory, end]));
}

test('Excel: shared text, blank cells, hidden sheets, and dates as the sheet shows them', async () => {
  const sheet = rows => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
  const bytes = workbook({
    'xl/workbook.xml': '<workbook><sheets><sheet name="A &amp; B" sheetId="1" r:id="r1"/><sheet name="Old" sheetId="2" state="hidden" r:id="r2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Home</t></si><si><r><t>Colts </t></r><r><t>Neck</t></r></si></sst>',
    'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="ddd m/d"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="18"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': sheet('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
      '<row r="3"><c r="A3" s="1"><v>46638</v></c><c r="B3" s="2"><v>46638</v></c><c r="C3" s="3"><v>0.6875</v></c><c r="D3" t="inlineStr"><is><t>RBC</t></is></c><c r="E3"><v>12</v></c></row>'),
    'xl/worksheets/sheet2.xml': sheet(''),
  });
  assert.deepEqual(plain(await reader.readWorkbook(bytes)), [{ name: 'A & B', rows: [['Home', '', 'Colts Neck'], [], ['2027-09-08', '9/8', '4:30 PM', 'RBC', '12']] }]);
  await assert.rejects(reader.readWorkbook(new Uint8Array(100)), /damaged/);
});

const piece = (str, x, y, width) => ({ str, width, transform: [10, 0, 0, 10, x, y] });
test('PDF: a blank cell stays blank, and right-aligned dates over left-aligned names keep their own columns', () => {
  const rows = reader.pdfRows([piece('9/8', 145, 100, 14), piece('9/10', 195, 100, 14), piece('9/14', 245, 100, 14),
    piece('Colts', 20, 80, 22), piece('Neck', 45, 80, 20), piece('CN', 110, 80, 10), piece('CN', 210, 80, 10),
    piece('Marlboro', 20, 60, 40), piece('TH', 160, 60, 10), piece('TH', 210, 60, 10)]);
  assert.deepEqual(plain(reader.pdfTable(rows, importer.isHeader(names))),
    [['', '9/8', '9/10', '9/14'], ['Colts Neck', 'CN', '', 'CN'], ['Marlboro', '', 'TH', 'TH']]);
});

test('PDF: a table whose columns can\'t be matched with certainty is refused', () => {
  const header = [100, 150, 200].map((x, index) => piece(['9/8', '9/10', '9/14'][index], x, 100, 12));
  const cells = [[125, 7], [128, 9], [176, 6], [179, 8]].map(([x, width], index) => piece('CN', x, 80 - 20 * index, width));
  const rows = reader.pdfRows([...header, ...cells, ...cells.map((_, index) => piece('Marlboro', 20, 80 - 20 * index, 40))]);
  // Two columns of cells for three dates, between the headings.
  assert.throws(() => reader.pdfTable(rows, importer.isHeader(names)), /lined up with certainty/);

  // A date nobody plays, with cells to the right of their own heading: once read as the next date.
  const sparse = reader.pdfRows([piece('9/8', 100, 100, 14), piece('9/10', 150, 100, 20),
    piece('Colts Neck', 20, 80, 45), piece('MARL', 120, 80, 20), piece('Marlboro', 20, 60, 40), piece('@ CN', 120, 60, 20)]);
  assert.throws(() => reader.pdfTable(sparse, importer.isHeader(names)), /lined up with certainty/);
});
