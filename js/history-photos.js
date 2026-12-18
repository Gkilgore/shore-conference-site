// Places cleared photos and their archival credits in the History tab.
(() => {
  const clearedStatuses = ['public-domain-us', 'licensed', 'permission-granted'];
  const link = (text, url) => {
    const anchor = document.createElement('a');
    anchor.textContent = text;
    anchor.href = url;
    return anchor;
  };

  function renderPhoto(photo) {
    const figure = document.createElement('figure');
    figure.className = 'photo';
    figure.id = photo.id;
    const img = document.createElement('img');
    img.alt = photo.alt;
    img.width = photo.width;
    img.height = photo.height;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = photo.imageSrc;
    const caption = document.createElement('figcaption');
    const title = document.createElement('strong');
    title.className = 'history-photo-title';
    title.textContent = photo.title;
    const description = document.createElement('p');
    description.textContent = photo.caption;
    const credit = document.createElement('p');
    credit.className = 'history-photo-credit';
    credit.append(photo.credit, ' · ', link(photo.sourceLabel, photo.sourceUrl));
    if (photo.license && photo.licenseUrl) {
      credit.append(' · ', link(photo.license, photo.licenseUrl));
    }
    if (photo.changes) credit.append(' · ', photo.changes);
    caption.append(title, description, credit);
    figure.append(img, caption);
    return figure;
  }

  for (const slot of document.querySelectorAll('#history [data-history-photos]')) {
    const photos = shoreHistoryPhotos.filter(photo => photo.placement === slot.dataset.historyPhotos
      && clearedStatuses.includes(photo.rightsStatus));
    if (!photos.length) continue;
    slot.append(...photos.map(renderPhoto));
    slot.hidden = false;
  }
})();
