// Website updates tab: conference admins edit a section of the public Information page in place: About, and the
// Shore Conference Athletic Hall of Fame (each its own site page; prefix names its elements in admin.html).
// The page shows exactly as visitors see it. Editing mode frames each block with plain buttons (Edit, Move up,
// Move down, Remove) and "+ Add here" between blocks. Changes save as a private draft; Publish changes makes them
// public. Undo steps back one change; past published versions can be restored as the draft.
function startStaffWebsite(client, {
  slug = 'about', prefix = 'website', editorId = 'website-about-editor',
  defaults = typeof aboutDefaultBlocks !== 'undefined' ? aboutDefaultBlocks : [],
} = {}) {
  const get = name => document.getElementById(prefix + '-' + name);
  const panel = document.getElementById(editorId);
  const container = get('blocks');
  const status = get('status');
  const banner = get('banner');
  const toolbar = get('toolbar');
  const confirmBox = get('confirm');
  const editButton = get('edit');
  const publishButton = get('publish');
  const publishViewButton = get('publish-view');
  const undoButton = get('undo');
  const discardButton = get('discard');
  const doneButton = get('done');
  const versions = get('versions');
  const versionList = get('version-list');
  if (!panel || !container) return { load() {}, stop() {} };

  const missingSetup = 'Website updates need a database update before changes can be saved. Ask the site admin to apply it.';
  const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const copy = value => JSON.parse(JSON.stringify(value));
  let blocks = copy(defaults);
  let page = null;           // What the server returned: draft, published, versions.
  let ready = false;         // The database has the website functions.
  let hasDraft = false;
  let editing = false;
  let openEditor = null;     // Index of the block whose form is open.
  let pendingRemove = null;  // Index of the block awaiting "Yes, remove".
  let adding = null;         // Position where the "Add" menu is open.
  let undoStack = [];
  let pendingNew = null;     // A block just added: { index, before }. Saving it is one change; Cancel removes it.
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
    blocks = copy(page?.draft?.blocks ?? page?.published?.blocks ?? defaults);
    undoStack = [];
    openEditor = pendingRemove = adding = null;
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
    banner.hidden = !editing;
    toolbar.hidden = editing;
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
    } else if (block.type === 'callout') {
      const text = field('Big text', block.text);
      form.append(text.label);
      read = () => ({ type: 'callout', text: text.input.value.trim() });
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
    if (block.type === 'callout' && !block.text) return 'Type the big text, or use Remove to take it off the page.';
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

  return {
    load,
    stop() {
      active = false;
      clearTimeout(saveTimer);
    },
  };
}
