// AD Resources → SCT Rules and Regulations (staff only, behind the AD sign-in; not on the public site). Laid out like
// the public Divisions page: each season's sports as buttons, the live year of each.
// A sport with its rules posted opens the PDF itself in a new tab, in one click (Alexa, December 22, 2026: not through
// the public document viewer, whose menu put staff on the Information tab). A sport without them opens a pop-up that
// says "Coming soon". Only the conference office and site admins upload (canEdit, the conference office view; Alexa,
// December 21, 2026): for them every tile opens the pop-up, which views, uploads or replaces the PDF.
// A new upload replaces the old one on the tile; earlier uploads are kept and listed for the office.
// The files open through signed links that last an hour, made in one batch when the list loads and made again
// when a link is older than 50 minutes.
// The files are private: the sct_rule_documents table and sct-rules bucket let signed-in staff read them
// (supabase/migrations/20261221120000_sct_rule_documents.sql).
// Uses the division lists (data/conference-resources.js, js/resource-lists.js) and the division pop-up's styles.
const sctRulesBucket = 'sct-rules';
const sctRulesMaxBytes = 10 * 1024 * 1024;

// The sport's address word, as the table stores it: "Boys Soccer" becomes "boys-soccer".
function sctRulesSport(label) {
  return String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// What is wrong with an upload, one sentence each. An empty list means it can be sent.
function sctRulesUploadProblems(file) {
  if (!file) return ['Choose a PDF file.'];
  const problems = [];
  if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) problems.push('The file must be a PDF.');
  if (file.size > sctRulesMaxBytes) problems.push('The file is larger than 10 MB.');
  if (file.size === 0) problems.push('The file is empty.');
  return problems;
}

// Each sport's uploads, newest first: { sport: [row, …] }.
function sctRulesBySport(rows) {
  const bySport = {};
  for (const row of [...rows].sort((a, b) => String(b.added).localeCompare(String(a.added)))) (bySport[row.sport] ??= []).push(row);
  return bySport;
}

function sctRulesDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function startSctRules(section, { client = null, canEdit = () => false } = {}) {
  if (!section || typeof liveDivisionGroups !== 'function' || typeof shoreConferenceResources === 'undefined') return { render() {}, reset() {} };
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  let bySport = {};
  let loaded = null;
  let request = 0;
  // Signed links to the files, by path, and when they were made.
  let links = {};
  let signedAt = 0;
  const linkLife = 50 * 60 * 1000;

  async function sign() {
    const paths = Object.values(bySport).flat().map(row => row.file_path);
    if (!paths.length) return;
    const { data, error } = await client.storage.from(sctRulesBucket).createSignedUrls(paths, 3600);
    if (error) return;
    links = Object.fromEntries((data ?? []).filter(item => item.signedUrl).map(item => [item.path, item.signedUrl]));
    signedAt = Date.now();
  }

  // A link that opens the PDF itself in a new tab, so the staff page stays where it was. A link made more than
  // 50 minutes ago is made again first: the tab opens at once (so the browser allows it) and the file loads in it.
  const fileLink = (row, content, className) => {
    const link = node('a', '', className);
    link.append(...[].concat(content), node('span', ' (opens the PDF in a new tab)', 'visually-hidden'));
    link.href = links[row.file_path] ?? '#';
    link.target = '_blank';
    link.rel = 'noopener';
    link.dataset.sctFile = row.file_path;
    link.addEventListener('click', async event => {
      if (links[row.file_path] && Date.now() - signedAt < linkLife) return;
      event.preventDefault();
      const tab = window.open('', '_blank');
      await sign();
      const url = links[row.file_path];
      if (tab && url) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        tab?.close();
        alert('The PDF could not be opened. Refresh the page and try again.');
      }
    });
    return link;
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
    <div class="division-body"></div>`;
  document.body.append(dialog);
  const body = dialog.querySelector('.division-body');
  let opener = null;
  let current = null;
  dialog.addEventListener('close', () => { opener?.focus(); current = null; });

  async function load() {
    if (!client) return;
    const mine = ++request;
    const { data, error } = await client.from('sct_rule_documents').select('id,sport,file_path,file_name,added');
    if (mine !== request) return;
    bySport = error ? {} : sctRulesBySport(data ?? []);
    loaded = !error;
    if (loaded) await sign();
  }

  function fill(team) {
    const sport = sctRulesSport(team.label);
    const rows = bySport[sport] ?? [];
    const [latest, ...earlier] = rows;
    const parts = [];
    if (latest) {
      const file = node('div', '', 'sct-rules-file');
      file.append(node('p', latest.file_name.replace(/\.pdf$/i, ''), 'sct-rules-file-name'),
        node('p', 'Updated ' + sctRulesDate(latest.added), 'sct-rules-note'), fileLink(latest, 'View PDF', 'button primary'));
      parts.push(file);
    } else {
      parts.push(node('p', 'Coming soon', 'sct-rules-soon'),
        node('p', loaded === false ? 'The rules could not be loaded. Close this and try again.'
          : 'The SCT rules and regulations for ' + team.label + ' will appear here for athletic directors.', 'sct-rules-note'));
    }
    if (canEdit() && client) {
      const form = node('form', '', 'sct-rules-upload');
      const label = node('label', latest ? 'Replace with a new PDF' : 'Upload the rules PDF');
      const input = node('input');
      input.type = 'file';
      input.name = 'file';
      input.accept = 'application/pdf,.pdf';
      input.required = true;
      label.append(input);
      const submit = node('button', latest ? 'Replace PDF' : 'Upload PDF', 'button secondary');
      submit.type = 'submit';
      const status = node('p', '', 'sct-rules-status');
      status.setAttribute('role', 'status');
      form.append(label, node('p', 'PDF only, up to 10 MB. ' + (latest ? 'The new file replaces this one on the tile; the old one is kept below.'
        : 'Athletic directors see it as soon as it is uploaded.'), 'staff-hint'), submit, status);
      form.addEventListener('submit', event => { event.preventDefault(); upload(team, input.files[0], submit, status); });
      parts.push(form);
      if (earlier.length) {
        const list = node('ul', '', 'sct-rules-earlier');
        list.append(...earlier.map(row => {
          const item = node('li');
          item.append(fileLink(row, row.file_name.replace(/\.pdf$/i, '')), node('span', ' · ' + sctRulesDate(row.added), 'staff-hint'));
          return item;
        }));
        parts.push(node('h3', 'Earlier uploads', 'sct-rules-earlier-title'), list);
      }
    }
    body.replaceChildren(...parts);
  }

  async function upload(team, file, submit, status) {
    const problems = sctRulesUploadProblems(file);
    if (!problems.length && await file.slice(0, 4).text() !== '%PDF') problems.push('The file is not a PDF.');
    if (problems.length) {
      status.textContent = problems.join(' ');
      return;
    }
    submit.disabled = true;
    status.textContent = 'Uploading…';
    const sport = sctRulesSport(team.label);
    const path = sport + '/' + crypto.randomUUID() + '.pdf';
    const stored = await client.storage.from(sctRulesBucket).upload(path, file, { contentType: 'application/pdf', upsert: false });
    let failed = Boolean(stored.error);
    if (!failed) {
      const saved = await client.from('sct_rule_documents').insert({ sport, file_path: path, file_name: file.name.slice(0, 160) });
      failed = Boolean(saved.error);
      if (failed) await client.storage.from(sctRulesBucket).remove([path]); // Do not leave a file nothing points to.
    }
    submit.disabled = false;
    if (failed) {
      status.textContent = 'The file could not be uploaded. Check your connection and try again.';
      return;
    }
    await load();
    if (current === team) {
      fill(team);
      body.querySelector('.sct-rules-file a')?.focus();
      const done = node('p', 'Uploaded. Athletic directors now see this file.', 'sct-rules-status');
      done.setAttribute('role', 'status');
      body.querySelector('.sct-rules-file')?.append(done);
    }
    render();
  }

  function open(team, season, button) {
    opener = button;
    current = team;
    dialog.querySelector('.eyebrow').textContent = 'SCT Rules and Regulations · ' + season;
    dialog.querySelector('h2').textContent = team.label;
    fill(team);
    dialog.showModal?.();
  }

  function draw() {
    const groups = liveDivisionGroups(shoreConferenceResources.divisionLists);
    const parts = [node('h4', 'SCT Rules and Regulations', 'visually-hidden'),
      node('p', canEdit() ? 'Choose a sport to view, upload or replace its Shore Conference Tournament rules and regulations PDF.'
        : 'Choose a sport to open its Shore Conference Tournament rules and regulations PDF in a new tab.', 'staff-hint')];
    const grid = node('div', '', 'sct-rules-picker');
    grid.append(...groups.flatMap(group => {
      const buttons = node('div', '', 'division-teams');
      buttons.append(...group.teams.map(team => {
        const latest = bySport[sctRulesSport(team.label)]?.[0];
        // Posted rules open straight into the PDF, except for the office, whose pop-up also uploads.
        if (latest && !canEdit()) return fileLink(latest, [team.label, node('span', 'PDF', 'sct-rules-tag')], 'button secondary has-rules');
        const button = node('button', team.label, 'button secondary');
        button.type = 'button';
        button.setAttribute('aria-haspopup', 'dialog');
        // A sport with its rules posted is marked, so the office can see which are still missing.
        if (latest) {
          button.classList.add('has-rules');
          button.append(node('span', 'PDF posted', 'sct-rules-tag'));
          button.setAttribute('aria-label', team.label + ', rules posted');
        }
        button.addEventListener('click', () => open(team, group.label, button));
        return button;
      }));
      return [node('h3', group.label, 'eyebrow'), buttons];
    }));
    parts.push(grid);
    section.replaceChildren(...parts);
  }

  // Draws at once from what is known, then again once the uploads are read.
  function render() {
    draw();
    if (loaded === null && client) load().then(() => { if (section.childElementCount) draw(); });
  }

  // Signing out or switching accounts forgets the list, so the next person reads it fresh.
  function reset() {
    request++;
    bySport = {};
    loaded = null;
    links = {};
    signedAt = 0;
    if (dialog.open) dialog.close();
  }

  // Published division changes can add next year's lists; the buttons follow, as on the Divisions page.
  if (typeof addEventListener === 'function') addEventListener('shore:divisions-updated', () => { if (section.childElementCount) draw(); });
  return { render, reset, dialog };
}
