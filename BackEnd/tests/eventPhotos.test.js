const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const {
  MAX_PHOTO_SIZE_BYTES,
  MAX_IMAGE_WIDTH,
  MAX_IMAGE_HEIGHT,
  WEBP_QUALITY,
  isAllowedImageMime,
  normalizeMimeType,
  parsePositiveIntId,
  sanitizeCaption,
  sanitizeOriginalName,
  sanitizeUploadedBy,
  generatePhotoFilename,
  generateAlbumPhotoFilename,
  sanitizeAlbumTitle,
  sanitizeDescription,
  validateAlbumDate,
  sniffImageMime,
  MAX_EMAIL_ATTACHMENTS_BYTES,
  cleanAttachmentFilename,
  isCompressibleImageMime,
  shouldCompressImage,
  withWebpExtension,
  compressImageBuffer,
  compressImageFile,
} = require('../utils/eventPhotos');

test('photo size limit is 10 MB', () => {
  assert.equal(MAX_PHOTO_SIZE_BYTES, 10 * 1024 * 1024);
});

test('no per-request photo count limit remains (multer accepts any number)', () => {
  // The old MAX_PHOTOS_PER_UPLOAD (10) export is gone...
  const utils = require('../utils/eventPhotos');
  assert.equal(utils.MAX_PHOTOS_PER_UPLOAD, undefined);
  // ...and the route no longer enforces/files-counts it, while the
  // per-photo size limit (and sniff/sharp pipeline) stays intact.
  const routeSrc = fs.readFileSync(path.join(__dirname, '..', 'Routes', 'eventPhotos.js'), 'utf8');
  assert.doesNotMatch(routeSrc, /MAX_PHOTOS_PER_UPLOAD|LIMIT_FILE_COUNT/);
  assert.match(routeSrc, /limits: \{ fileSize: MAX_PHOTO_SIZE_BYTES \}/);
  assert.match(routeSrc, /\.fields\(\[\{ name: 'photo' \}, \{ name: 'photos' \}, \{ name: 'file' \}\]\)/);
});

test('email attachment cap is 20 MB and cleanAttachmentFilename is safe + de-duplicated', () => {
  assert.equal(MAX_EMAIL_ATTACHMENTS_BYTES, 20 * 1024 * 1024);

  const used = new Set();
  assert.equal(cleanAttachmentFilename('Annual Day.jpg', used), 'Annual Day.jpg');
  assert.equal(cleanAttachmentFilename('Annual Day.jpg', used), 'Annual Day_2.jpg');
  assert.equal(cleanAttachmentFilename('../../etc/passwd.png', used), 'passwd.png');
  assert.equal(cleanAttachmentFilename('', used), 'photo.jpg');
  assert.equal(cleanAttachmentFilename('no-extension', used), 'no-extension');
});

test('POST /event-photos/send-email endpoint is wired with guards (source)', () => {
  const routeSrc = fs.readFileSync(path.join(__dirname, '..', 'Routes', 'eventPhotos.js'), 'utf8');
  assert.match(routeSrc, /sendEmailRouter\.post\('\/send-email'/);
  assert.match(routeSrc, /require\('\.\.\/utils\/email'\)/);
  assert.match(routeSrc, /WHERE id IN \(\?\) AND deleted_at IS NULL/);
  assert.match(routeSrc, /path\.basename\(String\(row\.filename/);
  assert.match(routeSrc, /Selected photos are too large for email \(over 20 MB\)\. Please send fewer photos at once\./);
  assert.match(routeSrc, /MAX_EMAIL_ATTACHMENTS_BYTES/);

  const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(serverSrc, /app\.use\('\/event-photos', requireAuth, eventPhotosRtr\.sendEmailRouter\)/);
});

test('isAllowedImageMime accepts the image types and normalizes image/jpg', () => {
  assert.equal(isAllowedImageMime('image/jpeg'), true);
  assert.equal(isAllowedImageMime('image/jpg'), true);
  assert.equal(isAllowedImageMime('image/png'), true);
  assert.equal(isAllowedImageMime('image/gif'), true);
  assert.equal(isAllowedImageMime('image/webp'), true);
  assert.equal(isAllowedImageMime('IMAGE/PNG'), true);
  assert.equal(isAllowedImageMime('image/svg+xml'), false);
  assert.equal(isAllowedImageMime('application/pdf'), false);
  assert.equal(isAllowedImageMime(''), false);
  assert.equal(isAllowedImageMime(undefined), false);
  assert.equal(normalizeMimeType('image/jpg'), 'image/jpeg');
  assert.equal(normalizeMimeType(' Image/PNG '), 'image/png');
});

test('parsePositiveIntId only accepts positive integers', () => {
  assert.equal(parsePositiveIntId(7), 7);
  assert.equal(parsePositiveIntId('12'), 12);
  assert.equal(parsePositiveIntId(0), null);
  assert.equal(parsePositiveIntId(-3), null);
  assert.equal(parsePositiveIntId(2.5), null);
  assert.equal(parsePositiveIntId('abc'), null);
  assert.equal(parsePositiveIntId(undefined), null);
});

test('sanitizeCaption trims, caps at 255 and maps empty to null', () => {
  assert.equal(sanitizeCaption('  Annual day  '), 'Annual day');
  assert.equal(sanitizeCaption(''), null);
  assert.equal(sanitizeCaption('   '), null);
  assert.equal(sanitizeCaption(null), null);
  assert.equal(sanitizeCaption(undefined), null);
  assert.equal(sanitizeCaption('x'.repeat(300)).length, 255);
});

test('sanitizeOriginalName strips any client-supplied path', () => {
  assert.equal(sanitizeOriginalName('photo.jpg'), 'photo.jpg');
  assert.equal(sanitizeOriginalName('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeOriginalName('C:\\photos\\me.jpg'), 'me.jpg');
  assert.equal(sanitizeOriginalName(''), 'photo');
  assert.equal(sanitizeOriginalName(undefined), 'photo');
});

test('sanitizeUploadedBy trims, caps at 100 and maps empty to null', () => {
  assert.equal(sanitizeUploadedBy(' admin '), 'admin');
  assert.equal(sanitizeUploadedBy(''), null);
  assert.equal(sanitizeUploadedBy(null), null);
  assert.equal(sanitizeUploadedBy('u'.repeat(150)).length, 100);
});

test('generatePhotoFilename is event-prefixed with the right extension', () => {
  assert.equal(
    generatePhotoFilename(42, 'image/jpeg', { now: 1700000000000, randomHex: 'abcd1234' }),
    '42_1700000000000_abcd1234.jpg'
  );
  assert.equal(
    generatePhotoFilename('7', 'image/png', { now: 1, randomHex: 'ff' }),
    '7_1_ff.png'
  );
  assert.match(generatePhotoFilename(3, 'image/webp'), /^3_\d+_[0-9a-f]{16}\.webp$/);
});

test('generateAlbumPhotoFilename is album-prefixed with the right extension', () => {
  assert.equal(
    generateAlbumPhotoFilename(5, 'image/png', { now: 1700000000000, randomHex: 'abcd1234' }),
    'album_5_1700000000000_abcd1234.png'
  );
  assert.match(generateAlbumPhotoFilename(3, 'image/gif'), /^album_3_\d+_[0-9a-f]{16}\.gif$/);
});

test('sanitizeAlbumTitle trims, caps at 150 and maps empty to null', () => {
  assert.equal(sanitizeAlbumTitle('  Pongal Celebrations '), 'Pongal Celebrations');
  assert.equal(sanitizeAlbumTitle(''), null);
  assert.equal(sanitizeAlbumTitle('   '), null);
  assert.equal(sanitizeAlbumTitle(null), null);
  assert.equal(sanitizeAlbumTitle(undefined), null);
  assert.equal(sanitizeAlbumTitle('x'.repeat(200)).length, 150);
});

test('sanitizeDescription trims, caps at 255 and maps empty to null', () => {
  assert.equal(sanitizeDescription('  Campus day out '), 'Campus day out');
  assert.equal(sanitizeDescription(''), null);
  assert.equal(sanitizeDescription(undefined), null);
  assert.equal(sanitizeDescription('y'.repeat(300)).length, 255);
});

test('validateAlbumDate accepts real YYYY-MM-DD dates only', () => {
  assert.equal(validateAlbumDate(undefined), null);
  assert.equal(validateAlbumDate(null), null);
  assert.equal(validateAlbumDate(''), null);
  assert.equal(validateAlbumDate('2026-12-24'), '2026-12-24');
  assert.equal(validateAlbumDate('2024-02-29'), '2024-02-29'); // leap year
  assert.equal(validateAlbumDate('2026-02-29'), undefined); // not a leap year
  assert.equal(validateAlbumDate('2026-13-01'), undefined);
  assert.equal(validateAlbumDate('24-12-2026'), undefined);
  assert.equal(validateAlbumDate('2026-12-24T00:00:00'), undefined);
});

test('sniffImageMime identifies images by magic bytes', () => {
  assert.equal(sniffImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])), 'image/jpeg');
  assert.equal(
    sniffImageMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/png'
  );
  assert.equal(sniffImageMime(Buffer.from('GIF89a....', 'ascii')), 'image/gif');
  assert.equal(sniffImageMime(Buffer.from('GIF87a', 'ascii')), 'image/gif');
  assert.equal(sniffImageMime(Buffer.from('RIFF....WEBP', 'ascii')), 'image/webp');
  // A renamed executable / text file must not sniff as an image.
  assert.equal(sniffImageMime(Buffer.from('MZ....', 'ascii')), null);
  assert.equal(sniffImageMime(Buffer.from('plain text', 'ascii')), null);
  assert.equal(sniffImageMime(Buffer.from([0xff])), null);
  assert.equal(sniffImageMime(null), null);
  assert.equal(sniffImageMime('not a buffer'), null);
});

// --- sharp WebP compression -------------------------------------------------
// Random-noise pixels keep the source JPEG/PNG genuinely large (a flat
// colour or patterned fill compresses away before sharp even sees it), so
// "smaller after compression" is a meaningful assertion for real photos.

function noiseImage(width, height) {
  return sharp(crypto.randomBytes(width * height * 3), {
    raw: { width, height, channels: 3 },
  });
}

test('compression targets JPEG/PNG/WEBP at 1600px WebP q75 and leaves GIF untouched', () => {
  assert.equal(MAX_IMAGE_WIDTH, 1600);
  assert.equal(MAX_IMAGE_HEIGHT, 1600);
  assert.equal(WEBP_QUALITY, 75);
  assert.equal(isCompressibleImageMime('image/jpeg'), true);
  assert.equal(isCompressibleImageMime('image/jpg'), true);
  assert.equal(isCompressibleImageMime('image/png'), true);
  assert.equal(isCompressibleImageMime('image/webp'), true);
  // Animated GIFs must never be re-encoded.
  assert.equal(isCompressibleImageMime('image/gif'), false);
  assert.equal(shouldCompressImage('image/gif'), false);
  assert.equal(shouldCompressImage('image/png'), true);
  assert.equal(withWebpExtension('42_1700000000000_abcd1234.jpg'), '42_1700000000000_abcd1234.webp');
  assert.equal(withWebpExtension('album_5_1_ff.png'), 'album_5_1_ff.webp');
  assert.equal(withWebpExtension('a_1_b.webp'), 'a_1_b.webp');
  assert.equal(withWebpExtension('noext'), 'noext.webp');
});

test('compressImageBuffer shrinks a large JPEG to a smaller webp within 1600x1600', async () => {
  const jpeg = await noiseImage(2400, 1800).jpeg({ quality: 95 }).toBuffer();
  const result = await compressImageBuffer(jpeg);
  assert.equal(result.mime_type, 'image/webp');
  assert.equal(result.format, 'webp');
  assert.equal(result.width, 1600);
  assert.equal(result.height, 1200);
  assert.ok(result.width <= 1600 && result.height <= 1600);
  assert.ok(result.size < jpeg.length, `compressed ${result.size} should be < original ${jpeg.length}`);
  assert.equal(result.size, result.buffer.length);
  assert.equal(sniffImageMime(result.buffer), 'image/webp');
});

test('compressImageFile shrinks a large PNG on disk to a smaller .webp within 1600x1600', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eventphotos-sharp-'));
  try {
    const png = await noiseImage(1800, 1200).png({ palette: false }).toBuffer();
    const inputPath = path.join(dir, 'photo.png');
    const outputPath = path.join(dir, withWebpExtension('photo.png'));
    fs.writeFileSync(inputPath, png);

    const meta = await compressImageFile(inputPath, outputPath);
    assert.equal(meta.mime_type, 'image/webp');
    assert.equal(meta.filename, 'photo.webp');
    assert.equal(meta.width, 1600);
    assert.equal(meta.height, 1067);
    assert.ok(meta.width <= 1600 && meta.height <= 1600);
    assert.ok(meta.size < png.length, `compressed ${meta.size} should be < original ${png.length}`);
    assert.equal(meta.size, fs.statSync(outputPath).size);

    const metadata = await sharp(outputPath).metadata();
    assert.equal(metadata.format, 'webp');
    assert.equal(metadata.width, 1600);
    assert.ok(metadata.height <= 1600);
    assert.equal(sniffImageMime(fs.readFileSync(outputPath).subarray(0, 12)), 'image/webp');
    // No leftover temp files from the atomic write.
    assert.deepEqual(fs.readdirSync(dir).sort(), ['photo.png', 'photo.webp']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('compressImageBuffer does not upscale small images and auto-orients EXIF', async () => {
  const smallJpeg = await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 200, g: 20, b: 20 } },
  }).jpeg().toBuffer();
  const small = await compressImageBuffer(smallJpeg);
  assert.equal(small.width, 800);
  assert.equal(small.height, 600);
  assert.equal(small.mime_type, 'image/webp');

  // EXIF orientation 6 (90° CW): a 2000x1000 file must come out portrait.
  const portraitJpeg = await sharp({
    create: { width: 2000, height: 1000, channels: 3, background: { r: 10, g: 120, b: 200 } },
  }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const oriented = await compressImageBuffer(portraitJpeg);
  assert.equal(oriented.width, 800);
  assert.equal(oriented.height, 1600);
});

test('compression rejects corrupt images cleanly and leaves no output/temp file', async () => {
  await assert.rejects(
    () => compressImageBuffer(Buffer.from('RIFF....WEBP garbage, not really an image')),
    (err) => err.statusCode === 400
  );
  await assert.rejects(
    () => compressImageBuffer(Buffer.alloc(0)),
    (err) => err.statusCode === 400
  );

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eventphotos-sharp-bad-'));
  try {
    const badPath = path.join(dir, 'bad.jpg');
    const badOut = path.join(dir, 'bad.webp');
    // Valid JPEG magic bytes (passes sniffing) but truncated content.
    fs.writeFileSync(badPath, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 1, 2, 3]));
    await assert.rejects(() => compressImageFile(badPath, badOut), (err) => err.statusCode === 400);
    assert.equal(fs.existsSync(badOut), false);
    assert.deepEqual(fs.readdirSync(dir), ['bad.jpg']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
