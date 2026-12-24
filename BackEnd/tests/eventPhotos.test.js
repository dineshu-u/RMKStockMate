const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_PHOTO_SIZE_BYTES,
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
} = require('../utils/eventPhotos');

test('photo size limit is 10 MB', () => {
  assert.equal(MAX_PHOTO_SIZE_BYTES, 10 * 1024 * 1024);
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
