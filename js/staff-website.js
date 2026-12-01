// Website updates tab: conference admins edit the public Information page (About first) in place.
// The page shows exactly as visitors see it. Editing mode frames each block with plain buttons (Edit, Move up,
// Move down, Remove) and "+ Add here" between blocks. Changes save as a private draft; Publish changes makes them
// public. Undo steps back one change; past published versions can be restored as the draft.
function startStaffWebsite(client) {
  const slug = 'about';
  const panel = document.getElementById('staff-website-panel');
  const container = document.getElementById('website-blocks');
  const status = document.getElementById('website-status');
  const banner = document.getElementById('website-banner');
  const toolbar = document.getElementById('website-toolbar');
  const confirmBox = document.getElementById('website-confirm');
  const editButton = document.getElementById('website-edit');
  const publishButton = document.getElementById('website-publish');
  const publishViewButton = document.getElementById('website-publish-view');
  const undoButton = document.getElementById('website-undo');
  const discardButton = document.getElementById('website-discard');
  const doneButton = document.getElementById('website-done');
  const versions = document.getElementById('website-versions');
  const versionList = document.getElementById('website-version-list');
  if (!panel || !container) return { load() {}, stop() {} };

  const missingSetup = 'Website updates need a database update before changes can be saved. Ask the site admin to apply it.';
  const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const copy = value => JSON.parse(JSON.stringify(value));
  let blocks = copy(aboutDefaultBlocks);
  let page = null;           // What the server returned: draft, published, versions.
  let ready = false;         // The database has the website functions.
  let hasDraft = false;
  let editing = false;
  let openEditor = null;     // Index of the block whose form is open.
  let pendingRemove = null;  // Index of the block awaiting "Yes, remove".
  let adding = null;         // Position where the "Add" menu is open.
  let undoStack = [];
  let pendingNew = null;     // A block just added: { index, before }. Saving it is one change; Cancel removes it.
  // The assistant: a suggestion under review, this session's earlier requests, and an attached PDF.
  let proposal = null;       // { blocks, summary, needsDeveloper, notes }
  let assistantHistory = [];
  let attachedPdf = null;    // { name, data } with data as base64
  let asking = false;
  let saveTimer = null;
  let active = true;

  function say(text) { status.textContent = text; }

  async function load() {
    say('Loading the page…');
    const { data, error } = await client.rpc('read_site_page_draft', { p_slug: slug });
    if (!active) return;
    ready = !error;
    page = error ? null : data;
    hasDraft = Boolean(page?.draft);
    blocks = copy(page?.draft?.blocks ?? page?.published?.blocks ?? aboutDefaultBlocks);
    undoStack = [];
    openEditor = pendingRemove = adding = null;
    proposal = null;
    describe();
    render();
  }

  // One line on what is showing: the published page, a saved draft, or the built-in text.
  function describe() {
    if (!ready) return say(missingSetup + ' You can look around in editing mode, but nothing will be saved.');
    const when = value => value ? stamp.format(new Date(value)) : '';
    say(hasDraft ? 'You have changes that are not published yet (draft saved ' + when(page.draft_updated_at) + ').'
      : page?.published_at ? 'Showing the published page (published ' + when(page.published_at) + ').'
      : 'Showing the built-in page. Nothing has been published from here yet.');
  }

  function render() {
    panel.classList.toggle('is-editing', editing);
    panel.classList.toggle('is-reviewing', Boolean(proposal));
    banner.hidden = !editing;
    toolbar.hidden = editing || Boolean(proposal);
    assistantForm.hidden = editing;
    review.hidden = !proposal;
    if (proposal) {
      // The suggestion stands in for the page, with its new and changed blocks marked.
      const before = new Set(blocks.map(blockKey));
      renderSitePage(container, proposal.blocks, { staffLinks: true,
        wrap: (node, index) => before.has(blockKey(proposal.blocks[index])) ? node : marked(node) });
      renderVersions();
      return;
    }
    publishViewButton.hidden = !hasDraft || !ready;
    publishButton.disabled = !ready;
    discardButton.disabled = !ready || (!hasDraft && !undoStack.length);
    undoButton.disabled = !undoStack.length;
    renderSitePage(container, blocks, { staffLinks: true, wrap: editing ? frame : undefined });
    if (editing) container.prepend(addHere(0));
    renderVersions();
  }

  // ----- Editing mode: each block in a labeled frame with its buttons -----
  function button(text, onClick, className = 'button secondary') {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.textContent = text;
    element.onclick = onClick;
    return element;
  }

  function frame(built, index) {
    const block = blocks[index];
    const label = sitePageBlockTypes[block.type]?.label ?? 'Block';
    const box = document.createElement('div');
    box.className = 'edit-block' + (openEditor === index ? ' is-open' : '');
    const bar = document.createElement('div');
    bar.className = 'edit-block-bar';
    const name = document.createElement('span');
    name.className = 'edit-block-name';
    name.textContent = label;
    bar.append(name);
    if (pendingRemove === index) {
      const question = document.createElement('span');
      question.className = 'edit-block-question';
      question.textContent = (['facts', 'cards'].includes(block.type) ? 'Remove these ' : 'Remove this ') + label.toLowerCase() + '?';
      bar.append(question,
        button('Yes, remove', () => change(() => { blocks.splice(index, 1); pendingRemove = null; }), 'button primary is-danger'),
        button('Keep it', () => { pendingRemove = null; render(); }));
    } else if (openEditor !== index) {
      const up = button('Move up', () => change(() => blocks.splice(index - 1, 0, ...blocks.splice(index, 1))));
      const down = button('Move down', () => change(() => blocks.splice(index + 1, 0, ...blocks.splice(index, 1))));
      up.disabled = index === 0;
      down.disabled = index === blocks.length - 1;
      // While a new block's form is open, its neighbours wait; Save or Cancel it first.
      for (const control of [up, down]) control.disabled ||= Boolean(pendingNew);
      const editBlock = button('Edit', () => { openEditor = index; pendingRemove = adding = null; render(); focusForm(); });
      const removeBlock = button('Remove', () => { pendingRemove = index; openEditor = adding = null; render(); });
      editBlock.disabled = removeBlock.disabled = Boolean(pendingNew);
      bar.append(editBlock, up, down, removeBlock);
    }
    box.append(bar, openEditor === index ? blockForm(block, index) : built);
    const wrapper = document.createDocumentFragment();
    wrapper.append(box, addHere(index + 1));
    const holder = document.createElement('div');
    holder.className = 'edit-block-holder';
    holder.append(wrapper);
    return holder;
  }

  // "+ Add here" between blocks opens a short menu of block types.
  function addHere(position) {
    const holder = document.createElement('div');
    holder.className = 'edit-add';
    if (adding !== position) {
      const add = button('+ Add here', () => { adding = position; openEditor = pendingRemove = null; render(); }, 'button secondary edit-add-button');
      add.disabled = Boolean(pendingNew);
      holder.append(add);
      return holder;
    }
    const menu = document.createElement('div');
    menu.className = 'edit-add-menu';
    const prompt = document.createElement('p');
    prompt.textContent = 'What would you like to add?';
    menu.append(prompt);
    for (const [type, info] of Object.entries(sitePageBlockTypes)) {
      menu.append(button(info.label, () => {
        dropPendingNew();
        pendingNew = { index: position, before: copy(blocks) };
        blocks.splice(position, 0, info.blank());
        adding = null;
        openEditor = position;
        render();
        focusForm();
      }));
    }
    menu.append(button('Cancel', () => { adding = null; render(); }));
    holder.append(menu);
    return holder;
  }

  // Every change goes through here: remember the old page for Undo, redraw, and save the draft.
  // A new block that was never saved goes away when the editor moves on to something else.
  function dropPendingNew() {
    if (!pendingNew) return;
    blocks = pendingNew.before;
    pendingNew = null;
  }

  function change(apply, { focus = false } = {}) {
    undoStack.push(pendingNew ? pendingNew.before : copy(blocks));
    pendingNew = null;
    if (undoStack.length > 50) undoStack.shift();
    apply();
    render();
    if (focus) focusForm();
    saveSoon();
  }

  function focusForm() {
    setTimeout(() => container.querySelector('.edit-form input, .edit-form textarea')?.focus(), 0);
  }

  // ----- The form for one block, with plain labeled boxes -----
  function field(labelText, value, { multiline = false, placeholder = '' } = {}) {
    const label = document.createElement('label');
    label.className = 'edit-field';
    const caption = document.createElement('span');
    caption.textContent = labelText;
    const input = document.createElement(multiline ? 'textarea' : 'input');
    if (multiline) input.rows = 3;
    input.value = value ?? '';
    input.placeholder = placeholder;
    label.append(caption, input);
    return { label, input };
  }

  // Lists of items (paragraph pieces, list items, fact boxes, cards): each row has its fields and a Remove button.
  function itemRows(items, rowFields, addLabels) {
    const wrap = document.createElement('div');
    wrap.className = 'edit-items';
    const rows = [];
    function addRow(item) {
      const row = document.createElement('div');
      row.className = 'edit-item';
      const built = rowFields(item);
      row.append(...built.nodes);
      const remove = button('Remove', () => { row.remove(); rows.splice(rows.indexOf(entry), 1); });
      row.append(remove);
      const entry = { row, read: built.read };
      rows.push(entry);
      list.append(row);
    }
    const list = document.createElement('div');
    list.className = 'edit-item-list';
    wrap.append(list);
    items.forEach(addRow);
    const adders = document.createElement('div');
    adders.className = 'actions';
    for (const [text, make] of addLabels) adders.append(button(text, () => addRow(make())));
    wrap.append(adders);
    return { node: wrap, read: () => rows.map(entry => entry.read()) };
  }

  function blockForm(block, index) {
    const form = document.createElement('div');
    form.className = 'edit-form';
    let read;
    if (block.type === 'heading') {
      const text = field('Heading', block.text);
      form.append(text.label);
      read = () => ({ type: 'heading', text: text.input.value.trim() });
    } else if (block.type === 'paragraph') {
      const hint = document.createElement('p');
      hint.className = 'staff-hint';
      hint.textContent = 'A paragraph is one or more pieces in order: plain words, or words that link somewhere.';
      const pieces = itemRows(paragraphParts(block), part => {
        if (part.href !== undefined && part.href !== '' || part.isLink) {
          const words = field('Linked words', part.text);
          const address = field('Link address', part.href, { placeholder: 'https://… or schools.html' });
          return { nodes: [words.label, address.label], read: () => ({ text: words.input.value.trim(), href: address.input.value.trim() }) };
        }
        const words = field('Words', part.text, { multiline: true });
        return { nodes: [words.label], read: () => ({ text: words.input.value.trim() }) };
      }, [['Add words', () => ({ text: '' })], ['Add a link', () => ({ text: '', href: '', isLink: true })]]);
      form.append(hint, pieces.node);
      read = () => ({ type: 'paragraph', parts: pieces.read().filter(part => part.text) });
    } else if (block.type === 'link') {
      const text = field('Link words', block.text);
      const address = field('Link address', block.href, { placeholder: 'https://… or a document address' });
      const note = field('Small note after the link (optional)', block.note);
      form.append(text.label, address.label, note.label);
      read = () => ({ type: 'link', text: text.input.value.trim(), href: address.input.value.trim(), note: note.input.value.trim() });
    } else if (block.type === 'list') {
      const items = itemRows(block.items ?? [], item => {
        const title = field('Title', item.title);
        const text = field('Description', item.text, { multiline: true });
        return { nodes: [title.label, text.label], read: () => ({ title: title.input.value.trim(), text: text.input.value.trim() }) };
      }, [['Add an item', () => ({ title: '', text: '' })]]);
      form.append(items.node);
      read = () => ({ type: 'list', items: items.read().filter(item => item.title || item.text) });
    } else if (block.type === 'facts') {
      const items = itemRows(block.items ?? [], item => {
        const title = field('Fact', item.title);
        const text = field('Small text under it (optional)', item.text);
        const linkText = field('Or link words under it (optional)', item.linkText);
        const href = field('Link address', item.href, { placeholder: 'https://… or schools.html' });
        return { nodes: [title.label, text.label, linkText.label, href.label], read: () => ({ title: title.input.value.trim(),
          text: text.input.value.trim(), linkText: linkText.input.value.trim(), href: href.input.value.trim() }) };
      }, [['Add a box', () => ({ title: '' })]]);
      form.append(items.node);
      read = () => ({ type: 'facts', items: items.read().filter(item => item.title) });
    } else if (block.type === 'cards') {
      const items = itemRows(block.items ?? [], item => {
        const title = field('Title', item.title);
        const text = field('Description', item.text);
        const href = field('Link address', item.href, { placeholder: 'https://… or calendar.html' });
        return { nodes: [title.label, text.label, href.label], read: () => ({ title: title.input.value.trim(),
          text: text.input.value.trim(), href: href.input.value.trim() }) };
      }, [['Add a card', () => ({ title: '', text: '', href: '' })]]);
      form.append(items.node);
      read = () => ({ type: 'cards', items: items.read().filter(item => item.title) });
    } else if (block.type === 'intro') {
      const standfirst = field('Lead sentence (large text)', block.standfirst, { multiline: true });
      const paragraphs = itemRows(block.paragraphs ?? [], text => {
        const words = field('Paragraph', text, { multiline: true });
        return { nodes: [words.label], read: () => words.input.value.trim() };
      }, [['Add a paragraph', () => '']]);
      form.append(standfirst.label, paragraphs.node);
      read = () => ({ type: 'intro', standfirst: standfirst.input.value.trim(), paragraphs: paragraphs.read().filter(Boolean) });
    }
    const problem = document.createElement('p');
    problem.className = 'edit-problem';
    problem.setAttribute('role', 'alert');
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(button('Save this change', () => {
      const updated = read();
      const issue = blockProblem(updated);
      if (issue) { problem.textContent = issue; return; }
      change(() => { blocks[index] = updated; openEditor = null; });
    }, 'button primary'), button('Cancel', () => { dropPendingNew(); openEditor = null; render(); }));
    form.append(problem, actions);
    return form;
  }

  // Plain-language checks before a change is kept.
  function blockProblem(block) {
    const links = [];
    if (block.type === 'heading' && !block.text) return 'Type the heading, or use Remove to take it off the page.';
    if (block.type === 'paragraph') {
      if (!block.parts.length) return 'Add some words, or use Remove to take the paragraph off the page.';
      links.push(...block.parts.filter(part => part.href !== undefined));
    }
    if (block.type === 'link') {
      if (!block.text) return 'Type the words to show for the link.';
      links.push(block);
    }
    if (['list', 'facts', 'cards'].includes(block.type) && !block.items.length) return 'Add at least one item, or use Remove to take this off the page.';
    if (block.type === 'facts') links.push(...block.items.filter(item => item.linkText));
    if (block.type === 'cards') links.push(...block.items);
    if (block.type === 'intro' && !block.standfirst) return 'Type the lead sentence.';
    const bad = links.find(link => !safeSiteHref(link.href));
    if (bad) return 'The link address for “' + (bad.text || bad.linkText || bad.title || 'a link') +
      '” needs to start with https:// or be a page on this site, like schools.html.';
    return '';
  }

  // ----- Draft, publish, discard, versions -----
  function saveSoon() {
    if (!ready) { say('Not saved. ' + missingSetup); return; }
    say('Saving your draft…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDraft, 500);
  }

  async function saveDraft() {
    saveTimer = null;
    const { data, error } = await client.rpc('save_site_page_draft', { p_slug: slug, p_content: { blocks } });
    if (!active) return;
    if (error) return say('Your draft could not be saved. Check your connection and try again. ' + (error.message ?? ''));
    hasDraft = true;
    page = { ...(page ?? {}), draft: { blocks: copy(blocks) }, draft_updated_at: data };
    say('Draft saved ' + stamp.format(new Date(data ?? Date.now())) + '. Visitors still see the published page.');
    render();
  }

  async function flushDraft() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    await saveDraft();
  }

  // Yes/No questions show in the banner, never in a browser pop-up.
  function ask(question, yesText, onYes) {
    confirmBox.replaceChildren();
    const text = document.createElement('p');
    text.textContent = question;
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(button(yesText, async () => { confirmBox.hidden = true; await onYes(); }, 'button primary'),
      button('Not yet', () => { confirmBox.hidden = true; }));
    confirmBox.append(text, actions);
    confirmBox.hidden = false;
    actions.firstChild.focus();
  }

  async function publish() {
    await flushDraft();
    if (!hasDraft) return say('There are no changes to publish.');
    const { error } = await client.rpc('publish_site_page', { p_slug: slug });
    if (!active) return;
    if (error) return say('The page could not be published. ' + (error.message ?? 'Try again.'));
    editing = false;
    await load();
    say('Published. Visitors now see these changes on the Information page.');
  }

  publishButton.onclick = () => ask('Publish these changes to the public website now?', 'Yes, publish', publish);
  publishViewButton.onclick = () => { editing = true; render(); publishButton.click(); };
  undoButton.onclick = () => {
    if (!undoStack.length) return;
    pendingNew = null;
    blocks = undoStack.pop();
    openEditor = pendingRemove = adding = null;
    render();
    saveSoon();
  };
  discardButton.onclick = () => ask('Throw away all unpublished changes and go back to the published page?', 'Yes, discard', async () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    const { error } = await client.rpc('discard_site_page_draft', { p_slug: slug });
    if (!active) return;
    if (error) return say('The changes could not be discarded. ' + (error.message ?? 'Try again.'));
    await load();
    editing = true;
    render();
    say('Changes discarded. This is the published page again.');
  });
  editButton.onclick = () => { editing = true; render(); banner.querySelector('.website-banner-title').focus?.(); };
  doneButton.onclick = async () => {
    await flushDraft();
    dropPendingNew();
    editing = false;
    openEditor = pendingRemove = adding = null;
    confirmBox.hidden = true;
    render();
    describe();
  };

  function renderVersions() {
    const list = page?.versions ?? [];
    versions.hidden = !ready || !list.length;
    versionList.replaceChildren(...list.map(version => {
      const item = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = 'Published ' + stamp.format(new Date(version.published_at)) +
        (version.published_by ? ' by ' + version.published_by : '');
      item.append(text, button('Restore as my draft', () => ask('Replace your current draft with this version? It goes public only when you publish.',
        'Yes, restore', async () => {
          const { data, error } = await client.rpc('restore_site_page_version', { p_slug: slug, p_version: version.id });
          if (!active) return;
          if (error) return say('That version could not be restored. ' + (error.message ?? ''));
          undoStack.push(copy(blocks));
          blocks = copy(data.blocks);
          hasDraft = true;
          editing = true;
          render();
          say('That version is now your draft. Publish changes to make it public.');
        })));
      return item;
    }));
  }

  // ----- The assistant: describe a change, review the suggestion, use it or not -----
  const assistantForm = document.getElementById('website-assistant');
  const askBox = document.getElementById('website-ask');
  const askButton = document.getElementById('website-ask-go');
  const pdfInput = document.getElementById('website-pdf');
  const pdfName = document.getElementById('website-pdf-name');
  const pdfClear = document.getElementById('website-pdf-clear');
  const review = document.getElementById('website-review');
  const reviewSummary = document.getElementById('website-review-summary');
  const reviewDeveloper = document.getElementById('website-review-developer');
  const reviewNotes = document.getElementById('website-review-notes');
  const askPlaceholder = askBox.placeholder;

  // Two blocks are the same when they draw the same: a one-text paragraph equals its one-piece form.
  function blockKey(block) {
    const same = block.type === 'paragraph' ? { type: 'paragraph', parts: paragraphParts(block) } : block;
    return JSON.stringify(same, (key, value) => value === '' ? undefined : value);
  }

  function marked(node) {
    const box = document.createElement('div');
    box.className = 'suggested-block';
    const tag = document.createElement('span');
    tag.className = 'suggested-tag';
    tag.textContent = 'New or changed';
    box.append(tag, node);
    return box;
  }

  function showPdf() {
    pdfName.textContent = attachedPdf ? 'Attached: ' + attachedPdf.name : '';
    pdfClear.hidden = !attachedPdf;
  }

  pdfInput.onchange = () => {
    const file = pdfInput.files?.[0];
    pdfInput.value = '';
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return say('Choose a PDF file.');
    if (file.size > 10 * 1024 * 1024) return say('That PDF is larger than 10 MB. Try a smaller file.');
    const reader = new FileReader();
    reader.onload = () => {
      attachedPdf = { name: file.name, data: String(reader.result).split(',')[1] ?? '' };
      showPdf();
      say('Attached ' + file.name + '. Now type what you would like done with it.');
      askBox.focus();
    };
    reader.onerror = () => say('That file could not be read. Try choosing it again.');
    reader.readAsDataURL(file);
  };
  pdfClear.onclick = () => { attachedPdf = null; showPdf(); };

  // The function's own message when it sends one; otherwise a plain one.
  async function assistantError(error) {
    try {
      const body = await error?.context?.json?.();
      if (body?.error) return body.error;
    } catch { /* fall through */ }
    return 'The website assistant could not be reached. Check your connection and try again.';
  }

  assistantForm.onsubmit = async event => {
    event.preventDefault();
    const request = askBox.value.trim();
    if (!request) { say('Type what you would like to change first.'); askBox.focus(); return; }
    if (asking) return;
    asking = true;
    askButton.disabled = true;
    askButton.textContent = 'Working on it…';
    say('Working on a suggestion. This can take up to a minute' + (attachedPdf ? ' with a PDF' : '') + '.');
    const { data, error } = await client.functions.invoke('website-assistant', { body: {
      request, blocks: proposal?.blocks ?? blocks, history: assistantHistory, pdf: attachedPdf,
    } });
    asking = false;
    askButton.disabled = false;
    askButton.textContent = proposal ? 'Update the suggestion' : 'Suggest a version';
    if (!active) return;
    if (error || !Array.isArray(data?.blocks)) return say(error ? await assistantError(error) : 'The suggestion could not be read. Try again.');
    proposal = data;
    assistantHistory.push({ request, summary: data.summary ?? '' });
    askBox.value = '';
    reviewSummary.textContent = data.summary || 'Here is a suggested version.';
    reviewDeveloper.textContent = data.needsDeveloper ? 'Needs a developer: ' + data.needsDeveloper : '';
    reviewDeveloper.hidden = !data.needsDeveloper;
    reviewNotes.replaceChildren(...(data.notes ?? []).map(note => Object.assign(document.createElement('li'), { textContent: note })));
    reviewNotes.hidden = !data.notes?.length;
    askBox.placeholder = 'What should change in this suggestion? For example: make it shorter, or move it higher.';
    askButton.textContent = 'Update the suggestion';
    say('A suggested version is ready below. Nothing has changed on the site.');
    render();
    review.querySelector('.website-review-title').focus?.();
  };

  function endReview() {
    proposal = null;
    assistantHistory = [];
    askBox.value = '';
    askBox.placeholder = askPlaceholder;
    askButton.textContent = 'Suggest a version';
  }

  document.getElementById('website-review-use').onclick = () => {
    const chosen = proposal.blocks;
    endReview();
    attachedPdf = null;
    showPdf();
    change(() => { blocks = copy(chosen); });
    say('Saved as your draft. Visitors still see the published page until you press Publish changes.');
  };
  document.getElementById('website-review-more').onclick = () => {
    askBox.focus();
    say('Type what should change in the suggestion, then press Update the suggestion.');
  };
  document.getElementById('website-review-reset').onclick = () => {
    endReview();
    attachedPdf = null;
    showPdf();
    render();
    describe();
  };

  return {
    load,
    stop() {
      active = false;
      clearTimeout(saveTimer);
    },
  };
}
