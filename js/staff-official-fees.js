// AD Resources → Official Fees (staff only, behind the AD sign-in). Shows the Officials Committee fee
// recommendations PDF (Alexa, December 23, 2026): the file itself on wide screens, with buttons that open it in a
// new tab or download it. Phones get the buttons, because a phone shows only the first page of a PDF placed inside
// a page. A new year's recommendations replace officialFeesFile below.
const officialFeesFile = {
  title: 'Officials Committee Fee Recommendations',
  years: '2025–26 and 2026–27',
  url: 'assets/documents/Officials_Committee_Fee_Recommendations_2025-2027.pdf',
};

function startOfficialFees(section, file = officialFeesFile) {
  if (!section) return;
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const head = node('div', '', 'official-fees-head');
  head.append(node('h4', file.title), node('p', file.years + ' · PDF', 'staff-hint'));
  const open = node('a', 'Open PDF', 'button primary');
  open.href = file.url;
  open.target = '_blank';
  open.rel = 'noopener';
  open.append(node('span', ' (opens in a new tab)', 'visually-hidden'));
  const download = node('a', 'Download', 'button secondary');
  download.href = file.url;
  download.download = file.url.split('/').pop();
  const actions = node('div', '', 'actions official-fees-actions');
  actions.append(open, download);
  const parts = [head, actions];
  if (typeof matchMedia === 'function' && matchMedia('(min-width: 700px) and (pointer: fine)').matches) {
    const frame = node('iframe', '', 'doc-frame');
    frame.src = file.url;
    frame.title = file.title + ', ' + file.years;
    parts.push(frame);
  } else {
    parts.push(node('p', 'Use Open PDF to read the fees on your phone.', 'staff-hint'));
  }
  section.replaceChildren(...parts);
}

if (typeof document !== 'undefined') startOfficialFees(document.getElementById('official-fees'));
