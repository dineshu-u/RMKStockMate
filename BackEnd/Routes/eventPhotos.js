const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const db = require('../db');
const {
  MAX_PHOTO_SIZE_BYTES,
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
  isCompressibleImageMime,
  withWebpExtension,
  compressImageFile,
  MAX_EMAIL_ATTACHMENTS_BYTES,
  cleanAttachmentFilename,
} = require('../utils/eventPhotos');
const { sendEmail } = require('../utils/email');
const { softDeleteAlbum } = require('../utils/trash');

const router = express.Router();

// Image bytes live here and are served statically from server.js at
// /uploads/event-photos/<filename>. The directory is created on startup
// and is git-ignored (runtime uploads, not source).
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'event-photos');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Auto-create the tables (same pattern as saved_emails / meal_types) so
// the gallery works even before migrations 011/012 are run. Existing
// event_photos installs additionally get the 012 widening applied here:
// album_id added (indexed) and event_id made nullable, checked via
// information_schema so restarts are no-ops.
let eventPhotosTablePromise = null;
function ensureEventPhotosTable() {
  if (!eventPhotosTablePromise) {
    eventPhotosTablePromise = (async () => {
      await db.promise().query(
        `CREATE TABLE IF NOT EXISTS event_photos (
          id INT AUTO_INCREMENT PRIMARY KEY,
          event_id INT NULL,
          album_id INT NULL,
          filename VARCHAR(255) NOT NULL,
          original_name VARCHAR(255) NOT NULL,
          mime_type VARCHAR(100) NOT NULL,
          file_size INT NOT NULL,
          caption VARCHAR(255) NULL,
          uploaded_by VARCHAR(100) NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          deleted_at DATETIME NULL DEFAULT NULL,
          INDEX idx_event_photos_event (event_id),
          INDEX idx_event_photos_album (album_id),
          INDEX idx_event_photos_deleted_at (deleted_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
      );
      const [columns] = await db.promise().query(
        `SELECT COLUMN_NAME, IS_NULLABLE FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'event_photos'`
      );
      const byName = new Map(columns.map((c) => [c.COLUMN_NAME, c]));
      if (!byName.has('album_id')) {
        await db.promise().query(
          'ALTER TABLE event_photos ADD COLUMN album_id INT NULL, ADD INDEX idx_event_photos_album (album_id)'
        );
      } else {
        const [indexes] = await db.promise().query(
          `SELECT INDEX_NAME FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'event_photos' AND INDEX_NAME = 'idx_event_photos_album'`
        );
        if (!indexes.length) {
          await db.promise().query('ALTER TABLE event_photos ADD INDEX idx_event_photos_album (album_id)');
        }
      }
      if (!byName.has('deleted_at')) {
        // 30-day Recently Deleted (migration 013): soft-delete marker.
        await db
          .promise()
          .query(
            'ALTER TABLE event_photos ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL, ADD INDEX idx_event_photos_deleted_at (deleted_at)'
          );
      }
      const eventIdColumn = byName.get('event_id');
      if (eventIdColumn && eventIdColumn.IS_NULLABLE === 'NO') {
        await db.promise().query('ALTER TABLE event_photos MODIFY COLUMN event_id INT NULL');
      }
    })()
      .then(() => undefined)
      .catch((err) => {
        // Reset the memo so the next request retries instead of caching failure.
        eventPhotosTablePromise = null;
        throw err;
      });
  }
  return eventPhotosTablePromise;
}

let photoAlbumsTablePromise = null;
function ensurePhotoAlbumsTable() {
  if (!photoAlbumsTablePromise) {
    photoAlbumsTablePromise = (async () => {
      await db.promise().query(
        `CREATE TABLE IF NOT EXISTS photo_albums (
          id INT AUTO_INCREMENT PRIMARY KEY,
          title VARCHAR(150) NOT NULL,
          album_date DATE NULL,
          description VARCHAR(255) NULL,
          created_by VARCHAR(100) NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          deleted_at DATETIME NULL DEFAULT NULL,
          INDEX idx_photo_albums_deleted_at (deleted_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
      );
      const [columns] = await db
        .promise()
        .query(
          `SELECT COLUMN_NAME FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'photo_albums'`
        );
      if (!columns.some((c) => c.COLUMN_NAME === 'deleted_at')) {
        // 30-day Recently Deleted (migration 013): soft-delete marker.
        await db
          .promise()
          .query(
            'ALTER TABLE photo_albums ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL, ADD INDEX idx_photo_albums_deleted_at (deleted_at)'
          );
      }
    })()
      .then(() => undefined)
      .catch((err) => {
        photoAlbumsTablePromise = null;
        throw err;
      });
  }
  return photoAlbumsTablePromise;
}

function ensurePhotoTables() {
  return Promise.all([ensureEventPhotosTable(), ensurePhotoAlbumsTable()]);
}

ensurePhotoTables().catch((err) =>
  console.error('[eventPhotos] Could not create photo tables on startup:', err.message)
);

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    if (req.params.albumId) {
      return cb(null, generateAlbumPhotoFilename(req.params.albumId, file.mimetype));
    }
    return cb(null, generatePhotoFilename(req.params.eventId, file.mimetype));
  },
});

function imageFileFilter(req, file, cb) {
  if (!isAllowedImageMime(file.mimetype)) {
    const err = new Error('Only image files (JPEG, PNG, GIF, WEBP) are allowed.');
    err.statusCode = 400;
    return cb(err);
  }
  return cb(null, true);
}

// No photo-count limit (any number per request is accepted; uploads
// stream to disk and are compressed one-by-one below). Only the
// per-photo size limit remains.
const upload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: { fileSize: MAX_PHOTO_SIZE_BYTES },
}).fields([{ name: 'photo' }, { name: 'photos' }, { name: 'file' }]);

function handleUpload(req, res, next) {
  upload(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          message: `Photo is too large. Maximum size is ${Math.round(MAX_PHOTO_SIZE_BYTES / (1024 * 1024))} MB per photo.`,
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({ message: 'Unexpected file field. Please attach photos using the upload form.' });
      }
      return res.status(400).json({ message: err.message });
    }
    return res.status(err.statusCode || 400).json({ message: err.message || 'Invalid photo upload.' });
  });
}

function uploadedFiles(req) {
  if (!req.files) return [];
  if (Array.isArray(req.files)) return req.files;
  return Object.values(req.files).flat();
}

async function removeFiles(files) {
  await Promise.allSettled(
    (files || []).map((f) => fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(f.filename || f.path || ''))))
  );
}

// Relative url works from any host once prefixed with the API base;
// absoluteUrl is built from the request Host header, so a phone on the
// same Wi-Fi (e.g. http://192.168.x.x:3002) gets a LAN URL automatically.
function serializePhoto(row, req) {
  const url = `/uploads/event-photos/${row.filename}`;
  const host = req && typeof req.get === 'function' ? req.get('host') : null;
  return {
    ...row,
    url,
    absoluteUrl: host ? `${req.protocol}://${host}${url}` : url,
  };
}

async function requireEvent(req, res) {
  const eventId = parsePositiveIntId(req.params.eventId);
  if (!eventId) {
    res.status(400).json({ message: 'Valid event id is required.' });
    return null;
  }
  const [rows] = await db.promise().query('SELECT id FROM events WHERE id = ? AND deleted_at IS NULL', [eventId]);
  if (!rows.length) {
    res.status(404).json({ message: 'Event not found.' });
    return null;
  }
  return eventId;
}

// Magic-byte check: the declared mime type alone is spoofable, so verify
// each saved file really is the image type it claims to be.
async function sniffSavedFile(filePath) {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(12);
    const { bytesRead } = await handle.read(buf, 0, 12, 0);
    return sniffImageMime(buf.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

const PHOTO_COLUMNS =
  'id, event_id, album_id, filename, original_name, mime_type, file_size, caption, uploaded_by, created_at';

async function requireAlbum(req, res) {
  const albumId = parsePositiveIntId(req.params.albumId);
  if (!albumId) {
    res.status(400).json({ message: 'Valid album id is required.' });
    return null;
  }
  const [rows] = await db.promise().query('SELECT id FROM photo_albums WHERE id = ? AND deleted_at IS NULL', [albumId]);
  if (!rows.length) {
    res.status(404).json({ message: 'Album not found.' });
    return null;
  }
  return albumId;
}

// True when every saved file really is the image type it declares.
async function verifyImageFiles(files) {
  for (const file of files) {
    const sniffed = await sniffSavedFile(file.path).catch(() => null);
    if (!sniffed || sniffed !== normalizeMimeType(file.mimetype)) return false;
  }
  return true;
}

// Compress JPEG/PNG/WEBP uploads to WebP (<=1600px, EXIF auto-oriented)
// before their rows are inserted, updating each multer file object in
// place (filename -> .webp, mimetype -> image/webp, size -> compressed
// bytes) so insertUploadedPhotos stores the compressed metadata. GIFs
// are left untouched so animations stay intact. On failure the partial
// output is removed and the error propagates; the caller deletes every
// uploaded file (originals of not-yet-converted files, .webp outputs of
// already-converted ones) via removeFiles.
async function compressUploadedFiles(files) {
  for (const file of files || []) {
    if (!isCompressibleImageMime(file.mimetype)) continue; // GIF: untouched
    const sourcePath = file.path || path.join(UPLOAD_DIR, path.basename(file.filename || ''));
    const newFilename = withWebpExtension(file.filename || path.basename(sourcePath));
    const destPath = path.join(UPLOAD_DIR, newFilename);
    let result;
    try {
      result = await compressImageFile(sourcePath, destPath);
    } catch (err) {
      if (destPath !== sourcePath) {
        await fs.promises.unlink(destPath).catch(() => {});
      }
      if (!err.statusCode) err.statusCode = 400;
      throw err;
    }
    if (destPath !== sourcePath) {
      await fs.promises.unlink(sourcePath).catch(() => {});
    }
    file.filename = newFilename;
    file.path = destPath;
    file.mimetype = 'image/webp';
    file.size = result.size;
  }
  return files;
}

// Insert one event_photos row per uploaded file (event_id XOR album_id)
// and return the serialized rows in upload order.
async function insertUploadedPhotos(files, { eventId = null, albumId = null, caption, uploadedBy, req }) {
  const ids = [];
  for (const file of files) {
    const [result] = await db.promise().query(
      'INSERT INTO event_photos (event_id, album_id, filename, original_name, mime_type, file_size, caption, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        eventId,
        albumId,
        file.filename,
        sanitizeOriginalName(file.originalname),
        normalizeMimeType(file.mimetype),
        file.size,
        caption,
        uploadedBy,
      ]
    );
    ids.push(result.insertId);
  }
  if (!ids.length) return [];
  const [rows] = await db
    .promise()
    .query(`SELECT ${PHOTO_COLUMNS} FROM event_photos WHERE id IN (?) AND deleted_at IS NULL ORDER BY id ASC`, [ids]);
  return rows.map((row) => serializePhoto(row, req));
}

const ALBUM_SELECT = `
  SELECT a.id, a.title, DATE_FORMAT(a.album_date, '%Y-%m-%d') AS album_date,
         a.description, a.created_by, a.created_at,
         (SELECT COUNT(*) FROM event_photos p WHERE p.album_id = a.id AND p.deleted_at IS NULL) AS photo_count,
         (SELECT p.filename FROM event_photos p WHERE p.album_id = a.id AND p.deleted_at IS NULL ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS cover_filename
  FROM photo_albums a`;

function serializeAlbum(row, req) {
  const { cover_filename: coverFilename, ...rest } = row;
  const url = coverFilename ? `/uploads/event-photos/${coverFilename}` : null;
  const host = req && typeof req.get === 'function' ? req.get('host') : null;
  return {
    ...rest,
    photo_count: Number(row.photo_count || 0),
    cover_photo_url: url,
    cover_photo_absolute_url: url && host ? `${req.protocol}://${host}${url}` : url,
  };
}

async function fetchAlbumById(albumId, req) {
  const [rows] = await db.promise().query(`${ALBUM_SELECT} WHERE a.id = ? AND a.deleted_at IS NULL`, [albumId]);
  return rows.length ? serializeAlbum(rows[0], req) : null;
}

// GET /event/:eventId/photos
router.get('/:eventId/photos', async (req, res) => {
  try {
    const eventId = await requireEvent(req, res);
    if (!eventId) return;
    await ensureEventPhotosTable();
    const [rows] = await db
      .promise()
      .query(
        `SELECT ${PHOTO_COLUMNS} FROM event_photos WHERE event_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC`,
        [eventId]
      );
    return res.status(200).json(rows.map((row) => serializePhoto(row, req)));
  } catch (err) {
    console.error('Error fetching event photos:', err);
    return res.status(500).json({ message: 'Failed to fetch event photos.' });
  }
});

// POST /event/:eventId/photos — multipart form data: photo(s) + optional caption.
router.post('/:eventId/photos', async (req, res, next) => {
  // Validate the event before multer writes anything to disk.
  try {
    const eventId = await requireEvent(req, res);
    if (!eventId) return;
    req.eventId = eventId;
  } catch (err) {
    console.error('Error checking event for photo upload:', err);
    return res.status(500).json({ message: 'Failed to upload photo.' });
  }
  return handleUpload(req, res, next);
}, async (req, res) => {
  const files = uploadedFiles(req);
  try {
    if (!files.length) {
      return res.status(400).json({ message: 'No photo file provided. Attach at least one image.' });
    }
    await ensureEventPhotosTable();

    if (!(await verifyImageFiles(files))) {
      await removeFiles(files);
      return res.status(400).json({ message: 'Uploaded file is not a valid image. Only JPEG, PNG, GIF and WEBP photos are allowed.' });
    }

    try {
      await compressUploadedFiles(files);
    } catch (compressErr) {
      await removeFiles(files);
      console.error('Error compressing event photo:', compressErr);
      return res.status(compressErr.statusCode || 400).json({
        message: compressErr.statusCode === 500 ? 'Failed to upload photo.' : compressErr.message || 'Photo could not be processed. The image may be corrupt or unsupported.',
      });
    }

    const serialized = await insertUploadedPhotos(files, {
      eventId: req.eventId,
      caption: sanitizeCaption(req.body?.caption),
      uploadedBy: sanitizeUploadedBy(req.user?.uname ?? req.user?.id),
      req,
    });
    return res.status(201).json({ message: 'Photo(s) uploaded successfully.', photos: serialized, photo: serialized[0] || null });
  } catch (err) {
    await removeFiles(files);
    console.error('Error uploading event photo:', err);
    return res.status(500).json({ message: 'Failed to upload photo.' });
  }
});

// PUT /event/:eventId/photos/:photoId — update the caption.
router.put('/:eventId/photos/:photoId', async (req, res) => {
  try {
    const eventId = await requireEvent(req, res);
    if (!eventId) return;
    const photoId = parsePositiveIntId(req.params.photoId);
    if (!photoId) return res.status(400).json({ message: 'Valid photo id is required.' });
    await ensureEventPhotosTable();
    const caption = sanitizeCaption(req.body?.caption);
    const [result] = await db
      .promise()
      .query('UPDATE event_photos SET caption = ? WHERE id = ? AND event_id = ? AND deleted_at IS NULL', [caption, photoId, eventId]);
    if (!result.affectedRows) return res.status(404).json({ message: 'Photo not found.' });
    const [rows] = await db
      .promise()
      .query(`SELECT ${PHOTO_COLUMNS} FROM event_photos WHERE id = ? AND deleted_at IS NULL`, [photoId]);
    return res.status(200).json({ message: 'Photo caption updated.', photo: rows[0] ? serializePhoto(rows[0], req) : null });
  } catch (err) {
    console.error('Error updating event photo caption:', err);
    return res.status(500).json({ message: 'Failed to update photo caption.' });
  }
});

// DELETE /event/:eventId/photos/:photoId (SOFT delete: the photo
// moves to Recently Deleted for 30 days; its file stays on disk under
// uploads/event-photos/ so Undo/restore works seamlessly. Permanent
// deletion/purge unlinks the file in utils/trash.js.)
router.delete('/:eventId/photos/:photoId', async (req, res) => {
  try {
    const eventId = await requireEvent(req, res);
    if (!eventId) return;
    const photoId = parsePositiveIntId(req.params.photoId);
    if (!photoId) return res.status(400).json({ message: 'Valid photo id is required.' });
    await ensureEventPhotosTable();
    const [rows] = await db
      .promise()
      .query('SELECT id, filename FROM event_photos WHERE id = ? AND event_id = ? AND deleted_at IS NULL', [photoId, eventId]);
    if (!rows.length) return res.status(404).json({ message: 'Photo not found.' });
    await db
      .promise()
      .query('UPDATE event_photos SET deleted_at = NOW() WHERE id = ? AND event_id = ? AND deleted_at IS NULL', [photoId, eventId]);
    return res.status(200).json({ message: 'Photo deleted successfully.', id: photoId, type: 'gallery', kind: 'photo' });
  } catch (err) {
    console.error('Error deleting event photo:', err);
    return res.status(500).json({ message: 'Failed to delete photo.' });
  }
});

// ---------------------------------------------------------------------
// Standalone photo albums. Mounted at BOTH /event/albums and /albums in
// server.js (paths below are relative to either mount), so staff can
// create any-named albums and upload photos without an Event Menu record.
// Photos still live in event_photos (album_id set, event_id NULL) and in
// the same uploads/event-photos directory, with the same validation.
// ---------------------------------------------------------------------
const albumsRouter = express.Router();

function parseAlbumPayload(body, { partial = false } = {}) {
  const has = (key) => Object.prototype.hasOwnProperty.call(body || {}, key);
  const fields = {};
  if (!partial || has('title')) {
    const title = sanitizeAlbumTitle(body?.title);
    if (!title) return { error: 'Album title is required.' };
    fields.title = title;
  }
  if (!partial || has('album_date')) {
    const albumDate = validateAlbumDate(body?.album_date);
    if (albumDate === undefined) return { error: 'Album date must be a valid date (YYYY-MM-DD).' };
    fields.album_date = albumDate;
  }
  if (!partial || has('description')) {
    fields.description = sanitizeDescription(body?.description);
  }
  if (partial && !Object.keys(fields).length) return { error: 'Nothing to update.' };
  return { fields };
}

// GET /albums — all albums, newest first, with photo_count + cover.
albumsRouter.get('/', async (req, res) => {
  try {
    await ensurePhotoTables();
    const [rows] = await db.promise().query(`${ALBUM_SELECT} WHERE a.deleted_at IS NULL ORDER BY a.created_at DESC, a.id DESC`);
    return res.status(200).json(rows.map((row) => serializeAlbum(row, req)));
  } catch (err) {
    console.error('Error fetching photo albums:', err);
    return res.status(500).json({ message: 'Failed to fetch photo albums.' });
  }
});

// POST /albums — create an album.
albumsRouter.post('/', async (req, res) => {
  try {
    await ensurePhotoTables();
    const parsed = parseAlbumPayload(req.body || {});
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const createdBy = sanitizeUploadedBy(req.user?.uname ?? req.user?.id);
    const [result] = await db.promise().query(
      'INSERT INTO photo_albums (title, album_date, description, created_by) VALUES (?, ?, ?, ?)',
      [parsed.fields.title, parsed.fields.album_date, parsed.fields.description, createdBy]
    );
    const album = await fetchAlbumById(result.insertId, req);
    return res.status(201).json({ message: 'Album created successfully.', album });
  } catch (err) {
    console.error('Error creating photo album:', err);
    return res.status(500).json({ message: 'Failed to create album.' });
  }
});

// PUT /albums/:albumId — rename/update an album (partial).
albumsRouter.put('/:albumId', async (req, res) => {
  try {
    await ensurePhotoTables();
    const albumId = await requireAlbum(req, res);
    if (!albumId) return;
    const parsed = parseAlbumPayload(req.body || {}, { partial: true });
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const assignments = Object.keys(parsed.fields).map((key) => `${key} = ?`).join(', ');
    await db
      .promise()
      .query(`UPDATE photo_albums SET ${assignments} WHERE id = ? AND deleted_at IS NULL`, [...Object.values(parsed.fields), albumId]);
    const album = await fetchAlbumById(albumId, req);
    return res.status(200).json({ message: 'Album updated successfully.', album });
  } catch (err) {
    console.error('Error updating photo album:', err);
    return res.status(500).json({ message: 'Failed to update album.' });
  }
});

// DELETE /albums/:albumId — SOFT delete: the album and its photos move
// to Recently Deleted for 30 days (keeping every file on disk, so
// Undo/restore brings the whole album back). Permanent deletion/purge
// removes the rows and unlinks the files (utils/trash.js).
albumsRouter.delete('/:albumId', async (req, res) => {
  try {
    await ensurePhotoTables();
    const albumId = await requireAlbum(req, res);
    if (!albumId) return;
    await softDeleteAlbum(albumId);
    return res.status(200).json({ message: 'Album deleted successfully.', id: albumId, type: 'gallery', kind: 'album' });
  } catch (err) {
    console.error('Error deleting photo album:', err);
    return res.status(err.statusCode || 500).json({ message: err.message || 'Failed to delete album.' });
  }
});

// GET /albums/:albumId/photos
albumsRouter.get('/:albumId/photos', async (req, res) => {
  try {
    await ensurePhotoTables();
    const albumId = await requireAlbum(req, res);
    if (!albumId) return;
    const [rows] = await db
      .promise()
      .query(
        `SELECT ${PHOTO_COLUMNS} FROM event_photos WHERE album_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC`,
        [albumId]
      );
    return res.status(200).json(rows.map((row) => serializePhoto(row, req)));
  } catch (err) {
    console.error('Error fetching album photos:', err);
    return res.status(500).json({ message: 'Failed to fetch album photos.' });
  }
});

// POST /albums/:albumId/photos — multipart photo(s) + optional caption.
albumsRouter.post('/:albumId/photos', async (req, res, next) => {
  // Validate the album before multer writes anything to disk.
  try {
    await ensurePhotoTables();
    const albumId = await requireAlbum(req, res);
    if (!albumId) return;
    req.albumId = albumId;
  } catch (err) {
    console.error('Error checking album for photo upload:', err);
    return res.status(500).json({ message: 'Failed to upload photo.' });
  }
  return handleUpload(req, res, next);
}, async (req, res) => {
  const files = uploadedFiles(req);
  try {
    if (!files.length) {
      return res.status(400).json({ message: 'No photo file provided. Attach at least one image.' });
    }
    if (!(await verifyImageFiles(files))) {
      await removeFiles(files);
      return res.status(400).json({ message: 'Uploaded file is not a valid image. Only JPEG, PNG, GIF and WEBP photos are allowed.' });
    }
    try {
      await compressUploadedFiles(files);
    } catch (compressErr) {
      await removeFiles(files);
      console.error('Error compressing album photo:', compressErr);
      return res.status(compressErr.statusCode || 400).json({
        message: compressErr.statusCode === 500 ? 'Failed to upload photo.' : compressErr.message || 'Photo could not be processed. The image may be corrupt or unsupported.',
      });
    }
    const serialized = await insertUploadedPhotos(files, {
      albumId: req.albumId,
      caption: sanitizeCaption(req.body?.caption),
      uploadedBy: sanitizeUploadedBy(req.user?.uname ?? req.user?.id),
      req,
    });
    return res.status(201).json({ message: 'Photo(s) uploaded successfully.', photos: serialized, photo: serialized[0] || null });
  } catch (err) {
    await removeFiles(files);
    console.error('Error uploading album photo:', err);
    return res.status(500).json({ message: 'Failed to upload photo.' });
  }
});

// DELETE /albums/:albumId/photos/:photoId (SOFT delete, file kept
// on disk for Undo/restore within 30 days -- see utils/trash.js.)
albumsRouter.delete('/:albumId/photos/:photoId', async (req, res) => {
  try {
    await ensurePhotoTables();
    const albumId = await requireAlbum(req, res);
    if (!albumId) return;
    const photoId = parsePositiveIntId(req.params.photoId);
    if (!photoId) return res.status(400).json({ message: 'Valid photo id is required.' });
    const [rows] = await db
      .promise()
      .query('SELECT id, filename FROM event_photos WHERE id = ? AND album_id = ? AND deleted_at IS NULL', [photoId, albumId]);
    if (!rows.length) return res.status(404).json({ message: 'Photo not found.' });
    await db
      .promise()
      .query('UPDATE event_photos SET deleted_at = NOW() WHERE id = ? AND album_id = ? AND deleted_at IS NULL', [photoId, albumId]);
    return res.status(200).json({ message: 'Photo deleted successfully.', id: photoId, type: 'gallery', kind: 'photo' });
  } catch (err) {
    console.error('Error deleting album photo:', err);
    return res.status(500).json({ message: 'Failed to delete photo.' });
  }
});

// ---------------------------------------------------------------------
// POST /event-photos/send-email -- email selected photos as
// attachments through the app's global SMTP config (utils/email.js,
// with its IP/port retry fallback). Mounted at /event-photos in
// server.js behind requireAuth. Body: { to, subject, message,
// photoIds, albumName }. Total attachment size is capped at 20 MB
// (comfortably under Gmail's 25 MB message limit) with a clear 400
// when exceeded -- checked before anything is sent.
// ---------------------------------------------------------------------
const sendEmailRouter = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

sendEmailRouter.post('/send-email', async (req, res) => {
  try {
    const { to, subject, message, photoIds, albumName } = req.body || {};
    const recipient = String(to || '').trim();
    if (!EMAIL_RE.test(recipient)) {
      return res.status(400).json({ message: 'Please enter a valid recipient email address.' });
    }

    const ids = [
      ...new Set((Array.isArray(photoIds) ? photoIds : []).map(parsePositiveIntId).filter(Boolean)),
    ];
    if (!ids.length) {
      return res.status(400).json({ message: 'Please select at least one photo to email.' });
    }

    await ensureEventPhotosTable();
    const [rows] = await db
      .promise()
      .query(
        'SELECT id, filename, original_name FROM event_photos WHERE id IN (?) AND deleted_at IS NULL',
        [ids]
      );
    if (rows.length !== ids.length) {
      return res.status(400).json({
        message: 'Some of the selected photos are no longer available. Please refresh and try again.',
      });
    }

    // Verify every file exists inside the uploads dir (basename +
    // resolved-path containment, so a tampered filename can never
    // traverse out), then sum the real on-disk sizes for the guard.
    const uploadDirResolved = path.resolve(UPLOAD_DIR);
    const usedNames = new Set();
    const attachments = [];
    let totalBytes = 0;
    for (const row of rows) {
      const resolved = path.resolve(uploadDirResolved, path.basename(String(row.filename || '')));
      if (!resolved.startsWith(uploadDirResolved + path.sep)) {
        return res.status(400).json({
          message: 'Some of the selected photos are no longer available. Please refresh and try again.',
        });
      }
      const stat = await fs.promises.stat(resolved).catch(() => null);
      if (!stat || !stat.isFile()) {
        return res.status(400).json({
          message: 'Some of the selected photos are no longer available. Please refresh and try again.',
        });
      }
      totalBytes += stat.size;
      attachments.push({
        filename: cleanAttachmentFilename(row.original_name || row.filename, usedNames),
        path: resolved,
      });
    }

    if (totalBytes > MAX_EMAIL_ATTACHMENTS_BYTES) {
      return res.status(400).json({
        message: 'Selected photos are too large for email (over 20 MB). Please send fewer photos at once.',
      });
    }

    const albumLabel = String(albumName || '').trim();
    const defaultSubject = albumLabel
      ? `RMKStockMate - Event Photos: ${albumLabel}`
      : 'RMKStockMate - Event Photos';
    const defaultText = albumLabel
      ? `Please find attached ${rows.length} photo${rows.length === 1 ? '' : 's'} from "${albumLabel}".`
      : `Please find attached ${rows.length} photo${rows.length === 1 ? '' : 's'}.`;

    await sendEmail({
      to: recipient,
      subject: String(subject || '').trim() || defaultSubject,
      text: String(message || '').trim() || defaultText,
      attachments,
    });

    return res.status(200).json({ message: `Photos sent successfully to ${recipient}` });
  } catch (err) {
    console.error('Error sending event photos by email:', err);
    return res.status(500).json({ message: 'Failed to send photos. Please try again.' });
  }
});

module.exports = router;
module.exports.albumsRouter = albumsRouter;
module.exports.sendEmailRouter = sendEmailRouter;
module.exports.UPLOAD_DIR = UPLOAD_DIR;
module.exports.ensureEventPhotosTable = ensureEventPhotosTable;
module.exports.ensurePhotoAlbumsTable = ensurePhotoAlbumsTable;
module.exports.ensurePhotoTables = ensurePhotoTables;
module.exports.serializePhoto = serializePhoto;
module.exports.serializeAlbum = serializeAlbum;
module.exports.compressUploadedFiles = compressUploadedFiles;
module.exports.verifyImageFiles = verifyImageFiles;
