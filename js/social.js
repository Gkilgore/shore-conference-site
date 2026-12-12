// Shows school social media beneath the upcoming games, including a conference-wide option on Home.
// Posts stay on the platform. This site saves only each account's link and loads Instagram's own embed when
// the section is about to scroll into view. Facebook and X are shown as links.
async function loadSocialRows(school) {
  if (typeof shoreSupabase === 'undefined' || !shoreSupabase.url) return [];
  const query = 'select=school_id,platform,url,account_name' + (school ? '&school_id=eq.' + encodeURIComponent(school) : '');
  try {
    const rows = [];
    // At most 50 pages, so a server that ignores the offset cannot keep the page busy forever.
    for (let pageCount = 0; pageCount < 50; pageCount++) {
      const response = await fetch(shoreSupabase.url + '/rest/v1/school_social_accounts?' + query +
        '&order=id.asc&limit=500&offset=' + rows.length, {
        headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey },
        signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error('Social accounts request failed (' + response.status + ').');
      const page = await response.json();
      if (!Array.isArray(page)) throw new Error('Social accounts response was not a list.');
      if (!page.length) return rows;
      rows.push(...page);
    }
    throw new Error('Social accounts kept coming back past 50 pages.');
  } catch (error) {
    console.error('Could not load social accounts:', error);
    return [];
  }
}

// Instagram's embed script is added once, the first time an embed is needed.
let instagramScript;
function loadInstagramEmbeds() {
  instagramScript ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.instagram.com/embed.js';
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  return instagramScript.then(() => window.instgrm?.Embeds?.process());
}

// How many Instagram previews show at first; "Show more" adds this many again. Each preview is a heavy frame from
// Instagram, so a page with many accounts (Home, all schools) loads them a few at a time.
const socialPreviewBatch = 6;
let stopSocialEmbeds = [];

// The space a preview card holds before Instagram's frame arrives is the card's width plus Instagram's header and
// footer. That extra height is measured from the first preview that loads, used for the cards still loading, and
// remembered in this browser so later visits start at the right size.
const instagramHeightKey = 'shore-instagram-extra';
function useInstagramHeight(extra) {
  if (!(extra > 40 && extra < 400)) return false;
  document.documentElement?.style?.setProperty('--instagram-extra', Math.round(extra) + 'px');
  return true;
}
try { useInstagramHeight(Number(localStorage.getItem(instagramHeightKey))); } catch { /* storage off: use the estimate */ }
function learnInstagramHeight(embed) {
  if (!embed?.getBoundingClientRect || typeof ResizeObserver !== 'function') return;
  // Instagram sets the frame's height a moment after it loads, so watch it settle for a few seconds.
  const sizes = new ResizeObserver(() => {
    const { width, height } = embed.getBoundingClientRect();
    if (width && useInstagramHeight(height - width)) {
      try { localStorage.setItem(instagramHeightKey, String(Math.round(height - width))); } catch { /* not saved */ }
    }
  });
  sizes.observe(embed);
  setTimeout(() => sizes.disconnect(), 5000);
}

function renderSocialAccounts(host, accounts) {
  stopSocialEmbeds.forEach(stop => stop());
  stopSocialEmbeds = [];
  const node = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  };
  const accountName = account => (account.schoolName ? account.schoolName + ' · ' : '') + account.name;
  // Facebook and X are profile buttons, one group per platform, in a plain grid.
  const linkGroups = [];
  for (const platform of ['facebook', 'x']) {
    const group = accounts.filter(account => account.platform === platform);
    if (!group.length) continue;
    const links = node('ul', 'social-links');
    for (const account of group) {
      const link = node('a', 'button secondary', accountName(account) + ' · ' + account.label + ' ' + account.handle);
      link.href = account.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.append(node('span', 'visually-hidden', ' (opens in a new tab)'));
      const item = node('li');
      item.append(link);
      links.append(item);
    }
    linkGroups.push(links);
  }
  document.getElementById('social-links').replaceChildren(...linkGroups);

  // Instagram previews sit in a grid. Each one gets a fixed-size space up front, filled with a soft wash of the
  // school's color until Instagram's frame arrives, so the page never jumps as previews load.
  const directory = typeof shoreSchools !== 'undefined' ? shoreSchools : {};
  const frames = accounts.filter(account => account.platform === 'instagram').map(instagram => {
    const frame = node('div', 'social-embed');
    const color = directory[instagram.school]?.color;
    if (/^#[0-9a-f]{6}$/i.test(color ?? '')) frame.style?.setProperty('--embed-color', color);
    // One short line: the school (or account) name, then the handle. Instagram's own card shows the rest.
    const title = node('p', 'social-card-title', (instagram.schoolName || instagram.name) + ' ' + instagram.handle);
    const slot = node('div', 'social-embed-slot');
    const status = node('p', 'social-note social-embed-placeholder', 'Loading Instagram…');
    status.setAttribute('role', 'status');
    slot.append(status);
    frame.append(title, slot);
    return { frame, slot, status, instagram };
  });
  host.replaceChildren(...frames.map(item => item.frame));
  const more = document.getElementById('social-instagram-controls');
  more.replaceChildren();
  more.hidden = true;
  if (!frames.length) return;

  let active = true;
  const cleanup = [];
  stopSocialEmbeds.push(() => { active = false; cleanup.forEach(stop => stop()); });
  const load = batch => {
    const failures = batch.map(({ frame, slot, status, instagram }) => {
      const quote = node('blockquote', 'instagram-media');
      quote.dataset.instgrmPermalink = instagram.url;
      quote.dataset.instgrmVersion = '14';
      const fallback = node('a', '', 'View ' + instagram.handle + ' on Instagram');
      fallback.href = instagram.url;
      quote.append(fallback);
      slot.append(quote);
      let settled = false;
      let embed;
      const onLoad = () => finish(false);
      const finish = failed => {
        if (settled || !active) return;
        settled = true;
        watcher.disconnect();
        embed?.removeEventListener('load', onLoad);
        clearTimeout(timeout);
        if (failed) {
          quote.remove();
          slot.querySelector('iframe')?.remove();
          const open = node('a', '', 'Open ' + instagram.handle + ' on Instagram');
          open.href = instagram.url;
          open.target = '_blank';
          open.rel = 'noopener';
          status.replaceChildren('Instagram didn’t load here. ', open);
          frame.classList.add('is-failed');
        } else {
          status.hidden = true;
          frame.classList.add('is-loaded');
          learnInstagramHeight(embed);
        }
      };
      const watcher = new MutationObserver(() => {
        embed = slot.querySelector('iframe.instagram-media-rendered');
        if (!embed) return;
        embed.title = 'Instagram posts from ' + (instagram.schoolName ? instagram.schoolName + ' · ' : '') + instagram.handle;
        watcher.disconnect();
        embed.addEventListener('load', onLoad, { once: true });
      });
      watcher.observe(slot, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      const timeout = setTimeout(() => finish(!embed), 12000);
      cleanup.push(() => { watcher.disconnect(); embed?.removeEventListener('load', onLoad); clearTimeout(timeout); });
      return () => finish(true);
    });
    loadInstagramEmbeds().catch(() => failures.forEach(fail => fail()));
  };

  // The first few previews load as the section nears the screen; the rest wait behind "Show more".
  let shown = Math.min(socialPreviewBatch, frames.length);
  frames.slice(shown).forEach(({ frame }) => { frame.hidden = true; });
  const showMore = node('button', 'button secondary', '');
  showMore.type = 'button';
  const label = () => {
    const left = frames.length - shown;
    showMore.textContent = 'Show ' + Math.min(socialPreviewBatch, left) + ' more Instagram ' +
      (Math.min(socialPreviewBatch, left) === 1 ? 'account' : 'accounts');
    more.hidden = left <= 0;
  };
  showMore.addEventListener('click', () => {
    const batch = frames.slice(shown, shown + socialPreviewBatch);
    batch.forEach(({ frame }) => { frame.hidden = false; });
    shown += batch.length;
    label();
    load(batch);
  });
  more.append(showMore);
  label();
  const first = frames.slice(0, shown);
  if (!('IntersectionObserver' in window)) {
    load(first);
  } else {
    const near = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      near.disconnect();
      if (active) load(first);
    }, { rootMargin: '300px' });
    near.observe(host);
    cleanup.push(() => near.disconnect());
  }
}

(async () => {
  const section = document.getElementById('social');
  if (!section) return;
  const host = document.getElementById('social-accounts');
  const directory = typeof shoreSchools !== 'undefined' ? shoreSchools : {};
  const picker = document.getElementById('social-school');

  // A school page shows that school's accounts. The section stays hidden when it has none.
  if (!picker) {
    if (typeof schoolSlug !== 'string' || !Object.hasOwn(directory, schoolSlug)) return;
    const accounts = socialAccountsFor(await loadSocialRows(schoolSlug), schoolSlug);
    if (!accounts.length) return;
    renderSocialAccounts(host, accounts);
    section.hidden = false;
    if (location.hash === '#social') requestAnimationFrame(() => section.scrollIntoView());
    return;
  }

  // Home starts with all conference schools; visitors can choose one school instead.
  const schools = socialSchools(await loadSocialRows(), directory);
  if (!schools.length) return;
  const allSchools = '';
  const conferenceAccounts = conferenceSocialAccounts(schools).filter(account => account.platform === 'instagram');
  const schoolLink = document.getElementById('social-school-link');
  const more = document.getElementById('social-more');
  const next = document.getElementById('social-next');
  const showSchool = slug => {
    if (slug === allSchools) {
      picker.value = allSchools;
      // The picker already says All Conference Schools, so the heading above the cards is left out.
      schoolLink.textContent = 'All Conference Schools';
      schoolLink.href = 'schools.html';
      if (schoolLink.parentElement) schoolLink.parentElement.hidden = true;
      more.href = 'schools.html';
      more.textContent = 'Browse schools →';
      next.hidden = false;
      renderSocialAccounts(host, conferenceAccounts);
      if (!conferenceAccounts.length) {
        const note = document.createElement('p');
        note.className = 'social-note';
        note.textContent = 'No Instagram accounts yet. Choose a school to see its social media.';
        document.getElementById('social-links').append(note);
      }
      return;
    }
    const school = schools.find(item => item.slug === slug) ?? schools[0];
    picker.value = school.slug;
    if (schoolLink.parentElement) schoolLink.parentElement.hidden = false;
    schoolLink.textContent = school.name;
    schoolLink.href = 'school.html?school=' + encodeURIComponent(school.slug);
    more.href = schoolLink.href + '#social';
    more.textContent = 'See more from ' + school.name + ' →';
    next.hidden = schools.length < 2;
    renderSocialAccounts(host, school.accounts);
  };
  picker.replaceChildren(new Option('All Conference Schools', allSchools),
    ...schools.map(school => new Option(school.name, school.slug)));
  picker.onchange = () => showSchool(picker.value);
  next.onclick = () => showSchool(randomSocialSchool(schools, Math.random, picker.value).slug);
  showSchool(allSchools);
  section.hidden = false;
})();
