// Photos and logos are made smaller before upload, and never replaced by something worse.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
function shrinker({ width, height, result, broken = false }) {
  const made = {};
  const context = vm.createContext({
    URL: { createObjectURL: () => 'blob:1', revokeObjectURL: () => { made.released = true; } },
    Image: class { naturalWidth = width; naturalHeight = height; async decode() { if (broken) throw new Error('Not an image'); } },
    document: { createElement: () => Object.assign(made, { getContext: () => ({ fillRect() {}, drawImage() {} }),
      toBlob(done, type, quality) { made.type = type; made.quality = quality; done(result); } }) },
  });
  vm.runInContext(read('js/image-upload.js'), context);
  return { made, shrink: context.shrinkForUpload };
}

test('a big photo becomes a 1600-pixel JPEG and a big logo a 512-pixel PNG, shape kept', async () => {
  const jpeg = { size: 300000, type: 'image/jpeg' };
  const photo = shrinker({ width: 4000, height: 3000, result: jpeg });
  assert.equal(await photo.shrink({ size: 3000000, type: 'image/png' }, 'photo'), jpeg);
  assert.deepEqual([photo.made.width, photo.made.height, photo.made.type, photo.made.quality], [1600, 1200, 'image/jpeg', 0.85]);
  assert.ok(photo.made.released);
  const png = { size: 90000, type: 'image/png' };
  const logo = shrinker({ width: 1024, height: 2048, result: png });
  assert.equal(await logo.shrink({ size: 900000, type: 'image/png' }, 'logo'), png);
  assert.deepEqual([logo.made.width, logo.made.height, logo.made.type], [256, 512, 'image/png']);
});

test('the chosen file is uploaded as it is when it is small, unreadable, or would not get smaller', async () => {
  const file = { size: 900000, type: 'image/jpeg' };
  const small = { size: 100000, type: 'image/jpeg' };
  const make = options => shrinker({ width: 1000, height: 800, ...options }).shrink;
  assert.equal(await make({ result: { size: 1, type: 'image/jpeg' } })(small, 'photo'), small);
  assert.equal(await make({ broken: true })(file, 'photo'), file);
  assert.equal(await make({ result: { size: 950000, type: 'image/jpeg' } })(file, 'photo'), file);
  assert.equal(await make({ result: null })(file, 'photo'), file);
});

test('both upload forms use it, and name and label the file by what is sent', () => {
  for (const [path, name] of [['js/staff-school-info.js', 'photo'], ['js/staff-branding.js', 'logo']]) {
    assert.match(read(path), new RegExp(`const ${name} = await shrinkForUpload\\(file, '${name}'\\)`), path);
    assert.match(read(path), new RegExp(`${name}, \\{ contentType: ${name}\\.type, cacheControl: uploadCacheSeconds, upsert: false`), path);
  }
});
