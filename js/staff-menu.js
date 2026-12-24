// Phones and small tablets: the signed-in header and the staff tabs each fold behind one button, so the work starts
// near the top of the screen. css/staff.css shows these buttons only at those widths.
(() => {
  const header = document.querySelector('.site-header');
  const sidebar = document.querySelector('.staff-sidebar');
  const menu = document.getElementById('staff-menu-toggle');
  const tabs = document.getElementById('staff-tabs-toggle');
  if (!header || !sidebar || !menu || !tabs) return;
  const fold = (button, area) => {
    const set = open => {
      area.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', String(open));
    };
    button.onclick = () => set(!area.classList.contains('is-open'));
    // Escape closes it and goes back to the button.
    area.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !area.classList.contains('is-open')) return;
      set(false);
      button.focus();
    });
    return set;
  };
  fold(menu, header);
  const setTabs = fold(tabs, sidebar);
  sidebar.addEventListener('click', event => { if (event.target.closest?.('.staff-tab')) setTabs(false); });
  // The folded button names the open tab.
  const name = document.getElementById('staff-tabs-current');
  const show = () => { name.textContent = sidebar.querySelector('.staff-tab[aria-current]')?.textContent.trim() || 'Staff pages'; };
  new MutationObserver(show).observe(sidebar.querySelector('[aria-label="Staff dashboard"]'),
    { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current', 'hidden'] });
  show();
})();
