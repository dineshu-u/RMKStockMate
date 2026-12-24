const crypto = require('crypto');

// Event photo uploads: shared limits + pure helpers used by
// Routes/eventPhotos.js (kept dependency-free so they are unit-testable
// without a database or multer, like the other utils).

const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per photo
const MAX_PHOTOS_PER_UPLOAD = 10;

const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

const MIME_TO_EXTENSION = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

function normalizeMimeType(mimeType) {
  const mime = String(mimeType || '').trim().toLowerCase();
  // Browsers occasionally send the non-standard image/jpg alias.
  return mime === 'image/jpg' ? 'image/jpeg' : mime;
}

function isAllowedImageMime(mimeType) {
  return ALLOWED_IMAGE_MIME_TYPES.includes(normalizeMimeType(mimeType));
}

function parsePositiveIntId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function sanitizeCaption(value) {
  if (value === undefined || value === null) return null;
  const caption = String(value).trim().slice(0, 255);
  return caption || null;
}

function sanitizeOriginalName(value) {
  // basename only: a client-supplied path must never become a stored path.
  const base = String(value || '').split(/[\\/]/).pop() || 'photo';
  return base.slice(0, 255);
}

function sanitizeUploadedBy(value) {
  if (value === undefined || value === null) return null;
  const by = String(value).trim().slice(0, 100);
  return by || null;
}

// Stored name: <eventId>_<timestamp>_<random>.<ext> — unguessable enough
// for a statically served /uploads URL and unique across uploads.
function generatePhotoFilename(eventId, mimeType, { now = Date.now(), randomHex } = {}) {
  const ext = MIME_TO_EXTENSION[normalizeMimeType(mimeType)] || 'jpg';
  const rand = randomHex || crypto.randomBytes(8).toString('hex');
  return `${parsePositiveIntId(eventId) || 0}_${now}_${rand}.${ext}`;
}

// Standalone-album equivalent: album_<albumId>_<timestamp>_<random>.<ext>.
function generateAlbumPhotoFilename(albumId, mimeType, { now = Date.now(), randomHex } = {}) {
  const ext = MIME_TO_EXTENSION[normalizeMimeType(mimeType)] || 'jpg';
  const rand = randomHex || crypto.randomBytes(8).toString('hex');
  return `album_${parsePositiveIntId(albumId) || 0}_${now}_${rand}.${ext}`;
}

function sanitizeAlbumTitle(value) {
  if (value === undefined || value === null) return null;
  const title = String(value).trim().slice(0, 150);
  return title || null;
}

function sanitizeDescription(value) {
  if (value === undefined || value === null) return null;
  const description = String(value).trim().slice(0, 255);
  return description || null;
}

// album_date is optional; when present it must be a real YYYY-MM-DD date.
// Returns null for absent/empty, the string for a valid date, and
// undefined for an invalid one (callers turn undefined into a 400).
function validateAlbumDate(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const raw = String(value).trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return undefined;
  const [, y, m, d] = match.map(Number);
  const date = new Date(y, m - 1, d);
  const valid =
    date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
  return valid ? raw : undefined;
}

// Identify an image by its magic bytes, independent of the (spoofable)
// client-declared Content-Type. Returns a mime type or null.
function sniffImageMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) return 'image/png';
  // GIF: GIF87a / GIF89a
  if (
    buffer.length >= 6 &&
    buffer.toString('ascii', 0, 3) === 'GIF' &&
    (buffer.toString('ascii', 3, 6) === '87a' || buffer.toString('ascii', 3, 6) === '89a')
  ) return 'image/gif';
  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) return 'image/webp';
  return null;
}

module.exports = {
  MAX_PHOTO_SIZE_BYTES,
  MAX_PHOTOS_PER_UPLOAD,
  ALLOWED_IMAGE_MIME_TYPES,
  MIME_TO_EXTENSION,
  normalizeMimeType,
  isAllowedImageMime,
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
};
