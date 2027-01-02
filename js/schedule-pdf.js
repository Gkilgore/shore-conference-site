// Builds the one-time PDF copy of a calendar on the Subscribe page, from the schedule the page already loaded.
// The PDF library loads only when someone asks for a copy. schedulePdfTable has no page access, so tests can run it.

// Home or Away for one game, from the chosen school's side. A school calendar says it on each game; on the
// conference calendar the home school is listed first, as the conference calendar page reads it.
function schedulePdfHomeAway(event, schedule, school) {
  if (schedule?.scope === 'school') return ['Home', 'Away'].includes(event.home_away) ? event.home_away : '';
  if (!school || !Array.isArray(event.schools)) return '';
  return event.schools[0] === school ? 'Home' : event.schools.includes(school) ? 'Away' : '';
}

// The table the PDF prints. Game times are Eastern with no zone attached ("2026-12-01T16:00:00", or a bare date when
// the time is not set), so the date and time are read straight from the text. Home/Away shows whenever the calendar is
// one school's (a school calendar, or the conference calendar narrowed to a school).
// The games that match what the visitor chose (sport, team, level, season, search, and a school on the conference
// calendar), checked here as the calendar pages check them. The PDF then always matches the choices on screen, even if
// the calendar service sent more games than were asked for.
function schedulePdfMatches(event, filters = {}) {
  // A sport matches however the school typed it ("Boys Basketball" is Basketball), as js/public-calendar.js sportKey.
  const sport = name => String(name ?? '').toLowerCase().replace(/[\u2019']/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(boys|girls|coed|mens|womens) /, '');
  return (!filters.sport || sport(event.sport) === sport(filters.sport)) &&
    (!filters.gender || event.gender === filters.gender || event.genders?.includes(filters.gender)) &&
    (!filters.level || filters.level === 'All' || event.level === filters.level) &&
    (!filters.season || event.season === filters.season) &&
    (!filters.school || !Array.isArray(event.schools) || event.schools.includes(filters.school)) &&
    (!filters.search || (String(event.title ?? '') + ' ' + String(event.location ?? '')).toLowerCase()
      .includes(String(filters.search).trim().toLowerCase()));
}

// The PDF's heading: the school (or the conference) and the chosen team, as "Shore Regional · Girls · Varsity ·
// Basketball", built from the choices themselves.
function schedulePdfHeading(schedule, filters = {}, schoolName = '') {
  const base = schoolName || (schedule?.scope === 'conference' ? 'Shore Conference' : String(schedule?.name ?? '').split(' \u00b7 ')[0]);
  const parts = [base || 'Shore Conference', filters.gender, filters.level, filters.sport, filters.season].filter(Boolean);
  if (filters.search) parts.push('“' + String(filters.search).trim() + '”');
  return parts.join(' \u00b7 ');
}

function schedulePdfTable(schedule, school = '', filters = {}) {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const time = text => {
    const [hour, minute] = text.split(':').map(Number);
    return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
  };
  const homeAway = schedule?.scope === 'school' || Boolean(school);
  // A moved game's old slot is only a pointer to the new one, which is listed in its own place.
  const body = (schedule?.events ?? []).filter(event => !event.moved_to && /^\d{4}-\d{2}-\d{2}/.test(event.start ?? '') &&
    schedulePdfMatches(event, filters))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)))
    .map(event => {
      const [year, month, day] = event.start.slice(0, 10).split('-').map(Number);
      const weekday = days[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
      const clock = event.start.slice(11, 16);
      const row = [weekday + ', ' + months[month - 1] + ' ' + day + ', ' + year, /^\d{2}:\d{2}$/.test(clock) ? time(clock) : 'TBA'];
      if (homeAway) row.push(schedulePdfHomeAway(event, schedule, school));
      // A sport stored with its team in the name reads "Boys Varsity Boys Basketball"; the repeat is dropped.
      const title = String(event.title ?? '').replace(/\b(Boys|Girls|Coed) (Varsity|JV|Freshman) \1 /, '$1 $2 ');
      return [...row, title, String(event.location ?? '')];
    });
  return { head: ['Date', 'Time', ...(homeAway ? ['Home/Away'] : []), 'Game', 'Location'], body };
}

// A file name from the calendar's name: "Shore Regional Girls Basketball" → shore-regional-girls-basketball-schedule.pdf.
function schedulePdfFileName(schedule) {
  const name = String(schedule?.name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  return (name || 'shore-conference') + '-schedule.pdf';
}

// The PDF library, from the same CDN as the site's other libraries, checked against its published hash.
const schedulePdfScripts = [
  ['https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js', 'sha384-en/ztfPSRkGfME4KIm05joYXynqzUgbsG5nMrj/xEFAHXkeZfO3yMK8QQ+mP7p1/'],
  ['https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js', 'sha384-Xl/CUCfJbzsngMp0CFxkmF0VW/8C160IsGujqeQlIhaGxKz2+JsIGORFqtCPeldF'],
];
let schedulePdfLibrary;
function loadSchedulePdfLibrary() {
  schedulePdfLibrary ??= schedulePdfScripts.reduce((ready, [src, integrity]) => ready.then(() => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.integrity = integrity;
    script.crossOrigin = 'anonymous';
    script.onload = resolve;
    script.onerror = () => reject(new Error('The PDF tool did not load.'));
    document.head.append(script);
  })), Promise.resolve()).catch(error => { schedulePdfLibrary = null; throw error; });
  return schedulePdfLibrary;
}

// A logo as a PNG the PDF can hold (PNG, JPEG, WebP or SVG in, drawn on a canvas), at most 240 pixels on its long
// side, with its shape kept. Resolves null when it can't load, and the PDF is made without it.
function schedulePdfLogo(src) {
  if (!src) return Promise.resolve(null);
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      const natural = [image.naturalWidth || 240, image.naturalHeight || 240];
      const scale = 240 / Math.max(...natural);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(natural[0] * scale);
      canvas.height = Math.round(natural[1] * scale);
      try {
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve({ data: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height });
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

// Draws the PDF (the logo and calendar name, when it was made, and every game in date order) and opens it in the
// tab passed in, so the visitor keeps the site open in theirs. The tab must be opened during the click, before any
// waiting, or browsers block it; with no tab (blocked or closed) the PDF downloads instead. Returns 'opened' or
// 'downloaded'.
async function downloadSchedulePdf(schedule, { color = '#00263e', ink = '#ffffff', logo = '', school = '', tab = null,
  filters = {}, schoolName = '', title = '' } = {}) {
  const [picture] = await Promise.all([schedulePdfLogo(logo), loadSchedulePdfLibrary()]);
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'letter' });
  const margin = 40;
  const width = doc.internal.pageSize.getWidth();
  const table = schedulePdfTable(schedule, school, filters);
  // The page's own name for the calendar when it gives one ("Shore Regional · Boys Varsity Basketball").
  const heading = title || schedulePdfHeading(schedule, filters, schoolName);
  const made = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());
  // The logo sits at the top left, up to 56 points square; the title and note sit beside it.
  let left = margin;
  let headerBottom = margin + 34;
  if (picture) {
    const size = 56 / Math.max(picture.width, picture.height);
    doc.addImage(picture.data, 'PNG', margin, margin - 6, picture.width * size, picture.height * size);
    left = margin + picture.width * size + 14;
    headerBottom = Math.max(headerBottom, margin - 6 + picture.height * size);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(0, 38, 62);
  const headingLines = doc.splitTextToSize(heading, width - margin - left);
  doc.text(headingLines, left, margin + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(70, 80, 90);
  const noteTop = margin + 12 + headingLines.length * 20;
  const note = doc.splitTextToSize('Copy made ' + made + '. It will not show later changes; subscribe on the Shore Conference site for updates.',
    width - margin - left);
  doc.text(note, left, noteTop);
  headerBottom = Math.max(headerBottom, noteTop + (note.length - 1) * 12);
  const homeAway = table.head.includes('Home/Away');
  doc.autoTable({
    startY: headerBottom + 16,
    margin: { left: margin, right: margin, bottom: margin + 10 },
    head: [table.head],
    body: table.body.length ? table.body : [table.head.map((name, index) => name === 'Game' ? 'No games posted yet.' : '')],
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 5, textColor: [20, 30, 40], lineColor: [205, 212, 220], lineWidth: 0.5,
      overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: color, textColor: ink, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 246, 248] },
    columnStyles: homeAway
      ? { 0: { cellWidth: 92 }, 1: { cellWidth: 52 }, 2: { cellWidth: 62, fontStyle: 'bold' }, 4: { cellWidth: 132 } }
      : { 0: { cellWidth: 96 }, 1: { cellWidth: 56 }, 3: { cellWidth: 150 } },
    didDrawPage: () => {
      const page = doc.internal.getNumberOfPages();
      doc.setFontSize(8.5);
      doc.setTextColor(110, 118, 126);
      doc.text('The Shore Conference · Page ' + page, margin, doc.internal.pageSize.getHeight() - margin / 2 - 4);
    },
  });
  doc.setProperties({ title: heading + ' schedule' });
  if (tab && !tab.closed) {
    tab.location.href = URL.createObjectURL(doc.output('blob'));
    return 'opened';
  }
  doc.save(schedulePdfFileName({ name: heading }));
  return 'downloaded';
}

// A new tab opened straight from the click, showing a short note until the PDF replaces it. Null when the browser
// blocks it.
function openSchedulePdfTab() {
  const tab = window.open('', '_blank');
  if (!tab) return null;
  try {
    tab.document.title = 'Making the PDF…';
    tab.document.body.style.font = '16px system-ui, sans-serif';
    tab.document.body.style.margin = '2rem';
    tab.document.body.textContent = 'Making the PDF…';
  } catch {
    // The note is only a courtesy; the PDF still opens.
  }
  return tab;
}
