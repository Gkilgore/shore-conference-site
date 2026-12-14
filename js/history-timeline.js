// History tab (resources.html#history): the era bar sticks under the site header, marks the era being read and jumps
// to any era; each era's rail fills as it is read; milestones fade in as they arrive. Without JavaScript the page is a
// plain, complete timeline. Visitors who turn off motion get instant jumps and no fades.
(() => {
  const history = document.getElementById('history');
  const bar = history?.querySelector('.era-bar');
  if (!bar) return;
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const links = [...bar.querySelectorAll('a[href^="#"]')];
  const targets = links.map(link => document.getElementById(link.hash.slice(1))).filter(Boolean);
  const eras = [...history.querySelectorAll('.era')];
  const masthead = document.querySelector('.masthead');

  // The bar sits just under the sticky site header, whose height changes when the menu wraps on a phone.
  const measure = () => root.style.setProperty('--masthead-height', (masthead?.offsetHeight ?? 0) + 'px');
  measure();
  addEventListener('resize', measure);

  // Jumping keeps the History tab open: the address names the tab, not the era.
  for (const link of links) {
    link.addEventListener('click', event => {
      const target = document.getElementById(link.hash.slice(1));
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'start' });
      target.querySelector('h3')?.focus({ preventScroll: true });
    });
  }
  for (const target of targets) target.querySelector('h3')?.setAttribute('tabindex', '-1');

  // The era being read: the last one whose top has passed just under the bar.
  function current() {
    const line = (masthead?.offsetHeight ?? 0) + bar.offsetHeight + 24;
    let active = null;
    for (const target of targets) if (target.getBoundingClientRect().top <= line) active = target;
    return active;
  }
  let frame = 0;
  function update() {
    frame = 0;
    if (history.hidden) return;
    const active = current();
    links.forEach((link, index) => {
      const on = targets[index] === active;
      if (on) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
      // On a phone the bar scrolls sideways; keep the marked era in view.
      if (on && bar.scrollWidth > bar.clientWidth) {
        const left = link.offsetLeft - (bar.clientWidth - link.offsetWidth) / 2;
        bar.scrollTo({ left, behavior: still.matches ? 'auto' : 'smooth' });
      }
    });
    // Each era's rail fills from its top to the reading line.
    const reading = innerHeight * 0.55;
    for (const era of eras) {
      const box = era.getBoundingClientRect();
      const share = Math.min(1, Math.max(0, (reading - box.top) / Math.max(1, box.height)));
      era.style.setProperty('--era-progress', share.toFixed(3));
    }
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  addEventListener('hashchange', schedule);
  addEventListener('popstate', schedule);
  update();

  // Milestones fade in once, as they come into view.
  const milestones = [...history.querySelectorAll('.milestone')];
  if (still.matches || !('IntersectionObserver' in window)) return;
  root.classList.add('history-motion');
  const seen = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-seen');
      seen.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -10% 0px' });
  for (const milestone of milestones) seen.observe(milestone);
})();
