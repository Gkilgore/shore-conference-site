// Shows school social media beneath the upcoming games, including a conference-wide option on Home.
// Posts stay on the platform. This site saves only each account's link and loads Instagram's own embed when
// the section is about to scroll into view. Each team gets one card: its Instagram preview, then its Facebook and X
// accounts as links. Teams with no Instagram account get a smaller card after the previews.
async function loadSocialRows(school) {
  if (typeof shoreSupabase === 'undefined' || !shoreSupabase.url) return [];
  const query = 'select=school_id,platform,url,account_name' + (school ? '&school_id=eq.' + encodeURIComponent(school) : '');
  try {
    const rows = [];
    // At most 50 pages, so a server that ignores the offset cannot keep the page busy forever.
    for (let pageCount = 0; pageCount < 50; pageCount++) {
      const response = await fetch(shoreSupabase.url + '/rest/v1/school_social_accounts?' + query +
        '&order=id.asc&limit=500&offset=' + rows.length, {
        headers: { apikey: shoreSupabase.publishableKey, Authorization: 'Bearer ' + shoreSupabase.publishableKey, Prefer: 'count=exact' },
        signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error('Social accounts request failed (' + response.status + ').');
      const page = await response.json();
      if (!Array.isArray(page)) throw new Error('Social accounts response was not a list.');
      if (!page.length) return rows;
      rows.push(...page);
      // The reply says how many there are in all ("0-6/7"), so one that holds them all needs no second request.
      // Without that count, it keeps asking until a page comes back empty.
      const total = response.headers?.get('Content-Range')?.match(/\/(\d+)$/)?.[1];
      if (total && rows.length >= Number(total)) return rows;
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

let stopSocialScrolling = [];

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

function autoScrollSocial(list, controls, ready = () => true) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const label = list.getAttribute('aria-label');
  const makeButton = (text, description) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button secondary social-scroll-button';
    button.textContent = text;
    button.setAttribute('aria-label', description);
    return button;
  };
  const previous = makeButton('‹', 'Previous ' + label);
  const button = makeButton('', '');
  const next = makeButton('›', 'Next ' + label);
  controls.replaceChildren(previous, button, next);
  let paused = reducedMotion.matches;
  let hovering = false;
  let focused = false;
  let autoDirection = 1;
  const updateButton = () => {
    button.textContent = paused ? 'Play' : 'Pause';
    button.setAttribute('aria-label', button.textContent + ' ' + label + ' scrolling');
  };
  const onClick = () => { paused = !paused; updateButton(); };
  const move = direction => {
    const max = list.scrollWidth - list.clientWidth;
    if (max <= 0) return;
    const step = list.children[1]?.offsetLeft - list.children[0]?.offsetLeft || list.clientWidth;
    const target = direction > 0
      ? (list.scrollLeft >= max - 1 ? 0 : Math.min(list.scrollLeft + step, max))
      : (list.scrollLeft <= 1 ? max : Math.max(list.scrollLeft - step, 0));
    list.scrollTo({ left: target, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  };
  const onPrevious = () => { paused = true; updateButton(); move(-1); };
  const onNext = () => { paused = true; updateButton(); move(1); };
  const onEnter = () => { hovering = true; };
  const onLeave = () => { hovering = false; };
  const onFocus = () => { focused = true; };
  const onBlur = event => { if (!list.contains(event.relatedTarget)) focused = false; };
  const onMotionChange = event => { if (event.matches) { paused = true; updateButton(); } };
  button.addEventListener('click', onClick);
  previous.addEventListener('click', onPrevious);
  next.addEventListener('click', onNext);
  list.addEventListener('pointerenter', onEnter);
  list.addEventListener('pointerleave', onLeave);
  list.addEventListener('focusin', onFocus);
  list.addEventListener('focusout', onBlur);
  reducedMotion.addEventListener('change', onMotionChange);
  updateButton();
  const timer = setInterval(() => {
    if (paused || hovering || focused || document.hidden || !list.clientWidth || !ready()) return;
    const max = list.scrollWidth - list.clientWidth;
    if (list.scrollLeft >= max - 1) autoDirection = -1;
    else if (list.scrollLeft <= 1) autoDirection = 1;
    move(autoDirection);
  }, 5000);
  return () => {
    clearInterval(timer);
    button.removeEventListener('click', onClick);
    previous.removeEventListener('click', onPrevious);
    next.removeEventListener('click', onNext);
    list.removeEventListener('pointerenter', onEnter);
    list.removeEventListener('pointerleave', onLeave);
    list.removeEventListener('focusin', onFocus);
    list.removeEventListener('focusout', onBlur);
    reducedMotion.removeEventListener('change', onMotionChange);
  };
}

// Cards ease in the first time they come into view, a beat apart. Skipped when the visitor asks for less motion.
function revealSocialCards(cards) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (reduced || typeof IntersectionObserver !== 'function' || !cards.length) return () => {};
  const watch = new IntersectionObserver(entries => {
    entries.filter(entry => entry.isIntersecting).forEach((entry, index) => {
      entry.target.style?.setProperty('--reveal-delay', index * 90 + 'ms');
      entry.target.classList.toggle('is-waiting', false);
      watch.unobserve?.(entry.target);
    });
  }, { threshold: 0.1 });
  for (const card of cards) {
    card.classList.toggle('is-waiting', true);
    watch.observe(card);
  }
  return () => watch.disconnect();
}

function renderSocialAccounts(host, accounts) {
  stopSocialScrolling.forEach(stop => stop());
  stopSocialScrolling = [];
  const node = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  };
  const directory = typeof shoreSchools !== 'undefined' ? shoreSchools : {};
  // A card framed in its school's color, with a bar naming the team (and its school on Home's conference view). On a
  // school page the color is the page's; on Home, each school's.
  const makeCard = (account, className) => {
    const card = node('div', className);
    const color = directory[account.school]?.color;
    if (/^#[0-9a-f]{6}$/i.test(color ?? '')) {
      card.style?.setProperty('--embed-color', color);
      if (typeof readableInk === 'function') card.style?.setProperty('--embed-ink', readableInk(color));
    }
    const head = node('div', 'social-card-head');
    head.append(node('p', 'social-card-title', (account.schoolName ? account.schoolName + ' · ' : '') + account.name));
    card.append(head);
    return card;
  };
  // One row per account: the platform, then the handle.
  const accountRows = list => {
    const rows = node('ul', 'social-card-links');
    for (const account of list) {
      const link = node('a');
      link.href = account.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.append(node('span', 'social-platform', account.label), node('span', 'social-handle', account.handle),
        node('span', 'visually-hidden', ' (opens in a new tab)'));
      const item = node('li');
      item.append(link);
      rows.append(item);
    }
    return rows;
  };
  const teams = new Map();
  for (const account of accounts) {
    const key = (account.school ?? '') + '\n' + account.name;
    if (!teams.has(key)) teams.set(key, []);
    teams.get(key).push(account);
  }
  const frames = [];
  const linkCards = [];
  for (const team of teams.values()) {
    const others = team.filter(account => account.platform !== 'instagram');
    const instagram = team.filter(account => account.platform === 'instagram');
    if (!instagram.length) {
      const card = makeCard(team[0], 'social-card is-links');
      card.append(accountRows(others));
      linkCards.push(card);
      continue;
    }
    instagram.forEach((account, index) => {
      const frame = makeCard(account, 'social-card social-embed');
      // Each card holds its space before Instagram's frame arrives, filled with a soft wash of the school's color,
      // so the page doesn't jump as previews load.
      const slot = node('div', 'social-embed-slot');
      const status = node('p', 'social-note social-embed-placeholder', 'Loading Instagram…');
      status.setAttribute('role', 'status');
      slot.append(status);
      frame.append(slot);
      if (index === 0 && others.length) frame.append(accountRows(others));
      frames.push({ frame, slot, status, instagram: account });
    });
  }
  document.getElementById('social-links').replaceChildren(...linkCards);
  const scrollInstagram = frames.length >= 4;
  const instagramControls = document.getElementById('social-instagram-controls');
  instagramControls.hidden = !scrollInstagram;
  instagramControls.replaceChildren();
  host.classList.toggle('social-scroll', scrollInstagram);
  if (scrollInstagram) {
    host.setAttribute('tabindex', '0');
    host.setAttribute('role', 'region');
    host.setAttribute('aria-label', 'Instagram accounts');
  } else {
    host.removeAttribute('tabindex');
    host.removeAttribute('role');
    host.removeAttribute('aria-label');
  }
  host.scrollLeft = 0;
  host.replaceChildren(...frames.map(item => item.frame));
  stopSocialScrolling.push(revealSocialCards([...frames.map(item => item.frame), ...linkCards]));
  let instagramReady = !frames.length;
  if (scrollInstagram) stopSocialScrolling.push(autoScrollSocial(host, instagramControls, () => instagramReady));

  if (frames.length) {
    let active = true;
    let pending = frames.length;
    const cleanup = [];
    const show = () => {
      const failures = frames.map(({ frame, slot, status, instagram }) => {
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
          if (--pending === 0) instagramReady = true;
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
    if (!('IntersectionObserver' in window)) {
      show();
    } else {
      const near = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        near.disconnect();
        if (active) show();
      }, { rootMargin: '300px' });
      near.observe(host);
      cleanup.push(() => near.disconnect());
    }
    stopSocialScrolling.push(() => { active = false; cleanup.forEach(stop => stop()); });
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
