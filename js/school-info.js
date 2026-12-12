// School page: the school's photo and caption (or its big logo) opens the Teams tab; the School info tab holds the
// address, main office and athletic director with contact details. Reads the public school_info row. With no row,
// or before the table exists, the big logo still shows and the School info card stays hidden.
function schoolInfoParts(row) {
  const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row?.ad_email ?? '') ? row.ad_email : '';
  const digits = (row?.ad_phone ?? '').replace(/[^\d+]/g, '');
  return {
    address: (row?.address ?? '').trim(), name: (row?.ad_name ?? '').trim(), email,
    phone: (row?.ad_phone ?? '').trim(), tel: digits.length >= 7 ? digits : '',
    caption: (row?.caption ?? '').trim(), photo: row?.photo_path ?? '',
    office: (row?.school_phone ?? '').trim(), officeTel: (row?.school_phone ?? '').replace(/[^\d+]/g, ''),
  };
}

// The hero: the school's photo with its caption beneath, or the school's color and logo until a photo is saved.
function schoolHero(info, photoUrl) {
  const figure = document.createElement('figure');
  figure.className = 'info-hero';
  const stage = document.createElement('div');
  stage.className = 'info-hero-stage';
  const caption = document.createElement('figcaption');
  caption.textContent = info.caption;
  caption.hidden = !info.caption;
  const logo = document.getElementById('school-logo');
  const showLogo = () => {
    stage.className = 'info-hero-stage is-logo';
    const mark = document.createElement('img');
    mark.src = logo?.src ?? '';
    mark.alt = '';
    stage.replaceChildren(...(logo?.src ? [mark] : []));
    caption.hidden = !info.caption;
    // The top bar's faint repeating logos behind the big one, for depth (js/site.js; styles in css/site.css).
    const header = document.querySelector('.school-hero .logo-wall');
    if (logo?.src && typeof buildLogoWall === 'function') buildLogoWall(stage, logo.src, 5, 30, header?.dataset.logoBackground ?? 'transparent');
  };
  if (photoUrl) {
    const image = document.createElement('img');
    image.src = photoUrl;
    image.alt = info.caption || '';
    image.onerror = showLogo;
    stage.append(image);
  } else showLogo();
  figure.append(stage, caption);
  return figure;
}
// Puts the hero at the top of the Teams tab, and the same banner at the top of the School info tab.
function showSchoolHero(row, photoUrl) {
  const hero = document.getElementById('school-hero');
  if (!hero) return null;
  for (const place of [hero, document.getElementById('school-info-hero')].filter(Boolean)) {
    place.replaceChildren(schoolHero(schoolInfoParts(row), photoUrl));
    place.hidden = false;
  }
  return hero;
}

function renderSchoolInfo(target, row, photoUrl) {
  const info = schoolInfoParts(row);
  const part = (tag, text, className) => {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const link = (text, href) => {
    const anchor = part('a', text);
    anchor.href = href;
    return anchor;
  };
  const cell = (label, ...content) => {
    const wrap = document.createElement('div');
    wrap.className = 'info-block';
    wrap.append(part('h3', label), ...content);
    return wrap;
  };
  // The hero goes to the Teams tab when the page has a place for it; otherwise it leads this card, as before.
  const heroShown = Boolean(showSchoolHero(row, photoUrl));
  const cells = [];
  if (info.address) {
    cells.push(cell('Address', part('p', info.address, 'info-address info-big'),
      link('Map and directions', 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(info.address))));
  }
  if (info.office) {
    const number = part('p', '', 'info-big');
    number.append(info.officeTel.length >= 7 ? link(info.office, 'tel:' + info.officeTel) : info.office);
    cells.push(cell('Main office', number));
  }
  {
    const lines = [part('p', info.name || 'Not listed yet', info.name ? 'info-big' : 'info-big info-empty')];
    const contact = document.createElement('ul');
    contact.className = 'info-contact';
    for (const [text, href] of [[info.email, info.email && 'mailto:' + info.email], [info.phone, info.tel && 'tel:' + info.tel]]) {
      if (!text) continue;
      const item = document.createElement('li');
      item.append(href ? link(text, href) : text);
      contact.append(item);
    }
    cells.push(cell('Athletic director', ...lines, contact));
  }
  const children = heroShown ? [] : [schoolHero(info, photoUrl)];
  if (cells.length) {
    const grid = document.createElement('div');
    grid.className = 'info-grid';
    grid.style.setProperty('--cells', cells.length);
    grid.append(...cells);
    children.push(grid);
  }
  target.className = 'school-info';
  target.replaceChildren(...children);
  target.hidden = false;
  return true;
}

// Placeholder text for previewing the layout (school.html?school=marlboro&sample=1). It is never saved or shown on the live page.
const sampleSchoolInfo = {
  address: 'Lorem Ipsum Road\nDolor Sit, NJ 07000', school_phone: '(732) 555-0199', ad_name: 'Lorem Ipsum', ad_email: 'lorem.ipsum@example.org',
  ad_phone: '(732) 555-0100', caption: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.', photo_path: 'sample',
};
const samplePhoto = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="#9aadbc"/>' +
  '<text x="400" y="260" font-family="sans-serif" font-size="40" fill="#fff" text-anchor="middle">School photo</text></svg>');

async function loadSchoolInfo(slug, { sample = false } = {}) {
  const target = document.getElementById('school-info');
  if (target && sample) { renderSchoolInfo(target, sampleSchoolInfo, samplePhoto); return; }
  // The big logo shows on the opening tab right away; a saved photo replaces it once the school's details load.
  showSchoolHero(null, null);
  if (!target || typeof shoreSupabase === 'undefined' || !shoreSupabase.url) return;
  try {
    const url = new URL('/rest/v1/school_info', shoreSupabase.url);
    url.searchParams.set('select', 'address,school_phone,ad_name,ad_email,ad_phone,caption,photo_path');
    url.searchParams.set('school_id', 'eq.' + slug);
    const response = await fetch(url, {
      headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey },
      signal: AbortSignal.timeout(10000) });
    const [row] = response.ok ? await response.json() : [];
    // The saved photo, else a file placed in assets/school-photos (for example marlboro.jpg); the card falls back to the logo if it is missing.
    const photo = row?.photo_path && row.photo_path.startsWith(slug + '/')
      ? shoreSupabase.url + '/storage/v1/object/public/school-photos/' + row.photo_path.split('/').map(encodeURIComponent).join('/')
      : 'assets/school-photos/' + encodeURIComponent(slug) + '.jpg';
    renderSchoolInfo(target, row, photo);
  } catch {
    // The card stays hidden when the details can't load; the rest of the page is unaffected.
  }
}
