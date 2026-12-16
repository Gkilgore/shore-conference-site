// Information page sections that conference admins edit from Website Updates (About first).
// A page is a list of blocks; renderSitePage draws them with the same markup and styles as the built-in page,
// so the public page, the staff preview and the editor all look alike. Text is always set as text, never HTML.

// Today's About text as blocks: what the page shows until a version is published, and where editing starts.
const aboutDefaultBlocks = [
  { type: 'intro', standfirst: 'Founded in February 1936, the Shore Conference organizes high school athletics across Monmouth and Ocean counties.',
    paragraphs: ['Member schools compete in league games and conference tournaments. This site helps families, students, coaches and athletic directors find school schedules and events.',
      'The conference operates under its constitution and rules, alongside applicable NJSIAA requirements.'] },
  { type: 'facts', items: [
    { title: 'Founded in 1936', linkText: 'Read the history', href: '#history' },
    { title: '48 schools in this scheduling directory', linkText: 'See the schools', href: 'schools.html' },
    { title: 'Monmouth and Ocean counties', text: 'New Jersey' }] },
  { type: 'heading', text: 'Our mission' },
  { type: 'paragraph', text: 'The conference treats athletics as part of education. It organizes fair competition and supports academic achievement, student well-being, leadership, teamwork and recognition of athletes and the people who guide them.' },
  { type: 'heading', text: 'Guiding principles' },
  { type: 'list', items: [
    { title: 'Education and development', text: 'Athletics should help students grow in the classroom and beyond it.' },
    { title: 'Sportsmanship and fair competition', text: 'Schools share standards for contests, eligibility and respectful conduct.' },
    { title: 'Leadership and teamwork', text: 'Teams, coaches and administrators help students learn to lead and work together.' },
    { title: 'Opportunity and inclusion', text: 'The conference calls for equal athletic opportunities and participation across its member schools.' }] },
  { type: 'heading', text: 'Member schools' },
  { type: 'paragraph', parts: [
    { text: 'The constitution distinguishes full and affiliate members. Full membership is for qualifying schools in Monmouth or Ocean County that compete across conference sports; affiliate schools may be admitted for up to two sports. Both must meet the conference’s membership requirements. The' },
    { text: 'school directory', href: 'schools.html' },
    { text: 'is a scheduling guide, not a formal membership roll.' }] },
  { type: 'heading', text: 'How the conference works' },
  { type: 'paragraph', parts: [
    { text: 'Schools compete with one another in divisions and tournaments. The Executive Committee may set a base alignment, then make sport-specific division changes. Enrollment, geography and competitive balance are among the factors it may consider. That is why a school’s division can differ by sport or season.' },
    { text: 'See the saved division lists.', href: 'divisions.html' }] },
  { type: 'paragraph', text: 'Conference leaders and school representatives oversee the organization. Eligibility follows NJSIAA rules; the constitution and conference rules govern conference operations.' },
  { type: 'heading', text: 'Official documents' },
  { type: 'link', text: 'Shore Conference Constitution', href: 'assets/documents/SC_Constitution_2024_.pdf', note: 'Revised June 2024 · latest revision verified in the saved conference records' },
  { type: 'cards', items: [
    { title: 'Schools', text: 'Games, venues and bus times for each school.', href: 'schools.html' },
    { title: 'Calendar', text: 'Games between member schools.', href: 'calendar.html' },
    { title: 'Subscribe', text: 'Put a team’s schedule on your phone.', href: 'subscribe.html' },
    { title: 'Tournaments', text: 'Brackets, results and past champions.', href: 'tournaments.html' }] },
];

// What each block is called in the editor, and a blank one to add.
const sitePageBlockTypes = {
  heading: { label: 'Heading', blank: () => ({ type: 'heading', text: 'New heading' }) },
  paragraph: { label: 'Paragraph', blank: () => ({ type: 'paragraph', parts: [{ text: 'New paragraph.' }] }) },
  link: { label: 'Link or document', blank: () => ({ type: 'link', text: 'Link text', href: '', note: '' }) },
  list: { label: 'Titled list', blank: () => ({ type: 'list', items: [{ title: 'Title', text: 'Description.' }] }) },
  facts: { label: 'Fact boxes', blank: () => ({ type: 'facts', items: [{ title: 'A fact', text: '' }] }) },
  cards: { label: 'Link cards', blank: () => ({ type: 'cards', items: [{ title: 'Title', text: 'Description.', href: '' }] }) },
  intro: { label: 'Introduction with logo', blank: () => ({ type: 'intro', standfirst: 'Lead sentence.', paragraphs: [] }) },
  callout: { label: 'Big text', blank: () => ({ type: 'callout', text: 'Big text' }) },
};

// Information → Shore Conference Athletic Hall of Fame, as built into resources.html, for the editor to start from.
const hallOfFameDefaultBlocks = [{ type: 'callout', text: 'Coming soon!' }];

// A paragraph is pieces of plain words and linked words. An older paragraph saved as one text is one piece.
function paragraphParts(block) {
  const parts = Array.isArray(block.parts) ? block.parts : [{ text: block.text ?? '' }];
  return parts.map(part => ({ text: String(part.text ?? '').trim(), href: part.href ? String(part.href).trim() : '' }))
    .filter(part => part.text);
}

// A fact box shows its number big: "Founded in 1936" is 1936 over "Founded", "48 schools in this directory" is 48
// over "schools in this directory". A fact with no number shows as it is written.
function aboutFactFigure(title) {
  const match = /^(.*?)(\d[\d,]*\+?)(.*)$/.exec(String(title ?? '').trim());
  if (!match) return { figure: '', label: String(title ?? '').trim() };
  const label = (match[1] + ' ' + match[3]).replace(/\s+/g, ' ').trim().replace(/\s+(in|since|of)$/i, '');
  return { figure: match[2], label };
}

// Only web, email and on-site addresses become links; anything else shows as plain text.
function safeSiteHref(href) {
  const value = String(href ?? '').trim();
  if (!value) return null;
  if (/^(https?:\/\/|mailto:)/i.test(value)) return value;
  if (/^[#a-z0-9_./?=&%-]+$/i.test(value) && !value.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  return null;
}

// Draws blocks into container. Headings start a section, as on the built-in page; the blocks after a heading
// sit inside it. options.wrap(node, index) lets the editor frame each block; options.staffLinks opens links
// in a new tab and points page anchors at the public page, so previewing never leaves the staff view.
function renderSitePage(container, blocks, options = {}) {
  const wrap = options.wrap ?? (node => node);
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const anchor = (text, href, className) => {
    const safe = safeSiteHref(href);
    if (!safe) return node('span', text, className);
    const element = node('a', text, className);
    element.href = options.staffLinks && safe.startsWith('#') ? 'resources.html' + safe : safe;
    if (options.staffLinks) { element.target = '_blank'; element.rel = 'noopener'; }
    return element;
  };
  const parts = [];
  let section = null;
  blocks.forEach((block, index) => {
    let built;
    if (block.type === 'intro') {
      built = node('div', '', 'about-story');
      const logo = node('img', '', 'about-logo');
      logo.src = 'assets/logos/shore-conference.svg';
      logo.alt = 'Shore Conference logo';
      logo.width = 380;
      logo.height = 224;
      const text = node('div', '', 'about-text');
      if (block.standfirst) text.append(node('p', block.standfirst, 'standfirst'));
      for (const paragraph of block.paragraphs ?? []) if (paragraph) text.append(node('p', paragraph));
      built.append(logo, text);
    } else if (block.type === 'facts') {
      built = node('ul', '', 'about-facts');
      for (const item of block.items ?? []) {
        const li = node('li');
        const { figure, label } = aboutFactFigure(item.title);
        if (figure) li.append(node('span', figure, 'about-fact-figure'));
        li.append(node('strong', label));
        if (item.linkText) li.append(anchor(item.linkText, item.href));
        else if (item.text) li.append(node('span', item.text));
        built.append(li);
      }
    } else if (block.type === 'cards') {
      built = node('ul', '', 'about-next');
      for (const item of block.items ?? []) {
        const li = node('li');
        const card = anchor('', item.href);
        card.append(node('strong', item.title), node('span', item.text));
        li.append(card);
        built.append(li);
      }
    } else if (block.type === 'heading') {
      built = node('h3', block.text);
    } else if (block.type === 'paragraph') {
      built = node('p');
      // Words and links in order, a space between pieces unless the next starts with punctuation.
      paragraphParts(block).forEach((part, partIndex) => {
        if (partIndex && !/^[.,;:!?)]/.test(part.text)) built.append(' ');
        built.append(part.href ? anchor(part.text, part.href) : part.text);
      });
    } else if (block.type === 'link') {
      built = node('p');
      built.append(anchor(block.text, block.href));
      if (block.note) built.append(' ', node('span', block.note, 'doc-meta'));
    } else if (block.type === 'callout') {
      // One short line in large type, like the Hall of Fame's "Coming soon!".
      built = node('p', block.text, 'coming-soon site-callout');
    } else if (block.type === 'list') {
      built = node('ul', '', 'about-principles');
      for (const item of block.items ?? []) {
        const li = node('li');
        li.append(node('strong', item.title), node('span', item.text));
        built.append(li);
      }
    } else return;
    const framed = wrap(built, index);
    const sectionBlock = ['heading', 'paragraph', 'link', 'list'].includes(block.type);
    if (block.type === 'heading') {
      section = node('section', '', 'about-section');
      parts.push(section);
      section.append(framed);
    } else if (sectionBlock && section) section.append(framed);
    else {
      section = null;
      parts.push(framed);
    }
  });
  container.replaceChildren(...parts);
}

// The published version of a page for visitors, or null to keep the built-in text.
async function loadPublishedSitePage(slug) {
  if (typeof shoreSupabase === 'undefined') return null;
  try {
    const response = await fetch(new URL('/rest/v1/rpc/read_site_page', shoreSupabase.url), {
      method: 'POST',
      headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey,
        'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: slug }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return null;
    const page = await response.json();
    return Array.isArray(page?.blocks) ? page : null;
  } catch {
    return null;
  }
}
