// Makes a chosen photo or logo smaller in the browser before staff upload it, so school pages load faster.
// Photos: at most 1600 pixels on the long side, saved as JPEG. Logos: at most 512 pixels, saved as PNG so a clear
// background stays clear. A small file, or one that wouldn't get smaller, is uploaded exactly as chosen.
const uploadSizes = {
  photo: { side: 1600, type: 'image/jpeg', quality: 0.85, smallEnough: 409600 },
  logo: { side: 512, type: 'image/png', smallEnough: 153600 },
};
// Each upload gets its own new name, so browsers may keep one for a year.
const uploadCacheSeconds = '31536000';

async function shrinkForUpload(file, kind) {
  const { side, type, quality, smallEnough } = uploadSizes[kind];
  if (file.size <= smallEnough) return file;
  const url = URL.createObjectURL(file);
  try {
    // An image element turns a sideways phone photo upright by itself, in every browser.
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    // JPEG has no clear background; white matches the page behind the photo.
    if (type === 'image/jpeg') { context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); }
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const smaller = await new Promise(resolve => canvas.toBlob(resolve, type, quality));
    return smaller && smaller.type === type && smaller.size < file.size ? smaller : file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
