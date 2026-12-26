// Imports games from a CSV file: reads it, previews every row, flags problems, then saves the ready rows.
const importColumns = ['date', 'start_time', 'sport', 'home_away', 'opponent',
  'location', 'bus_departure', 'pickup_location', 'early_dismissal_time', 'return_time', 'transport_notes', 'notes', 'type'];
// Schedule formats the importer can read. Each entry maps a file's column names (lowercase) to the site's fields.
// To teach the importer a new format, add an entry with that file's column names; columns not listed are ignored.
// The header row may sit below title lines, so exported reports work without editing.
const importFormats = [
  { name: 'Shore Conference template', columns: {
    game_date: 'date', time: 'start_time', start: 'start_time', 'home/away': 'home_away', home_or_away: 'home_away',
    venue: 'location', 'bus departure': 'bus_departure', bus: 'bus_departure', pickup: 'pickup_location',
    'early dismissal': 'early_dismissal_time', 'early dismissal time': 'early_dismissal_time',
    return: 'return_time', opponents: 'opponent', transportation_notes: 'transport_notes', game_notes: 'notes',
    'game type': 'type', game_type: 'type', 'game or scrimmage': 'type',
  } },
  // "Sports Schedule Report" export: a title line, then Number, Start Date, Start Time, Sport, H/A, Opponents/Title, Type, Facility.
  { name: 'Sports Schedule Report', columns: {
    'start date': 'date', 'start time': 'start_time', 'h/a': 'home_away', 'opponents/title': 'opponent', facility: 'location',
  } },
];
const importAliases = Object.assign({}, ...importFormats.map(format => format.columns));
const requiredImportColumns = ['date', 'start_time', 'sport', 'home_away', 'opponent', 'location'];

function importHeader(row) {
  return row.map(name => {
    const key = name.trim().toLowerCase();
    return importAliases[key] ?? importAliases[key.replace(/ /g, '_')] ?? key.replace(/ /g, '_');
  });
}

// The header is the first of the opening rows that names every required column.
// If none does, report what the closest row is missing.
function findImportHeader(rows) {
  let best = { index: 0, header: importHeader(rows[0] ?? []), missing: requiredImportColumns };
  for (let index = 0; index < Math.min(rows.length, 25); index++) {
    const header = importHeader(rows[index]);
    const missing = requiredImportColumns.filter(name => !header.includes(name));
    if (!missing.length) return { index, header, missing };
    if (missing.length < best.missing.length) best = { index, header, missing };
  }
  return best;
}

// Gender and level written into a sport name, as in "BOYS VARSITY BASKETBALL" or "Boys and Girls VARSITY SWIMMING".
function sportParts(value) {
  const text = value.replace(/\s+/g, ' ').trim();
  const boys = /\bboys\b/i.test(text), girls = /\bgirls\b/i.test(text);
  const gender = boys && girls || /\bcoed\b/i.test(text) ? 'Coed' : boys ? 'Boys' : girls ? 'Girls' : null;
  const level = /\b(jv|junior varsity)\b/i.test(text) ? 'JV' : /\bfreshman\b/i.test(text) ? 'Freshman'
    : /\bvarsity\b/i.test(text) ? 'Varsity' : null;
  const core = text.replace(/\b(boys|girls|coed|and|junior varsity|varsity|jv|freshman)\b|&/gi, ' ').replace(/\s+/g, ' ').trim();
  return { gender, level, core: core || text };
}

function parseCsv(text) {
  const rows = [[]];
  let field = '';
  let quoted = false;
  text = text.replace(/^﻿/, '');
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { rows.at(-1).push(field); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++;
      rows.at(-1).push(field);
      field = '';
      rows.push([]);
    } else field += char;
  }
  rows.at(-1).push(field);
  return rows.filter(row => row.some(cell => cell.trim()));
}

function importDate(value) {
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let [year, month, day] = match ? match.slice(1) : [];
  if (!match && (match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) {
    [month, day, year] = match.slice(1);
    if (year.length === 2) year = '20' + year;
  }
  // Handle text format like "TUESDAY, DEC 08, 2026" or "MONDAY, JANUARY 04, 2027"
  if (!match && (match = value.match(/^[A-Za-z]+,\s*([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/))) {
    const monthName = match[1].toUpperCase();
    day = match[2];
    year = match[3];
    const months = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
    month = months[monthName.substring(0, 3)];
  }
  if (!match) return null;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (date.getMonth() !== Number(month) - 1 || date.getDate() !== Number(day)) return null;
  return year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

function importTime(value) {
  // Exported reports may add a time zone ("2:30 PM EST"); games are local, so drop it.
  const plain = value.trim().toLowerCase().replace(/\s+(e|c|m|p)[sd]?t$/, '');
  const match = plain.match(/^(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (match[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (match[3].startsWith('p') ? 12 : 0);
  } else if (!match[2]) return null;
  if (hour > 23 || minute > 59) return null;
  return String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
}

function timeLabel(time) {
  const [hour, minute] = time.split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
}

function pickValue(value, choices) {
  let key = value.trim().toLowerCase();
  // For single-character symbols like @, check before stripping
  if (key === '@' || key === 'a' || key === 'h') {
    for (const [result, words] of Object.entries(choices)) if (words.includes(key)) return result;
  }
  // Strip punctuation for multi-character patterns
  key = key.replace(/[.'"–—-]/g, '');
  for (const [result, words] of Object.entries(choices)) if (words.includes(key)) return result;
  return null;
}

// Keep schedule-format notes separate from the opponent's name. Reports may repeat the name
// ("vs Manalapan  vs Manalapan") or add an event title after a slash ("vs Saint Rose / Senior Night").
function importedOpponentParts(value) {
  const strip = text => text.trim().replace(/^(?:@|at|vs\.?)\s+/i, '').trim();
  // "Scrimmage" written around the name ("Visitor (Scrimmage)", "Scrimmage vs Visitor", "Visitor - scrimmage")
  // marks the game and is not part of the opponent's name.
  const marked = /\bscrimmage\b/i.test(value ?? '');
  let plain = strip(String(value ?? '').replace(/^\s*scrimmage\s*[:\-]?\s*/i, '')
    .replace(/\s*(?:[(\[]\s*scrimmage\s*[)\]]|[-–:]\s*scrimmage)\s*$/i, ''));
  const format = plain.match(/\s*\/\s*(VS\/JV\s+\d+\s+quarters?)\s*$/i);
  if (format) plain = plain.slice(0, format.index);
  const titled = plain.match(/^(.*?)\s+\/\s+(.+)$/);
  const title = titled ? titled[2].trim() : null;
  if (titled) plain = titled[1];
  const repeated = plain.match(/^(.+?)\s+(?:@|at|vs\.?)\s+(.+)$/i);
  if (repeated && repeated[1].trim().toLowerCase() === repeated[2].trim().toLowerCase()) plain = repeated[1];
  return { name: plain.replace(/\s+/g, ' ').trim(), title, scrimmage: marked };
}

function importedOpponent(value) {
  return importedOpponentParts(value).name;
}

// Fuzzy match a sport name to known sports, correcting minor spelling errors.
function matchSport(input, gender) {
  if (!input) return null;
  
  // Build list of all known sports
  const knownSports = [];
  for (const season of ['Fall', 'Winter', 'Spring']) {
    knownSports.push(...sportSeasons[season]);
  }
  
  // Normalize input
  const normalized = input.trim();
  
  // Try exact case-insensitive match first
  const exact = knownSports.find(sport => sport.toLowerCase() === normalized.toLowerCase());
  if (exact) return exact;
  
  // Try with gender prefix (e.g., "Tennis" -> "Girls Tennis" or "Boys Tennis")
  if (gender) {
    const withGender = knownSports.find(sport => 
      sport.toLowerCase() === (gender + ' ' + normalized).toLowerCase());
    if (withGender) return withGender;
  }
  
  // Fuzzy match: find closest match by edit distance
  const threshold = 0.75; // 75% similarity required
  let bestMatch = null;
  let bestScore = threshold;
  
  for (const sport of knownSports) {
    const score = editDistanceSimilarity(normalized, sport);
    if (score > bestScore) {
      bestScore = score;
      bestMatch = sport;
    }
  }
  
  return bestMatch;
}

// Calculate string similarity using normalized edit distance (0 to 1, where 1 is identical)
function editDistanceSimilarity(a, b) {
  a = a.toLowerCase();
  b = b.toLowerCase();
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  const distance = editDistance(a, b);
  return 1 - (distance / maxLen);
}

// Calculate edit distance (Levenshtein distance)
function editDistance(a, b) {
  const matrix = Array(b.length + 1).fill(null).map(() => Array(a.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) matrix[0][i] = i;
  for (let j = 0; j <= b.length; j++) matrix[j][0] = j;
  for (let j = 1; j <= b.length; j++) {
    for (let i = 1; i <= a.length; i++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[j][i] = Math.min(
        matrix[j][i - 1] + 1,
        matrix[j - 1][i] + 1,
        matrix[j - 1][i - 1] + cost
      );
    }
  }
  return matrix[b.length][a.length];
}

// Helper functions for PDF text parsing
// Turns PDF.js text pieces into lines for parsePdfScheduleText. PDF.js gives a piece's place in transform: [4] across,
// [5] up the page. Pieces at about the same height are one row, and a wide gap in a row starts a new line, since the
// parser reads one cell per line (a schedule table has the time, H or A, and opponent side by side).
function pdfTextLines(items) {
  const rows = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [, , c, d, x, y] = item.transform;
    const piece = { text: item.str.trim(), spaced: /^\s/.test(item.str), spaceAfter: /\s$/.test(item.str), x, y, end: x + (item.width || 0), size: Math.hypot(c, d) || 10 };
    const row = rows.find(row => Math.abs(row.y - y) < piece.size / 3);
    if (row) row.pieces.push(piece);
    else rows.push({ y, pieces: [piece] });
  }
  return rows.sort((a, b) => b.y - a.y).flatMap(row => {
    const lines = [];
    let last = null;
    for (const piece of row.pieces.sort((a, b) => a.x - b.x)) {
      const gap = last ? piece.x - last.end : Infinity;
      if (gap > piece.size) lines.push(piece.text);
      else lines[lines.length - 1] += (gap > piece.size / 10 || piece.spaced || last.spaceAfter ? ' ' : '') + piece.text;
      last = piece;
    }
    return lines;
  });
}

function parsePdfScheduleText(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l);
  const games = [];
  let currentDate = null;
  let i = 0;

  // Pattern for day of week with date (e.g., "TUESDAY, DEC 08, 2026")
  const datePattern = /^(MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY),?\s+([A-Z]+)\s+(\d{1,2}),?\s+(\d{4})/i;
  
  // Pattern for time (e.g., "4:00pm", "5:30pm")
  const timePattern = /^\d{1,2}:\d{2}\s*(am|pm|a\.m\.|p\.m\.)?/i;

  while (i < lines.length) {
    const line = lines[i];
    
    // Check for date line
    const dateMatch = line.match(datePattern);
    if (dateMatch) {
      const monthStr = dateMatch[2];
      const day = dateMatch[3];
      const year = dateMatch[4];
      currentDate = parseMonthDayYear(monthStr, day, year);
      i++;
      continue;
    }

    // Check for time line
    if (currentDate && timePattern.test(line)) {
      const timeStr = formatTime(line);
      
      // Look ahead for the rest of the game info
      let homeAway = '';
      let opponent = '';
      let location = '';
      let status = '';
      let type = '';
      let j = i + 1;

      // Next line should have home/away indicator (H or A)
      if (j < lines.length) {
        const nextLine = lines[j];
        if (nextLine === 'H' || nextLine.match(/^Home/i)) {
          homeAway = 'Home';
          j++;
        } else if (nextLine === 'A' || nextLine.match(/^Away/i) || nextLine === '@') {
          homeAway = 'Away';
          j++;
        }
      }

      // Look for opponent name and other details in next few lines
      while (j < lines.length && j < i + 10) {
        const nextLine = lines[j];
        
        // Stop if we hit another date
        if (nextLine.match(datePattern)) break;
        
        // Check if this line has opponent info
        const opMatch = nextLine.match(/(?:@\s+|vs\.?\s+|VS\s+)(.+?)(?:\s*\/|$)/i);
        if (opMatch) {
          opponent = opMatch[1].trim();
          // Remove extra info after the opponent name
          opponent = opponent.replace(/\s+or\s+.*/i, '').replace(/\s+\(.*\)/, '').trim();
        }
        
        // Check for game type (SCRIMMAGE, GAME, TOURNAMENT, Play Day)
        if (nextLine.match(/^(SCRIMMAGE|GAME|TOURNAMENT|Play Day)/i)) {
          status = 'Scheduled';
          type = /^SCRIMMAGE/i.test(nextLine) ? 'Scrimmage' : 'Game';
          j++;
          break;
        }
        
        // Check for facility/location - but skip if it's just a category label
        if (nextLine.match(/(?:Gym|Gymnasium|Field|School|Court|Arena|Main|North|South|East|West|Off Site)/i)
            && !nextLine.match(/^(Sport|Start Time|H\/A|Opponents|Type|Facility|Girls Varsity)$/i)) {
          if (!location) {
            // "@ Marlboro / Main Gym" names the opponent, then the venue.
            location = opMatch ? nextLine.replace(/^[^/]*\/\s*/, '') : nextLine;
          }
        }
        
        j++;
      }

      // Add the game if we have enough info
      if (currentDate && timeStr) {
        games.push({
          date: currentDate,
          start_time: timeStr,
          home_away: homeAway,
          opponent: opponent.replace(/\s+\/.*$/, '').trim() || 'TBD',
          location: location.replace(/\s+-.*$/, '').trim() || 'TBD',
          status: status || 'Scheduled',
          type: type || 'Game',
          notes: ''
        });
      }

      i = j;
      continue;
    }

    i++;
  }

  return games;
}

function parseMonthDayYear(monthStr, day, year) {
  const monthMap = {
    'JAN': '01', 'JANUARY': '01',
    'FEB': '02', 'FEBRUARY': '02',
    'MAR': '03', 'MARCH': '03',
    'APR': '04', 'APRIL': '04',
    'MAY': '05',
    'JUN': '06', 'JUNE': '06',
    'JUL': '07', 'JULY': '07',
    'AUG': '08', 'AUGUST': '08',
    'SEP': '09', 'SEPTEMBER': '09',
    'OCT': '10', 'OCTOBER': '10',
    'NOV': '11', 'NOVEMBER': '11',
    'DEC': '12', 'DECEMBER': '12'
  };

  const month = monthMap[monthStr.toUpperCase()];
  if (!month) return null;

  return `${year}-${month}-${String(day).padStart(2, '0')}`;
}

function formatTime(timeStr) {
  // Convert "4:00pm" to "16:00" format, keeping "TBD" as-is
  if (timeStr.toLowerCase() === 'tbd') return 'TBD';
  
  const match = timeStr.match(/^(\d{1,2}):(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/i);
  if (!match) return timeStr;

  let hour = Number(match[1]);
  const minute = match[2];
  const meridiem = match[3];

  if (meridiem) {
    if (hour === 12) {
      hour = meridiem.toLowerCase().startsWith('a') ? 0 : 12;
    } else if (meridiem.toLowerCase().startsWith('p')) {
      hour += 12;
    }
  }

  return `${String(hour).padStart(2, '0')}:${minute}`;
}

function escapeCsvCell(value) {
  if (!value) return '';
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return '"' + value.replace(/"/g, '""') + '"';
  }
  return value;
}

// PDF.js reads PDF schedules. It is a large library, so it loads the first time a PDF is chosen, from the same CDN as
// the site's other libraries and checked against its published hash. It fetches its own worker file from beside it.
const pdfReaderScript = ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
  'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e'];
let pdfReader;
// Resolves to PDF.js, or null when it can't load; the next PDF chosen tries again.
function loadPdfReader() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  pdfReader ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    [script.src, script.integrity] = pdfReaderScript;
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve(window.pdfjsLib);
    script.onerror = reject;
    document.head.append(script);
  }).catch(() => { pdfReader = null; return null; });
  return pdfReader;
}

// Combines file previews before any saves, with one duplicate set and accurate file/row labels.
async function previewScheduleFiles(files, check, teamInfo) {
  const rows = [], errors = [], seen = new Set();
  if (files.length > 20) return { rows, errors: ['Choose up to 20 files at a time.'] };
  for (const file of files) {
    if (file.size > 1048576) { errors.push(file.name + ': over 1 MB. Split this file into smaller files.'); continue; }
    
    // Handle PDF files: attempt extraction via PDF.js if it loads
    if (/\.pdf$/i.test(file.name)) {
      const pdfjs = await loadPdfReader();
      if (!pdfjs) {
        errors.push(file.name + ': PDF could not be converted. Try uploading as CSV instead.');
        continue;
      }
      let allText = '';
      try {
        const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
        
        // Extract all text from all pages
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const textContent = await page.getTextContent();
          
          allText += pdfTextLines(textContent.items).join('\n') + '\n';
        }
        
        // Parse the extracted text
        const games = parsePdfScheduleText(allText);
        
        if (games.length === 0) {
          errors.push(file.name + ': no games could be extracted. Check the PDF format.');
          continue;
        }

        // Build CSV. The PDF's own sport isn't read, so the games belong to the team being imported; without one, and
        // for a missing H or A, the preview asks for it instead of guessing.
        const header = 'date,start_time,home_away,opponent,location,sport,notes,type';
        const csvRows = [header];
        
        games.forEach(game => {
          const row = [
            game.date || '',
            game.start_time || '',
            game.home_away || '',
            game.opponent || '',
            game.location || '',
            teamInfo?.sport || '',
            game.notes || '',
            game.type || ''
          ];
          csvRows.push(row.map(cell => escapeCsvCell(String(cell))).join(','));
        });

        const csvText = csvRows.join('\n');
        const cells = parseCsv(csvText);
        const [headerRow = [], ...dataRows] = cells;
        const header2 = headerRow.map(name => {
          const key = name.trim().toLowerCase();
          return importAliases[key] ?? importAliases[key.replace(/ /g, '_')] ?? key.replace(/ /g, '_');
        });
        
        if (dataRows.length === 0) {
          errors.push(file.name + ': PDF extracted no games.');
          continue;
        }
        
        if (rows.length + dataRows.length > 500) {
          return { rows: [], errors: [...errors, 'Import up to 500 games at a time across all selected files.'] };
        }
        
        rows.push(...dataRows.map((cells,index) => ({ ...check(cells,header2,seen,teamInfo), source: { file: file.name, row: index+2 } })));
      } catch (error) {
        // Check if it's a scanned PDF (image-based)
        const errorMsg = error.message || '';
        const isScannedPdf = errorMsg.includes('page is not structured') || errorMsg.includes('no text') || !allText || allText.trim().length === 0;
        
        if (isScannedPdf || (allText && allText.trim().split('\n').filter(l => l.trim()).length < 3)) {
          errors.push(file.name + ': This is a scanned PDF image. Please convert it to text with OCR (optical character recognition) or save it as a CSV instead.');
        } else {
          errors.push(file.name + ': PDF could not be read (' + error.message + '). Check the format and try again.');
        }
        continue;
      }
    } else if (!/\.csv$/i.test(file.name)) {
      errors.push(file.name + ': choose a CSV or PDF file.');
      continue;
    } else {
      // Handle CSV files
      let text;
      try { text = await file.text(); } catch { errors.push(file.name + ': could not be read. Choose it again.'); continue; }
      const allRows = parseCsv(text);
      const { index: headerIndex, header, missing } = findImportHeader(allRows);
      const dataRows = allRows.slice(headerIndex + 1);
      if (missing.length) { errors.push(file.name + ': missing columns: ' + missing.join(', ') + '. Start from the template.'); continue; }
      if (!dataRows.length) { errors.push(file.name + ': has a header row but no games.'); continue; }
      if (rows.length + dataRows.length > 500) return { rows: [], errors: [...errors, 'Import up to 500 games at a time across all selected files.'] };
      rows.push(...dataRows.map((cells,index) => ({ ...check(cells,header,seen,teamInfo), source: { file: file.name, row: headerIndex+index+2 } })));
    }
  }
  return { rows, errors };
}

// The same team at the same time: sport, boys/girls, level, date and start time. JV and Varsity (or Boys and Girls)
// often start together, so a different level or gender is a different game. A row whose file names no gender or level
// can't be told apart, so it counts as the same.
function sameImportSlot(a, b) {
  const word = value => String(value ?? '').trim().toLowerCase();
  const sport = game => word(sportParts(String(game.sport ?? '')).core);
  const either = name => !a[name] || !b[name] || word(a[name]) === word(b[name]);
  return a.game_date === b.game_date && (a.start_time ?? '').slice(0, 5) === (b.start_time ?? '').slice(0, 5) &&
    sport(a) === sport(b) && either('gender') && either('level');
}

function startStaffImport(client, { currentSchool, schools, opponents = () => [], existingGames, onImported, sendTransportationEmail,
  getSelectedTeam = () => null, post = async () => ({ ok: true, held: [], heldIds: new Set() }) }) {
  const fileInput = document.getElementById('import-file');
  const template = document.getElementById('import-template');
  const summary = document.getElementById('import-summary');
  const table = document.getElementById('import-preview');
  const saveBtn = document.getElementById('import-save');
  const clear = document.getElementById('import-clear');
  const errorList = document.getElementById('import-file-errors');
  const resultBox = document.getElementById('import-result');
  const resultTitle = document.getElementById('import-result-title');
  const resultList = document.getElementById('import-result-list');
  const resultPublic = document.getElementById('import-result-public');
  const resultDone = document.getElementById('import-result-done');
  let lastResult = null;
  let rows = [];
  let fileErrors = [], requestNumber = 0;
  let active = true;
  let confirming = false;
  let editingState = {};

  const onSchedule = game => existingGames().some(saved =>
    sameImportSlot({ ...saved.teams, game_date: saved.game_date, start_time: saved.start_time }, game));

  function check(cells, header, seen, teamInfo) {
    const raw = Object.fromEntries(importColumns.map(name => [name, (cells[header.indexOf(name)] ?? '').trim()]));
    const problems = [];
    const need = (name, label) => { if (!raw[name]) problems.push(label + ' is missing'); return raw[name]; };
    const school = currentSchool();
    const game = { school_id: school.slug, id: null, revision: null };

    game.game_date = need('date', 'Date') && importDate(raw.date);
    if (raw.date && !game.game_date) problems.push('Use a date like 2026-11-09 or 11/9/2026');
    const timeIsTbd = raw.start_time.toLowerCase() === 'tbd';
    game.start_time = timeIsTbd ? null : need('start_time', 'Start time') && importTime(raw.start_time);
    if (raw.start_time && !timeIsTbd && !game.start_time) problems.push('Use a time like 3:45 PM, 15:45 or TBD');
    game.sport = need('sport', 'Sport') && raw.sport.replace(/\s+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
    if (game.sport && game.sport.length > 60) problems.push('Sport is too long');
    const written = game.sport ? sportParts(game.sport) : { gender: null, level: null, core: '' };
    game.gender = teamInfo?.gender || written.gender;
    game.level = teamInfo?.level || written.level;
    game.season = teamInfo?.season || null;
    
    // If a team is selected, validate the CSV sport matches (with fuzzy matching)
    if (game.sport && teamInfo?.sport) {
      // Compare core sport names, without gender or level words.
      const sportToMatch = written.core;
      const teamSportCore = sportParts(teamInfo.sport).core;

      // Fuzzy match the core sport names
      const matched = matchSport(sportToMatch, null); // Don't use gender in matching, focus on core name
      if (matched && editDistanceSimilarity(matched, teamSportCore) < 0.75) {
        problems.push(`"${raw.sport}" does not match the team sport "${teamInfo.sport}".`);
      }
      game.sport = teamInfo.sport; // Always use the team's exact sport name
    } else if (game.sport && !teamInfo?.sport) {
      // If no team is selected, we need a valid sport to determine season
      const matched = matchSport(written.core, game.gender);
      if (matched) {
        game.sport = matched;
        game.season = seasonOf(game.sport, game.gender);
      } else {
        problems.push(`"${raw.sport}" is not a recognized sport. Use an official New Jersey high school sport.`);
        game.season = null;
      }
    }
    if (raw.home_away) {
      game.home_away = pickValue(raw.home_away, { Home: ['home', 'h', 'vs'], Away: ['away', 'a', 'at', '@'] });
      if (!game.home_away) problems.push('Home or away must be Home or Away');
    } else {
      problems.push('Home or away is missing');
      game.home_away = null;
    }
    const { name: opponent, title: eventTitle, scrimmage: markedScrimmage } = importedOpponentParts(need('opponent', 'Opponent'));
    const listed = opponent && opponents().find(item =>
      [item.name.toLowerCase(), item.slug].includes(opponent.toLowerCase()));
    const member = listed && schools().find(item =>
      item.slug === listed.slug && item.is_conference_member);
    if (listed?.slug === school.slug) problems.push('A school can’t play itself');
    game.opponent_school_id = member && member.slug !== school.slug ? member.slug : null;
    game.opponent_directory_slug = listed?.slug ?? null;
    game.opponent_name = member ? null : listed?.name ?? (opponent || null);
    if (game.opponent_name && game.opponent_name.length > 100) problems.push('Opponent is too long');
    game.location = need('location', 'Location');
    if (game.location && game.location.length > 160) problems.push('Location is too long');
    game.status = 'Scheduled';
    // Type (optional): Game or Scrimmage. Report exports say GAME, SCRIMMAGE, TOURNAMENT or Play Day; only a
    // scrimmage is marked, everything else is a regular game. "Scrimmage" in the opponent cell counts too.
    game.game_type = /scrimmage/i.test(raw.type ?? '') || markedScrimmage ? 'Scrimmage' : 'Game';
    // A title that only said "Scrimmage" is not kept as a game note.
    const note = /^\s*scrimmage\s*$/i.test(eventTitle ?? '') ? null : eventTitle;
    for (const [name, label] of [['bus_departure', 'Bus departure'], ['early_dismissal_time', 'Early dismissal'],
      ['return_time', 'Return time']]) {
      game[name] = raw[name] ? importTime(raw[name]) : null;
      if (raw[name] && !game[name]) problems.push(label + ' isn’t a time');
    }
    game.pickup_location = raw.pickup_location || null;
    game.transport_notes = raw.transport_notes || null;
    // An event title from the opponent cell ("Senior Night") becomes the game note when the file has none.
    game.notes = raw.notes || note || null;
    if ((game.notes ?? '').length > 1000 || (game.transport_notes ?? '').length > 1000) problems.push('Notes are too long');

    let state = problems.length ? 'problem' : 'ready';
    if (state === 'ready' && onSchedule(game)) {
      state = 'duplicate';
      problems.push('Already on the schedule');
    } else if (state === 'ready' && [...seen].some(earlier => sameImportSlot(earlier, game))) {
      state = 'duplicate';
      problems.push('Repeats an earlier row');
    }
    if (state === 'ready') seen.add(game);
    // Problems the table has no box for (an unknown sport, a bad bus time) stay on the row while the others are fixed.
    const fileProblems = problems.filter(text => /sport|^Bus departure|^Early dismissal|^Return time|^Notes/i.test(text));
    return { game, state, problems, raw, fileProblems };
  }

  // The same checks the game editor makes before saving: another game for the team that day, or another home game at
  // the venue within an hour. They look at the saved schedule and the file's other rows. Neither blocks a row.
  function warningsFor(row) {
    if (typeof findSameDayGames !== 'function' || typeof findVenueConflicts !== 'function') return [];
    const others = [...existingGames(), ...rows.filter(item => item !== row && item.state === 'ready')
      .map(item => ({ ...item.game, teams: item.game }))];
    const at = game => importClock(game.start_time) + (game.home_away === 'Home' ? ' vs. ' : ' at ') +
      (schools().find(item => item.slug === game.opponent_school_id)?.name || game.opponent_name || 'another school');
    const some = list => list.slice(0, 3).join('; ') + (list.length > 3 ? '; and ' + (list.length - 3) + ' more' : '');
    const sameTeam = findSameDayGames(others, row.game);
    const venue = findVenueConflicts(others, row.game).filter(game => !sameTeam.includes(game));
    return [sameTeam.length && 'This team already plays that day: ' + some(sameTeam.map(at)),
      venue.length && row.game.location + ' is booked within an hour: ' +
        some(venue.map(game => teamLabel(game.teams) + ', ' + at(game)))].filter(Boolean);
  }
  const importClock = time => {
    if (!time) return 'Time TBD';
    const [hour, minute] = String(time).split(':').map(Number);
    return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
  };

  let heldNote = '';

  const plural = (count, one, many) => count + ' ' + (count === 1 ? one : many);
  const teamLabel = game => [game.gender, game.level, game.sport].filter(Boolean).join(' ') || 'Team not set';

  // What the AD needs after saving: did it work, and can families see it?
  function importResult(saved, postFailed) {
    const count = state => rows.filter(row => row.state === state).length;
    const posted = count('imported'), held = count('held'), failed = count('failed');
    const skipped = count('duplicate'), unfixed = count('problem');
    const teams = new Map();
    for (const row of saved) {
      const entry = teams.get(teamLabel(row.game)) ?? { imported: 0, held: 0, failed: 0 };
      entry[row.state] = (entry[row.state] ?? 0) + 1;
      teams.set(teamLabel(row.game), entry);
    }
    const tone = !posted && !held ? 'error' : held || failed || unfixed || postFailed ? 'warning' : 'success';
    const title = tone === 'error' ? 'Nothing was saved. Check the rows marked Failed or Needs a fix and try again.'
      : [tone === 'success' && 'Import complete.',
        plural(posted + held, 'game was', 'games were') + ' saved' + (held ? '.' : ' and posted to the public schedule.'),
        held && plural(held, 'game is', 'games are') + ' not on the public schedule yet.',
        failed && plural(failed, 'game', 'games') + ' could not be saved.',
        unfixed && plural(unfixed, 'row still needs', 'rows still need') + ' a fix.',
      ].filter(Boolean).join(' ');
    const lines = [...teams].map(([label, entry]) => label + ': ' + [
      entry.imported && plural(entry.imported, 'game', 'games') + ' posted on the public calendar',
      entry.held && plural(entry.held, 'game', 'games') + ' saved, not public yet',
      entry.failed && plural(entry.failed, 'game', 'games') + ' could not be saved',
    ].filter(Boolean).join(' · '));
    if (held) lines.push(heldNote);
    if (skipped) lines.push(plural(skipped, 'row was', 'rows were') + ' skipped because ' + (skipped === 1 ? 'it was' : 'they were') + ' already on the schedule or repeated in the file.');
    if (unfixed) lines.push(plural(unfixed, 'row still needs', 'rows still need') + ' a fix and ' + (unfixed === 1 ? 'was' : 'were') + ' not saved. Fix ' + (unfixed === 1 ? 'it' : 'them') + ' below and save again.');
    const emailFailures = rows.filter(row => row.emailError).length;
    if (emailFailures) lines.push(plural(emailFailures, 'transportation email was', 'transportation emails were') + ' not sent. Fix the contact or email setup and save those games again.');
    return { tone, title, lines, posted };
  }

  function showResult() {
    resultBox.hidden = !lastResult;
    if (!lastResult) return;
    resultBox.className = 'import-result is-' + lastResult.tone;
    resultTitle.textContent = lastResult.title;
    resultList.replaceChildren(...lastResult.lines.map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
    resultPublic.hidden = !lastResult.posted;
    resultPublic.href = 'school.html?school=' + encodeURIComponent(currentSchool().slug);
  }
  function renderEditableRow(row, rowIndex) {
    const { game, raw, state } = row;
    const tr = document.createElement('tr');
    tr.className = 'is-' + state + (row.state === 'ready' && row.warnings.length ? ' has-warning' : '');

    // Status, with the file line underneath so the AD can find the row in their spreadsheet.
    const statusTd = document.createElement('td');
    const labels = { ready: 'Ready', problem: 'Needs a fix', duplicate: 'Skipped', imported: 'Posted',
      held: 'Saved, not posted', failed: 'Failed' };
    const statusLabel = document.createElement('span');
    statusLabel.textContent = labels[state];
    const line = document.createElement('small');
    line.textContent = 'Line ' + row.source.row;
    statusTd.append(statusLabel, line);
    tr.append(statusTd);

    // Date - editable
    const dateTd = document.createElement('td');
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.value = game.game_date || '';
    if (typeof dateInput.addEventListener === 'function') {
      dateInput.addEventListener('change', () => {
        game.game_date = dateInput.value || null;
        row.state = validateRow(row);
        show();
      });
    }
    dateTd.append(dateInput);
    tr.append(dateTd);

    // Time - editable
    const timeTd = document.createElement('td');
    const timeInput = document.createElement('input');
    timeInput.type = 'time';
    timeInput.value = game.start_time || '';
    if (typeof timeInput.addEventListener === 'function') {
      timeInput.addEventListener('change', () => {
        game.start_time = timeInput.value || null;
        row.state = validateRow(row);
        show();
      });
    }
    timeTd.append(timeInput);
    tr.append(timeTd);

    // Home/Away - editable
    const haTd = document.createElement('td');
    const haSelect = document.createElement('select');
    haSelect.className = 'import-home-away';
    // A file that left it out shows "Choose", so the row never looks like Home was already picked.
    const sides = ['Home', 'Away'].includes(game.home_away) ? ['Home', 'Away'] : ['', 'Home', 'Away'];
    haSelect.append(...sides.map(val => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = val || 'Choose';
      if ((sides[0] ? game.home_away : '') === val) opt.selected = true;
      return opt;
    }));
    if (typeof haSelect.addEventListener === 'function') {
      haSelect.addEventListener('change', () => {
        game.home_away = haSelect.value || null;
        row.state = validateRow(row);
        show();
      });
    }
    // Game or scrimmage, under Home/Away and editable the same way.
    const typeSelect = document.createElement('select');
    typeSelect.className = 'import-game-type';
    typeSelect.setAttribute?.('aria-label', 'Game or scrimmage');
    typeSelect.append(...['Game', 'Scrimmage'].map(val => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = val;
      if ((game.game_type ?? 'Game') === val) opt.selected = true;
      return opt;
    }));
    if (typeof typeSelect.addEventListener === 'function') {
      typeSelect.addEventListener('change', () => { game.game_type = typeSelect.value; });
    }
    haTd.append(haSelect, typeSelect);
    tr.append(haTd);

    // Opponent and location share one wide cell, stacked, so both names show in full.
    const gameTd = document.createElement('td');
    gameTd.className = 'import-game-cell';
    const oppInput = document.createElement('input');
    oppInput.type = 'text';
    oppInput.setAttribute?.('aria-label', 'Opponent');
    oppInput.value = game.opponent_name || game.opponent_directory_slug || '';
    oppInput.placeholder = 'Opponent';
    if (typeof oppInput.addEventListener === 'function') {
      oppInput.addEventListener('change', () => {
        const newValue = oppInput.value || null;
        game.opponent_name = newValue;
        // When opponent is manually edited, check if it matches a directory entry
        if (newValue) {
          const listed = opponents().find(item =>
            [item.name.toLowerCase(), item.slug].includes(newValue.toLowerCase()));
          const member = listed && schools().find(item =>
            item.slug === listed.slug && item.is_conference_member);
          game.opponent_school_id = member && member.slug !== game.school_id ? member.slug : null;
          game.opponent_directory_slug = listed?.slug ?? null;
        } else {
          game.opponent_school_id = null;
          game.opponent_directory_slug = null;
        }
        row.state = validateRow(row);
        show();
      });
    }
    oppInput.title = oppInput.value;

    const locInput = document.createElement('input');
    locInput.type = 'text';
    locInput.setAttribute?.('aria-label', 'Location');
    locInput.value = game.location || '';
    locInput.placeholder = 'Location';
    if (typeof locInput.addEventListener === 'function') {
      locInput.addEventListener('change', () => {
        game.location = locInput.value || null;
        row.state = validateRow(row);
        show();
      });
    }
    locInput.title = locInput.value;
    gameTd.append(oppInput, locInput);
    // Notes read from the file (like "Senior Night") appear on the public calendar, so show them here too.
    if (game.notes) {
      const note = document.createElement('small');
      note.className = 'import-note';
      note.textContent = 'Note: ' + game.notes;
      gameTd.append(note);
    }
    tr.append(gameTd);

    // Problems get their own full-width line under the game, so they never squeeze the fields.
    const problemsText = [...row.problems];
    if (row.emailError) {
      problemsText.push('Transportation email not sent: ' + row.emailError);
    }
    if (row.state === 'ready') problemsText.push(...row.warnings.map(text => 'Double-check: ' + text));
    if (!problemsText.length) return [tr];
    const noteRow = document.createElement('tr');
    noteRow.className = 'import-problem-row is-' + state + (row.state === 'ready' ? ' has-warning' : '');
    const noteTd = document.createElement('td');
    noteTd.colSpan = 5;
    noteTd.textContent = problemsText.join('; ');
    noteRow.append(noteTd);
    return [tr, noteRow];
  }

  function validateRow(row) {
    const { game } = row;
    row.problems = [...(row.fileProblems ?? [])];

    if (!game.game_date) row.problems.push('Date is missing');
    if (!game.start_time && game.start_time !== null) row.problems.push('Start time must be set');
    if (!game.sport) row.problems.push('Sport is missing');
    if (!game.home_away) row.problems.push('Home or away is missing');
    if (!game.opponent_name && !game.opponent_school_id) row.problems.push('Opponent is missing');
    if (!game.location) row.problems.push('Location is missing');
    if ((game.opponent_name ?? '').length > 100) row.problems.push('Opponent is too long');
    if ((game.location ?? '').length > 160) row.problems.push('Location is too long');
    if (game.opponent_directory_slug && game.opponent_directory_slug === game.school_id) row.problems.push('A school can’t play itself');
    row.problems = [...new Set(row.problems)];
    
    if (row.problems.length) return 'problem';
    if (onSchedule(game)) {
      row.problems.push('Already on the schedule');
      return 'duplicate';
    }
    if (rows.some(other => other !== row && ['ready', 'imported', 'held'].includes(other.state) && sameImportSlot(other.game, game))) {
      row.problems.push('Repeats another row');
      return 'duplicate';
    }
    return 'ready';
  }

  function show() {
    errorList.hidden = !fileErrors.length;
    errorList.replaceChildren(...fileErrors.map(text => { const item=document.createElement('li'); item.textContent=text; return item; }));
    const counts = { ready: 0, problem: 0, duplicate: 0, imported: 0, held: 0, failed: 0 };
    rows.forEach(row => {
      counts[row.state]++;
      row.warnings = row.state === 'ready' ? warningsFor(row) : [];
    });
    const toCheck = rows.filter(row => row.warnings.length).length;
    // Any change to the table means the AD looks again before posting past a warning.
    confirming = false;
    table.hidden = !rows.length;
    clear.hidden = !rows.length && !fileErrors.length;
    // Once everything ready is saved, the button goes away; the result box says what happened.
    saveBtn.hidden = !counts.ready;
    saveBtn.textContent = 'Post ' + plural(counts.ready, 'game', 'games');
    showResult();
    
    table.tBodies[0].replaceChildren(...rows.flatMap((row, index) => renderEditableRow(row, index)));
    
    const emailFailures = rows.filter(row => row.emailError);
    if (rows.length) {
      summary.textContent = [
        counts.ready && counts.ready + ' ready', counts.problem && counts.problem + (counts.problem === 1 ? ' needs a fix' : ' need a fix'),
        counts.duplicate && counts.duplicate + ' skipped', counts.imported && counts.imported + ' posted', counts.held && counts.held + ' saved but not posted',
        counts.failed && counts.failed + ' failed',
      ].filter(Boolean).join(' · ') + '.' +
        (counts.problem ? (counts.problem === 1 ? ' That row won’t be posted until you fix it.' : ' Those rows won’t be posted until you fix them.') : '') +
        (toCheck ? ' ' + (toCheck === 1 ? '1 ready game may be' : toCheck + ' ready games may be') + ' double-booked. Check the notes in yellow.' : '') +
        (counts.held ? ' ' + heldNote : '') +
        (emailFailures.length ? ' ' + emailFailures.length +
          (emailFailures.length === 1 ? ' transportation email was' : ' transportation emails were') +
          ' not sent. Fix the contact or email setup and save those games again.' : '');
    }
  }

  function reset() {
    requestNumber++;
    lastResult = null;
    rows = [];
    fileErrors = [];
    editingState = {};
    fileInput.value = '';
    fileInput.disabled = clear.disabled = false;
    summary.textContent = '';
    saveBtn.disabled = false;
    show();
  }

  template.onclick = () => {
    const lines = [importColumns.join(','),
      '2026-11-09,3:45 PM,Soccer,Home,Colts Neck,Marlboro Turf Field,,,,,,,Game',
      '2026-11-12,4:00 PM,Field Hockey,Away,Shore Regional,Shore Regional Turf Field,3:00 PM,Front loop,1:30 PM,6:30 PM,,,Scrimmage'];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv' }));
    link.download = 'game-import-template.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  fileInput.onchange = async () => {
    const request = ++requestNumber;
    const files = Array.from(fileInput.files);
    rows = [];
    fileErrors = [];
    editingState = {};
    lastResult = null;
    summary.textContent = files.length ? 'Reading files…' : '';
    if (!files.length) return show();
    const selectedTeam = getSelectedTeam();
    const teamInfo = selectedTeam ? { 
      gender: selectedTeam.gender, 
      level: selectedTeam.level,
      sport: selectedTeam.sport,
      season: selectedTeam.season
    } : null;
    const preview = await previewScheduleFiles(files, check, teamInfo);
    if (!active || request !== requestNumber) return;
    rows = preview.rows.sort((a,b) => [a.game.sport,a.game.gender,a.game.level,a.game.season].join('|')
      .localeCompare([b.game.sport,b.game.gender,b.game.level,b.game.season].join('|')));
    fileErrors = preview.errors;
    summary.textContent = '';
    show();
  };

  function sanitizeGameForSave(game) {
    // Create a copy to avoid mutating the original
    const sanitized = { ...game };
    // Ensure all fields that the backend expects are present, using null for missing values
    // The backend will handle null values appropriately
    sanitized.id = sanitized.id || null;
    sanitized.revision = sanitized.revision || null;
    // Ensure required string fields are not undefined
    if (sanitized.school_id === undefined) sanitized.school_id = null;
    if (sanitized.sport === undefined) sanitized.sport = null;
    if (sanitized.gender === undefined) sanitized.gender = null;
    if (sanitized.level === undefined) sanitized.level = null;
    if (sanitized.season === undefined) sanitized.season = null;
    if (sanitized.home_away === undefined) sanitized.home_away = null;
    if (sanitized.location === undefined) sanitized.location = null;
    if (sanitized.status === undefined) sanitized.status = null;
    // Optional fields
    if (sanitized.opponent_name === undefined) sanitized.opponent_name = null;
    if (sanitized.opponent_school_id === undefined) sanitized.opponent_school_id = null;
    if (sanitized.opponent_directory_slug === undefined) sanitized.opponent_directory_slug = null;
    if (sanitized.notes === undefined) sanitized.notes = null;
    if (sanitized.pickup_location === undefined) sanitized.pickup_location = null;
    if (sanitized.transport_notes === undefined) sanitized.transport_notes = null;
    if (sanitized.import_batch === undefined) sanitized.import_batch = null;
    return sanitized;
  }

  saveBtn.onclick = async () => {
    const request = requestNumber;
    const ready = rows.filter(row => row.state === 'ready');
    // Double bookings can be right (a doubleheader), so the first click asks and the second posts.
    if (!confirming && ready.some(row => row.warnings.length)) {
      const count = ready.filter(row => row.warnings.length).length;
      confirming = true;
      summary.textContent = (count === 1 ? '1 game may be' : count + ' games may be') +
        ' double-booked. Check the notes in yellow, then choose Post anyway.';
      saveBtn.textContent = 'Post ' + plural(ready.length, 'game', 'games') + ' anyway';
      table.querySelector?.('.has-warning')?.scrollIntoView?.({ block: 'center' });
      return;
    }
    // One batch across all files. The saved games are posted together once every row has been tried.
    const batch = crypto.randomUUID();
    ready.forEach(row => { row.game.import_batch = batch; });
    saveBtn.disabled = true;
    fileInput.disabled = true;
    clear.disabled = true;
    for (const [index, row] of ready.entries()) {
      if (!active || request !== requestNumber) return;
      summary.textContent = 'Importing ' + (index + 1) + ' of ' + ready.length + '…';
      const sanitized = sanitizeGameForSave(row.game);
      const { data, error } = await client.rpc('save_staff_game', { input: sanitized });
      if (!active || request !== requestNumber) return;
      row.state = error ? 'failed' : 'held';
      row.id = data;
      if (error) {
        const errorMsg = error.message || (typeof error === 'string' ? error : 'Could not be saved. Check this row and try again.');
        row.problems.push(errorMsg);
      } else if (row.game.status === 'Scheduled' && row.game.bus_departure && sendTransportationEmail) {
        const result = await sendTransportationEmail(data);
        if (!active || request !== requestNumber) return;
        if (!result.ok) row.emailError = result.message;
      }
    }
    // Rows stay "Saved, not posted" until the server confirms they are public.
    const saved = ready.filter(row => row.state === 'held');
    let postFailed = false;
    if (saved.length) {
      summary.textContent = 'Posting ' + saved.length + (saved.length === 1 ? ' game…' : ' games…');
      const result = await post(saved.map(row => row.id));
      if (!active || request !== requestNumber) return;
      postFailed = !result.ok;
      if (result.ok) saved.forEach(row => { if (!result.heldIds.has(row.id)) row.state = 'imported'; });
      heldNote = !result.ok ? 'Posting didn’t go through. The games are saved. Open My Teams and choose Post schedule for each team.'
        : 'Open My Teams and choose Post schedule for ' + result.held.join(', ') + '. Those teams have other games that aren’t public, so nothing was posted for them.';
    }
    fileInput.disabled = false;
    clear.disabled = false;
    saveBtn.disabled = false;
    lastResult = importResult(ready, postFailed);
    show();
    resultBox.scrollIntoView?.({ block: 'nearest' });
    resultBox.focus?.();
    const imported = ready.filter(row => row.state === 'imported' || row.state === 'held');
    if (imported.length) onImported(imported[0].game.game_date);
  };

  clear.onclick = reset;
  resultDone.onclick = () => { reset(); fileInput.focus?.(); };

  return {
    reset,
    stop() {
      active = false;
      requestNumber++;
      fileInput.onchange = template.onclick = saveBtn.onclick = clear.onclick = resultDone.onclick = null;
    },
  };
}
