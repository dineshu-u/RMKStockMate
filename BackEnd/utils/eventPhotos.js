const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Event photo uploads: shared limits + helpers used by
// Routes/eventPhotos.js. The pure helpers stay unit-testable without a
// database or multer; image compression uses sharp when installed and
// degrades to a clean error (never a crash on require) when it is not.

let sharp = null;
try {
  sharp = require('sharp');
} catch {
  sharp = null;
}

const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per photo (input limit)
// No per-request photo-count limit: clients may send any number of
// photos in one request (the web UI batches 5 per request behind the
// scenes); only the per-photo size limit above is enforced.

// Compressed output: downscale to fit inside 1600x1600 and re-encode as
// WebP q75 so phone/desktop photos take ~90% less disk / Drive backup.
const MAX_IMAGE_WIDTH = 1600;
const MAX_IMAGE_HEIGHT = 1600;
const WEBP_QUALITY = 75;
// GIF is excluded so animated GIFs are stored untouched.
const COMPRESSIBLE_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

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

// JPEG/PNG/WEBP are re-encoded to WebP; GIF (incl. animation) is left alone.
function isCompressibleImageMime(mimeType) {
  return COMPRESSIBLE_IMAGE_MIME_TYPES.includes(normalizeMimeType(mimeType));
}

function shouldCompressImage(mimeType) {
  return isCompressibleImageMime(mimeType);
}

function withWebpExtension(filename) {
  const name = String(filename || 'photo');
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)}.webp` : `${name}.webp`;
}

function imageProcessingError(message, { statusCode = 400, code, cause } = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  if (cause) err.cause = cause;
  return err;
}

function createWebpPipeline(input) {
  if (!sharp) {
    throw imageProcessingError('Image compression is unavailable on the server.', {
      statusCode: 500,
      code: 'SHARP_UNAVAILABLE',
    });
  }
  return sharp(input)
    .rotate() // auto-orient from EXIF so portrait phone photos are never sideways
    .resize({ width: MAX_IMAGE_WIDTH, height: MAX_IMAGE_HEIGHT, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY });
}

// Compress an in-memory image to WebP. Resolves { buffer, size, width,
// height, format, mime_type } for the compressed bytes; rejects with a
// 400 image-processing error for corrupt/unsupported input.
async function compressImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw imageProcessingError('Photo could not be processed. The image may be corrupt or unsupported.', {
      code: 'IMAGE_PROCESSING_FAILED',
    });
  }
  try {
    const { data, info } = await createWebpPipeline(buffer).toBuffer({ resolveWithObject: true });
    return {
      buffer: data,
      size: data.length,
      width: info.width,
      height: info.height,
      format: info.format,
      mime_type: 'image/webp',
      mimeType: 'image/webp',
    };
  } catch (err) {
    if (err && err.statusCode) throw err;
    throw imageProcessingError('Photo could not be processed. The image may be corrupt or unsupported.', {
      code: 'IMAGE_PROCESSING_FAILED',
      cause: err,
    });
  }
}

// Compress a file on disk to WebP at outputPath (defaults to in-place).
// Writes via a temp file in the same directory then renames, so a failure
// never leaves a partial output/temp file behind and an in-place WebP
// input is never truncated mid-conversion. Resolves the output metadata
// ({ path, filename, size, width, height, format, mime_type }).
async function compressImageFile(inputPath, outputPath) {
  const output = outputPath || inputPath;
  const tmpPath = `${output}.tmp-${crypto.randomBytes(6).toString('hex')}`;
  try {
    const inputBuffer = await fs.promises.readFile(inputPath);
    const result = await compressImageBuffer(inputBuffer);
    await fs.promises.mkdir(path.dirname(path.resolve(output)), { recursive: true });
    await fs.promises.writeFile(tmpPath, result.buffer);
    await fs.promises.rename(tmpPath, output);
    return {
      path: output,
      filename: path.basename(output),
      size: result.size,
      width: result.width,
      height: result.height,
      format: result.format,
      mime_type: 'image/webp',
      mimeType: 'image/webp',
    };
  } catch (err) {
    // Clean up any leftover temp file; a distinct output that failed
    // before the rename is removed too (input is left for the caller's
    // rollback, which owns deleting the uploaded files).
    await fs.promises.unlink(tmpPath).catch(() => {});
    if (output !== inputPath) await fs.promises.unlink(output).catch(() => {});
    throw err;
  }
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

// Email attachments: keep the total comfortably under Gmail's 25 MB
// message limit (headers/base64 overhead included).
const MAX_EMAIL_ATTACHMENTS_BYTES = 20 * 1024 * 1024;

// Clean, collision-free attachment filename for an emailed photo:
// basename only (never a path), falling back to 'photo.jpg', with a
// _2/_3 suffix inserted before the extension on duplicates. The
// caller-owned `usedNames` set is updated in place.
function cleanAttachmentFilename(originalName, usedNames = new Set()) {
  let base = String(originalName || '').trim()
    ? sanitizeOriginalName(originalName).replace(/[^\w.\- ]+/g, '').trim()
    : '';
  if (!base || base === '.' || base === '..') base = 'photo.jpg';
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : '';
  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${stem}_${counter}${ext}`;
    counter += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

module.exports = {
  MAX_PHOTO_SIZE_BYTES,
  MAX_IMAGE_WIDTH,
  MAX_IMAGE_HEIGHT,
  WEBP_QUALITY,
  COMPRESSIBLE_IMAGE_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  MIME_TO_EXTENSION,
  normalizeMimeType,
  isAllowedImageMime,
  isCompressibleImageMime,
  shouldCompressImage,
  withWebpExtension,
  compressImageBuffer,
  compressImageFile,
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
};
