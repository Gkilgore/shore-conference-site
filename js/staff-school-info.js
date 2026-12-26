// Lets staff save their school's public info (School settings → School info): photo and caption, address, and the
// athletic director's name, email and phone. It shows on the school page's School info tab as soon as it is saved.
// signedIn: the AD's own name and email, offered while the school's athletic director boxes are empty.
function startStaffSchoolInfo(client, { currentSchool, signedIn = () => null }) {
  const form = document.getElementById('info-form');
  const fields = form.elements;
  const status = document.getElementById('info-status');
  const preview = document.getElementById('info-photo-preview');
  const removePhoto = document.getElementById('info-photo-remove');
  const save = form.querySelector('[type="submit"]');
  const useMine = document.getElementById('info-use-mine');
  const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  let saved = null;      // the school's saved row, or null when none
  let photoPath = null;  // the photo that will be saved
  let file = null;       // a newly chosen photo
  let fileUrl = '';
  let loaded = false;
  let busy = false;
  let request = 0;

  const photoUrl = path => path ? client.storage.from('school-photos').getPublicUrl(path).data.publicUrl : '';
  function controls() {
    for (const field of form.elements) field.disabled = !loaded || busy;
  }
  function drawPhoto() {
    const url = file ? fileUrl : photoUrl(photoPath);
    preview.hidden = !url;
    if (url) preview.src = url; else preview.removeAttribute('src');
    removePhoto.hidden = !url;
  }
  const offerMine = () => { useMine.hidden = !signedIn()?.email || Boolean(fields.ad_name.value || fields.ad_email.value); };
  function show(row) {
    saved = row;
    fields.address.value = row?.address ?? '';
    fields.school_phone.value = row?.school_phone ?? '';
    fields.ad_name.value = row?.ad_name ?? '';
    fields.ad_email.value = row?.ad_email ?? '';
    fields.ad_phone.value = row?.ad_phone ?? '';
    fields.caption.value = row?.caption ?? '';
    offerMine();
    photoPath = row?.photo_path ?? null;
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    file = null; fileUrl = ''; fields.photo.value = '';
    drawPhoto();
  }

  async function load() {
    const school = currentSchool();
    if (!school) return;
    const current = ++request;
    loaded = false;
    show(null);
    controls();
    status.textContent = 'Loading school info…';
    try {
      const { data, error } = await client.from('school_info').select('*').eq('school_id', school.slug);
      if (current !== request) return;
      if (error) {
        status.textContent = ['42P01', 'PGRST205', '42703'].includes(error.code)
          ? 'School info needs the database migration. Ask the site admin to check setup, then refresh.'
          : 'School info could not load. Check your connection, then refresh.';
        return;
      }
      show(data?.[0] ?? null);
      loaded = true;
      status.textContent = '';
    } catch {
      if (current === request) status.textContent = 'School info could not load. Check your connection, then refresh.';
    } finally {
      if (current === request) controls();
    }
  }

  fields.photo.onchange = () => {
    const chosen = fields.photo.files[0];
    if (!chosen) return;
    if (!types[chosen.type] || chosen.size > 3145728) {
      fields.photo.value = '';
      status.textContent = 'Use a JPEG, PNG or WebP photo up to 3 MB.';
      return;
    }
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    file = chosen;
    fileUrl = URL.createObjectURL(chosen);
    status.textContent = '';
    drawPhoto();
  };
  // Fills the boxes only: nothing is public until Save school info.
  useMine.onclick = () => {
    fields.ad_name.value = signedIn()?.name ?? '';
    fields.ad_email.value = signedIn()?.email ?? '';
    offerMine();
    status.textContent = 'Your name and email are filled in. Choose Save school info to show them on your school page.';
    fields.ad_phone.focus();
  };
  removePhoto.onclick = () => {
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    file = null; fileUrl = ''; fields.photo.value = ''; photoPath = null;
    drawPhoto();
  };

  form.onsubmit = async event => {
    event.preventDefault();
    const school = currentSchool();
    if (!school || !loaded || busy) return;
    const clean = name => fields[name].value.trim() || null;
    const email = clean('ad_email');
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      status.textContent = 'Enter the email address like name@school.org.';
      fields.ad_email.focus();
      return;
    }
    const current = request;
    busy = true;
    controls();
    status.textContent = 'Saving school info…';
    const oldPath = saved?.photo_path ?? null;
    let nextPath = photoPath;
    try {
      if (file) {
        const photo = await shrinkForUpload(file, 'photo');
        nextPath = school.slug + '/photo-' + Date.now() + '.' + types[photo.type];
        const { error } = await client.storage.from('school-photos')
          .upload(nextPath, photo, { contentType: photo.type, cacheControl: uploadCacheSeconds, upsert: false });
        if (error) { status.textContent = 'The photo could not be uploaded. Check the file and try again.'; return; }
      }
      const values = { address: clean('address'), school_phone: clean('school_phone'), ad_name: clean('ad_name'), ad_email: email,
        ad_phone: clean('ad_phone'), caption: clean('caption'), photo_path: nextPath };
      const table = client.from('school_info');
      const write = saved
        ? table.update({ ...values, updated_at: new Date().toISOString() }).eq('school_id', school.slug)
        : table.insert({ school_id: school.slug, ...values });
      const { data, error } = await write.select('*');
      if (current !== request) return;
      if (error || !data?.length) {
        status.textContent = 'School info could not be saved. Refresh to reload what is saved, then try again.';
        if (file && nextPath) await client.storage.from('school-photos').remove([nextPath]);
        return;
      }
      if (oldPath && oldPath !== nextPath) await client.storage.from('school-photos').remove([oldPath]);
      show(data[0]);
      status.textContent = 'School info saved. It is on your school page now.';
    } catch {
      if (current === request) status.textContent = 'School info could not be saved. Refresh to check it before trying again.';
    } finally {
      if (current === request) { busy = false; controls(); }
    }
  };

  return { load, reset() { request++; loaded = false; show(null); status.textContent = ''; controls(); }, stop() { request++; } };
}
