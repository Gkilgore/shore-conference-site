// Builds the one-time PDF copy of a calendar on the Subscribe page, from the schedule the page already loaded.
// The PDF library loads only when someone asks for a copy. schedulePdfRows has no page access, so tests can run it.

// Game times are Eastern with no zone attached ("2026-12-01T16:00:00", or a bare date when the time is not set),
// so the date and time are read straight from the text.
function schedulePdfRows(schedule) {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const time = text => {
    const [hour, minute] = text.split(':').map(Number);
    return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
  };
  // A moved game's old slot is only a pointer to the new one, which is listed in its own place.
  return (schedule?.events ?? []).filter(event => !event.moved_to && /^\d{4}-\d{2}-\d{2}/.test(event.start ?? ''))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)))
    .map(event => {
      const [year, month, day] = event.start.slice(0, 10).split('-').map(Number);
      const weekday = days[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
      const clock = event.start.slice(11, 16);
      return [weekday + ', ' + months[month - 1] + ' ' + day + ', ' + year, /^\d{2}:\d{2}$/.test(clock) ? time(clock) : 'TBA',
        String(event.title ?? ''), String(event.location ?? '')];
    });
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

// Draws and downloads the PDF: the calendar's name, when it was made, and every game in date order.
async function downloadSchedulePdf(schedule, { color = '#00263e', ink = '#ffffff' } = {}) {
  await loadSchedulePdfLibrary();
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'letter' });
  const margin = 40;
  const width = doc.internal.pageSize.getWidth();
  const rows = schedulePdfRows(schedule);
  const made = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(0, 38, 62);
  doc.text(doc.splitTextToSize(String(schedule?.name || 'Shore Conference schedule'), width - margin * 2), margin, margin + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(70, 80, 90);
  doc.text('Copy made ' + made + '. It will not show later changes; subscribe on the Shore Conference site for updates.', margin, margin + 30);
  doc.autoTable({
    startY: margin + 44,
    margin: { left: margin, right: margin, bottom: margin + 10 },
    head: [['Date', 'Time', 'Game', 'Location']],
    body: rows.length ? rows : [['', '', 'No games posted yet.', '']],
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 5, textColor: [20, 30, 40], lineColor: [205, 212, 220], lineWidth: 0.5,
      overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: color, textColor: ink, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 246, 248] },
    columnStyles: { 0: { cellWidth: 96 }, 1: { cellWidth: 56 }, 3: { cellWidth: 150 } },
    didDrawPage: () => {
      const page = doc.internal.getNumberOfPages();
      doc.setFontSize(8.5);
      doc.setTextColor(110, 118, 126);
      doc.text('The Shore Conference · Page ' + page, margin, doc.internal.pageSize.getHeight() - margin / 2 - 4);
    },
  });
  doc.save(schedulePdfFileName(schedule));
}
