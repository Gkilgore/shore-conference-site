// Shows one saved PDF on document.html: its title, the file itself on wide screens, and download and open buttons.
(async () => {
  const content = document.getElementById('document-content');
  if (!content) return;
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  // Only a plain file name, or a school-year folder and a file name, inside assets/documents/.
  // A file uploaded by conference staff is named by its id instead (document.html?doc=…).
  const query = new URLSearchParams(location.search);
  // An SCT rules PDF (document.html?sct=…) is for signed-in staff only, so it is read with the staff sign-in.
  if (query.has('sct')) {
    showSctRules(query.get('sct'));
    return;
  }
  const file = query.get('file') || '';
  const id = /^[0-9a-f-]{36}$/.test(query.get('doc') || '') ? query.get('doc') : '';
  const rows = id ? await loadConferenceDocuments() : [];
  const uploaded = uploadedDocuments(rows, id ? documentStorageUrl() : '').find(item => item.url === 'document.html?doc=' + id);
  if (id ? !uploaded : (!/^(\d{4}-\d{2}\/)?[\w.-]+\.pdf$/.test(file) || file.includes('..'))) {
    content.replaceChildren(node('p', 'This document was not found. Go back to Documents to pick one.'));
    return;
  }
  const url = uploaded ? uploaded.fileUrl : 'assets/documents/' + file;
  const record = uploaded ? { ...uploaded, schoolYear: uploaded.school_year }
    : allDocuments(shoreDocumentArchive, shorePublicResources, shoreConferenceResources.divisionLists).find(item => item.url === url);
  const fileName = decodeURIComponent(url.split('/').pop());
  const title = record?.title || fileName.replace(/\.pdf$/, '').replace(/_+/g, ' ').trim();
  document.getElementById('document-title').textContent = title;
  document.title = title + ' | The Shore Conference';
  document.getElementById('document-meta').textContent = [record?.type, record?.sport,
    record?.schoolYear && schoolYearLabel(record.schoolYear), 'PDF'].filter(Boolean).join(' · ');

  const button = (text, className) => {
    const link = node('a', text, 'button ' + className);
    link.href = url;
    link.dataset.direct = '';
    return link;
  };
  const download = button('Download', 'primary');
  download.download = fileName;
  // A file on another address ignores the download attribute, so ask the file store to send it as a download.
  if (uploaded) download.href = url + '?download=' + encodeURIComponent(fileName);
  const open = button('Open in new tab', 'secondary');
  open.target = '_blank';
  open.rel = 'noopener';
  const actions = node('div', '', 'actions');
  actions.append(download, open);
  const parts = [actions];

  // Phones show only the first page of a PDF placed inside a page, so they get the buttons and the text below.
  if (matchMedia('(min-width: 700px) and (pointer: fine)').matches) {
    const frame = node('iframe', '', 'doc-frame');
    frame.src = url;
    frame.title = title;
    parts.push(frame);
  } else {
    parts.push(node('p', 'Use Open in new tab to read this file on your phone.'));
  }

  // A division list also gets its schools as text, which is easier to read than the PDF on a small screen.
  // A file holding two lists (boys' and girls' swimming) gets one block per list, under that list's title.
  const sets = documentDivisionSets(record, shoreSchools);
  for (const set of sets) {
    const groups = node('div', '', 'division-groups');
    for (const division of set.divisions) {
      const group = node('section');
      const list = node('ul');
      list.append(...division.members.map(name => node('li', name)));
      group.append(node('h3', division.name), list);
      groups.append(group);
    }
    const card = node('section', '', 'panel');
    card.append(node('h2', sets.length > 1 ? set.title : 'Divisions in this list'), groups);
    parts.push(card);
  }
  content.replaceChildren(...parts);

  // The staff page's sign-in library, loaded only for these files: the same copy and check as admin.html.
  function loadSignIn() {
    if (window.supabase) return Promise.resolve(window.supabase);
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.js';
      script.integrity = 'sha384-uteMfOloLDGt042uDz+xHGF3ym63/WQ6rFq7murQRG8Ih7QrXGEGNtWd8688sb4O';
      script.crossOrigin = 'anonymous';
      script.onload = () => window.supabase ? resolve(window.supabase) : reject(new Error('no sign-in'));
      script.onerror = reject;
      document.head.append(script);
    });
  }

  // One sport's SCT rules: found by id, opened through a signed link that lasts an hour, shown like any saved PDF.
  async function showSctRules(id) {
    const say = (text, link) => {
      const message = node('p', text);
      if (link) {
        const anchor = node('a', link.text);
        anchor.href = link.href;
        message.append(' ', anchor);
      }
      content.replaceChildren(message);
    };
    if (!/^[0-9a-f-]{36}$/.test(id || '')) return say('This document was not found.');
    document.getElementById('document-title').textContent = 'SCT Rules and Regulations';
    document.title = 'SCT Rules and Regulations | The Shore Conference';
    content.replaceChildren(node('p', 'Loading…'));
    let client;
    try {
      client = (await loadSignIn()).createClient(shoreSupabase.url, shoreSupabase.publishableKey, { auth: { flowType: 'pkce' } });
    } catch {
      return say('The sign-in service could not load. Refresh to try again.');
    }
    const { data: { session } } = await client.auth.getSession();
    if (!session) return say('These rules are for athletic directors and the conference office.', { text: 'Sign in on the staff page', href: 'admin.html' });
    const { data: row } = await client.from('sct_rule_documents').select('id,sport,file_path,file_name,added').eq('id', id).maybeSingle();
    if (!row) return say('This document was not found, or this account cannot open it.');
    const files = client.storage.from('sct-rules');
    const [shown, saved] = await Promise.all([files.createSignedUrl(row.file_path, 3600),
      files.createSignedUrl(row.file_path, 3600, { download: row.file_name })]);
    if (shown.error || saved.error) return say('The file could not be opened. Refresh to try again.');
    const sport = row.sport.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    const title = row.file_name.replace(/\.pdf$/i, '');
    document.getElementById('document-title').textContent = title;
    document.title = title + ' | The Shore Conference';
    document.getElementById('document-meta').textContent = ['SCT Rules and Regulations', sport, 'PDF'].join(' · ');
    const link = (text, href, className) => {
      const anchor = node('a', text, 'button ' + className);
      anchor.href = href;
      anchor.dataset.direct = '';
      return anchor;
    };
    const download = link('Download', saved.data.signedUrl, 'primary');
    const open = link('Open in new tab', shown.data.signedUrl, 'secondary');
    open.target = '_blank';
    open.rel = 'noopener';
    const actions = node('div', '', 'actions');
    actions.append(download, open);
    const parts = [actions];
    if (matchMedia('(min-width: 700px) and (pointer: fine)').matches) {
      const frame = node('iframe', '', 'doc-frame');
      frame.src = shown.data.signedUrl;
      frame.title = title;
      parts.push(frame);
    } else {
      parts.push(node('p', 'Use Open in new tab to read this file on your phone.'));
    }
    content.replaceChildren(...parts);
  }
})();
