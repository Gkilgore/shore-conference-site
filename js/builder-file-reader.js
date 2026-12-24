// Opens an Excel, CSV or PDF schedule and returns its rows as plain text for js/builder-import.js to read.
// Nothing is uploaded: the file is read in this browser. Uses parseCsv and loadPdfReader from js/staff-import.js.
const builderFileReader = (() => {
  const maxUnpacked = 40 * 1024 * 1024;

  // An .xlsx file is a zip of XML files. Lists the zip's files from the directory at its end.
  function zipEntries(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('This Excel file is damaged or protected by a password. Save a fresh copy and try again.');
    const entries = new Map(), names = new TextDecoder();
    let at = view.getUint32(end + 16, true);
    for (let left = view.getUint16(end + 10, true); left > 0; left--) {
      const name = view.getUint16(at + 28, true);
      entries.set(names.decode(bytes.subarray(at + 46, at + 46 + name)),
        { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) });
      at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return entries;
  }

  async function unzip(bytes, entry, budget) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const start = entry.start + 30 + view.getUint16(entry.start + 26, true) + view.getUint16(entry.start + 28, true);
    const packed = bytes.subarray(start, start + entry.size);
    const stream = new Blob([packed]).stream();
    const reader = (entry.method === 8 ? stream.pipeThrough(new DecompressionStream('deflate-raw')) : stream).getReader();
    const decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      // A small file can unpack to an enormous one; stop before it fills the browser's memory.
      if ((budget.left -= value.length) < 0) {
        await reader.cancel();
        throw new Error('This Excel file is too large to open here. Save only the schedule sheet to a new file.');
      }
      text += decoder.decode(value, { stream: true });
    }
  }

  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const decode = text => text.replace(/&(#x?[\da-f]+|\w+);/gi, (whole, name) => name[0] !== '#' ? entities[name] ?? whole
    : String.fromCodePoint(/^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))));
  // The elements with this name, as [attributes, contents]. Excel writes these files, so their shape is regular.
  const elements = (xml, name) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, 'g'))]
    .map(match => [match[1] ?? '', match[2] ?? '']);
  const attribute = (attributes, name) => {
    const match = attributes.match(new RegExp(`\\s${name}="([^"]*)"`));
    return match ? decode(match[1]) : null;
  };
  // Phonetic guides (rPh) repeat the text in another script.
  const textOf = xml => elements(xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't').map(([, text]) => decode(text)).join('');

  // What a cell's number format shows. A date whose format hides the year is passed on without one: Excel quietly
  // stores the year it was typed in, which is often not the schedule's year.
  function formatKind(id, custom) {
    if (id === 16) return 'day';
    if (id === 17) return null;
    if (id === 14 || id === 15 || id === 22) return 'date';
    if ((id >= 18 && id <= 21) || (id >= 45 && id <= 47)) return 'time';
    const code = (custom.get(id) ?? '').replace(/"[^"]*"|\\.|\[[^\]]*\]|_./g, '').toLowerCase();
    if (/d/.test(code) && /m/.test(code)) return /y/.test(code) ? 'date' : 'day';
    return /h/.test(code) ? 'time' : null;
  }

  function serialText(serial, kind, from1904) {
    if (kind === 'time' || serial < 1) {
      const minutes = Math.round((serial % 1) * 1440) % 1440, hour = Math.floor(minutes / 60);
      return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
    }
    const day = new Date(Date.UTC(1899, 11, 30) + (Math.floor(serial) + (from1904 ? 1462 : 0)) * 86400000);
    return kind === 'day' ? `${day.getUTCMonth() + 1}/${day.getUTCDate()}` : day.toISOString().slice(0, 10);
  }

  function columnNumber(reference) {
    let column = 0;
    for (const letter of reference.match(/^[A-Z]+/)?.[0] ?? '') column = column * 26 + letter.charCodeAt(0) - 64;
    return column - 1;
  }

  async function readWorkbook(bytes) {
    const entries = zipEntries(bytes), budget = { left: maxUnpacked };
    const open = async name => entries.has(name) ? unzip(bytes, entries.get(name), budget) : '';
    const book = await open('xl/workbook.xml');
    if (!book) throw new Error('This isn’t an Excel workbook. Open it in Excel and save it as .xlsx.');
    const links = new Map(elements(await open('xl/_rels/workbook.xml.rels'), 'Relationship')
      .map(([attributes]) => [attribute(attributes, 'Id'), attribute(attributes, 'Target')]));
    const shared = elements(await open('xl/sharedStrings.xml'), 'si').map(([, xml]) => textOf(xml));
    const styles = await open('xl/styles.xml');
    const custom = new Map(elements(styles, 'numFmt').map(([attributes]) => [Number(attribute(attributes, 'numFmtId')), attribute(attributes, 'formatCode')]));
    const kinds = elements(elements(styles, 'cellXfs')[0]?.[1] ?? '', 'xf')
      .map(([attributes]) => formatKind(Number(attribute(attributes, 'numFmtId') ?? 0), custom));
    const from1904 = /<(?:\w+:)?workbookPr[^>]*\sdate1904="(?:1|true)"/.test(book);

    const sheets = [];
    for (const [attributes] of elements(book, 'sheet')) {
      if ((attribute(attributes, 'state') ?? 'visible') !== 'visible') continue;
      const target = links.get(attribute(attributes, 'r:id') ?? attributes.match(/\s\w+:id="([^"]*)"/)?.[1]);
      if (!target) continue;
      const xml = await open(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
      const rows = [];
      let next = 0;
      for (const [rowAttributes, rowXml] of elements(xml, 'row')) {
        const number = Number(attribute(rowAttributes, 'r')) || next + 1;
        next = number;
        // Formatting can reach the sheet's last row; a schedule doesn't.
        if (number > 5000) break;
        const cells = [];
        for (const [cellAttributes, cellXml] of elements(rowXml, 'c')) {
          const reference = attribute(cellAttributes, 'r');
          const column = reference ? columnNumber(reference) : cells.length;
          if (column > 500) continue;
          const type = attribute(cellAttributes, 't') ?? 'n';
          const value = decode(elements(cellXml, 'v')[0]?.[1] ?? '');
          const kind = type === 'n' && value !== '' ? kinds[Number(attribute(cellAttributes, 's') ?? 0)] : null;
          cells[column] = (type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ? textOf(cellXml)
            : type === 'e' ? '' : kind ? serialText(Number(value), kind, from1904) : value).replace(/\s+/g, ' ').trim();
        }
        rows[number - 1] = Array.from(cells, cell => cell ?? '');
      }
      sheets.push({ name: attribute(attributes, 'name') ?? '', rows: Array.from(rows, row => row ?? []) });
    }
    return sheets;
  }

  // PDF text comes in loose pieces. Pieces at one height are a row, and a wide gap in the row starts a new cell.
  function pdfRows(items) {
    const rows = [];
    for (const item of items) {
      if (!item.str?.trim()) continue;
      const [, , c, d, x, y] = item.transform;
      const piece = { text: item.str, x, y, end: x + (item.width || 0), size: Math.hypot(c, d) || 10 };
      const row = rows.find(row => Math.abs(row.y - y) < piece.size / 3);
      if (row) row.pieces.push(piece);
      else rows.push({ y, pieces: [piece] });
    }
    // Narrow columns leave no gap. A place where several rows start a piece, after pieces that end at different
    // spots, is a column's edge ("River" after "Toms" always follows the same spot, so it isn't one).
    const starts = new Map();
    for (const { pieces } of rows) {
      pieces.sort((a, b) => a.x - b.x);
      pieces.forEach((piece, index) => {
        if (!index) return;
        const key = Math.round(piece.x);
        starts.set(key, [...(starts.get(key) ?? []), pieces[index - 1].end]);
      });
    }
    const edge = piece => {
      const ends = [-1, 0, 1].flatMap(near => starts.get(Math.round(piece.x) + near) ?? []);
      return ends.length > 2 && Math.max(...ends) - Math.min(...ends) > piece.size / 2;
    };
    return rows.sort((a, b) => b.y - a.y).map(row => {
      const cells = [];
      for (const piece of row.pieces) {
        const last = cells.at(-1), gap = last ? piece.x - last.end : Infinity;
        if (gap > piece.size / 2 || edge(piece)) cells.push({ text: piece.text, x: piece.x, end: piece.end });
        else {
          last.text += (gap > piece.size / 10 ? ' ' : '') + piece.text;
          last.end = piece.end;
        }
      }
      return cells.map(cell => ({ ...cell, text: cell.text.replace(/\s+/g, ' ').trim() }));
    });
  }

  // Finds each cell's column under a header row. A date can sit at the far side of its column from the cells below it,
  // so the nearest header isn't always the right one. As many columns of cells as headers match up in order. With
  // fewer (a date nobody plays), each cell must sit under a header. Otherwise the table is refused, not read a column off.
  function columnFinder(columns, body) {
    // The first column holds the names (or dates) and is often aligned differently from the rest.
    const edge = Math.min(...body.map(row => row[0].x)), isFirst = cell => cell.x - edge < 1 && cell.x < columns[1].x;
    const cells = body.flat().filter(cell => !isFirst(cell)), headers = columns.slice(1);
    const overlap = (cell, column) => Math.min(cell.end, column.end) - Math.max(cell.x, column.x);
    const under = cell => {
      const shared = headers.map(header => overlap(cell, header)), best = shared.indexOf(Math.max(...shared));
      return shared[best] > 0 ? best : -1;
    };

    // Cells in one column touch the same clear space, or start or end at the same place.
    const together = [(cell, block) => cell.x <= block.end, (cell, block) => cell.x - block.lastX <= 1, (cell, block) => Math.abs(cell.end - block.lastEnd) <= 1];
    for (const [index, joins] of together.entries()) {
      const blocks = [];
      for (const cell of [...cells].sort(index === 2 ? (a, b) => a.end - b.end : (a, b) => a.x - b.x)) {
        const block = blocks.at(-1);
        if (block && joins(cell, block)) {
          block.cells.push(cell);
          Object.assign(block, { x: Math.min(block.x, cell.x), end: Math.max(block.end, cell.end), lastX: cell.x, lastEnd: cell.end });
        } else blocks.push({ x: cell.x, end: cell.end, lastX: cell.x, lastEnd: cell.end, cells: [cell] });
      }
      if (blocks.length !== headers.length) continue;
      // An unheaded column can make up for an empty one: then a cell is under another header, or the sides differ.
      const sides = new Set(blocks.map((block, at) => overlap(block, headers[at]) > 0 ? 0 : Math.sign(block.x - headers[at].x)).filter(Boolean));
      const agrees = blocks.every((block, at) => block.cells.every(cell => overlap(cell, headers[at]) > 0 || under(cell) < 0));
      if (sides.size < 2 && agrees) {
        const found = new Map(blocks.flatMap((block, at) => block.cells.map(cell => [cell, at + 1])));
        return cell => found.get(cell) ?? 0;
      }
    }
    return cell => {
      const at = isFirst(cell) ? 0 : under(cell) + 1;
      if (!at && !isFirst(cell)) throw new Error('This PDF’s columns can’t be lined up with certainty. Use the Excel file, or a PDF with wider columns.');
      return at;
    };
  }

  // Lines a PDF's cells up under the latest header row, so an empty cell stays empty instead of closing the gap.
  // isHeader(cells, nextCells) comes from js/builder-import.js.
  function pdfTable(rows, isHeader) {
    const texts = rows.map(cells => cells.map(cell => cell.text));
    const headers = texts.map((cells, index) => isHeader(cells, texts[index + 1] ?? []));
    let columns = null, find;
    return rows.map((cells, index) => {
      if (headers[index]) {
        const end = headers.indexOf(true, index + 1);
        const body = rows.slice(index + 1, end < 0 ? undefined : end).filter(row => row.length > 1);
        // A grid often leaves the corner above its first column empty; the rows below show whether it did.
        const first = body[0]?.[0];
        columns = [...(first && first.end < cells[0].x ? [{ x: first.x, end: first.end }] : []), ...cells];
        find = body.length ? columnFinder(columns, body) : () => 0;
        return [...Array(columns.length - cells.length).fill(''), ...texts[index]];
      }
      if (!columns || cells.length < 2) return texts[index];
      const line = columns.map(() => '');
      for (const cell of cells) {
        const at = find(cell);
        line[at] += (line[at] ? ' ' : '') + cell.text;
      }
      return line;
    });
  }

  async function readPdf(bytes, isHeader) {
    const pdfjs = await loadPdfReader();
    if (!pdfjs) throw new Error('The PDF reader didn’t load. Check your connection and try again, or use the Excel version.');
    let pdf;
    try { pdf = await pdfjs.getDocument({ data: bytes, isEvalSupported: false }).promise; }
    catch { throw new Error('This PDF could not be opened. It may be damaged or protected by a password.'); }
    const rows = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      rows.push(...pdfRows((await (await pdf.getPage(number)).getTextContent()).items));
    }
    if (!rows.length) throw new Error('This PDF is a picture of a page (a scan), so its text can’t be read. Use the Excel file, or a PDF saved from it.');
    return [{ name: '', rows: pdfTable(rows, isHeader) }];
  }

  // Resolves to [{ name, rows }], one per sheet; a PDF or CSV has one.
  async function read(file, isHeader) {
    const name = file.name.toLowerCase();
    if (file.size > 5 * 1024 * 1024) throw new Error('Choose a schedule file smaller than 5 MB.');
    if (name.endsWith('.csv')) return [{ name: '', rows: parseCsv(await file.text()) }];
    if (name.endsWith('.xls')) throw new Error('This is an older Excel file (.xls). Open it in Excel and save it as .xlsx.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (name.endsWith('.xlsx') || name.endsWith('.xlsm')) return readWorkbook(bytes);
    if (name.endsWith('.pdf')) return readPdf(bytes, isHeader);
    throw new Error('Choose an Excel (.xlsx), CSV or PDF schedule, or a .json file saved from the builder.');
  }

  return { read, readWorkbook, pdfRows, pdfTable };
})();
