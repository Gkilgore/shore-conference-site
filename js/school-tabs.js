// School page tabs: Teams (the opening tab, with the school's big logo), Schedule, School info. One panel shows at a
// time, chosen by the address (#info). School info also holds the school's social media, between the address and
// Next games.
(() => {
  const tabs = [...document.querySelectorAll('#school-tabs .side-tab')];
  const panels = [...document.querySelectorAll('.school-panel')];
  if (!tabs.length) return;
  // Older addresses still land on the right tab.
  const aliases = { overview: 'info', 'school-sports': 'teams', 'school-calendar': 'schedule', social: 'info', 'social-panel': 'info' };
  const available = tab => !tab.hidden;
  function current() {
    const name = location.hash.slice(1);
    const wanted = aliases[name] ?? name;
    const tab = tabs.find(item => item.dataset.tab === wanted && available(item));
    return tab ? tab.dataset.tab : 'teams';
  }
  function show() {
    const name = current();
    for (const tab of tabs) {
      if (tab.dataset.tab === name) tab.setAttribute('aria-current', 'true');
      else tab.removeAttribute('aria-current');
    }
    for (const panel of panels) panel.hidden = panel.dataset.panel !== name;
    // The calendar measures itself while hidden; ask it to measure again.
    if (name === 'schedule') window.dispatchEvent(new Event('resize'));
  }
  // A tab appears when the section it needs is no longer hidden.
  function sync() {
    for (const tab of tabs) {
      const needs = tab.dataset.needs && document.getElementById(tab.dataset.needs);
      if (needs) tab.hidden = needs.hidden;
    }
    show();
  }
  const watcher = new MutationObserver(sync);
  for (const tab of tabs) {
    const needs = tab.dataset.needs && document.getElementById(tab.dataset.needs);
    if (needs) watcher.observe(needs, { attributes: true, attributeFilter: ['hidden'] });
  }
  addEventListener('hashchange', show);
  sync();
})();
