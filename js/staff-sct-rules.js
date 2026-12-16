// AD Resources → SCT Rules and Regulations (staff only, behind the AD sign-in; not on the public site). Laid out like
// the public Divisions page: each season's sports as buttons, the live year of each. A sport's button opens a pop-up
// for its Shore Conference Tournament rules and regulations; until those are added, it says they are coming soon.
// Uses the division lists (data/conference-resources.js, js/resource-lists.js) and the division pop-up's styles.
function startSctRules(section) {
  if (!section || typeof liveDivisionGroups !== 'function' || typeof shoreConferenceResources === 'undefined') return { render() {} };
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };

  const dialog = node('dialog', '', 'game-details division-details sct-rules-details');
  dialog.setAttribute('aria-labelledby', 'sct-rules-title');
  dialog.innerHTML = `
    <header class="division-head">
      <div class="division-head-text">
        <p class="eyebrow"></p>
        <h2 id="sct-rules-title"></h2>
      </div>
      <form method="dialog"><button class="division-close" aria-label="Close" autofocus>&times;</button></form>
    </header>
    <div class="division-body">
      <p class="sct-rules-soon">Coming soon</p>
      <p class="sct-rules-note"></p>
    </div>`;
  document.body.append(dialog);
  let opener = null;
  dialog.addEventListener('close', () => opener?.focus());

  function open(team, season, button) {
    opener = button;
    dialog.querySelector('.eyebrow').textContent = 'SCT Rules and Regulations · ' + season;
    dialog.querySelector('h2').textContent = team.label;
    dialog.querySelector('.sct-rules-note').textContent = 'The SCT rules and regulations for ' + team.label +
      ' will appear here for athletic directors.';
    dialog.showModal?.();
  }

  function render() {
    const groups = liveDivisionGroups(shoreConferenceResources.divisionLists);
    const parts = [node('h4', 'SCT Rules and Regulations', 'visually-hidden'),
      node('p', 'Choose a sport to see its Shore Conference Tournament rules and regulations.', 'staff-hint')];
    const grid = node('div', '', 'sct-rules-picker');
    grid.append(...groups.flatMap(group => {
      const buttons = node('div', '', 'division-teams');
      buttons.append(...group.teams.map(team => {
        const button = node('button', team.label, 'button secondary');
        button.type = 'button';
        button.setAttribute('aria-haspopup', 'dialog');
        button.addEventListener('click', () => open(team, group.label, button));
        return button;
      }));
      return [node('h3', group.label, 'eyebrow'), buttons];
    }));
    parts.push(grid);
    section.replaceChildren(...parts);
  }

  // Published division changes can add next year's lists; the buttons follow, as on the Divisions page.
  if (typeof addEventListener === 'function') addEventListener('shore:divisions-updated', () => { if (section.childElementCount) render(); });
  return { render, dialog };
}
