const fs = require('fs');
const path = require('path');
const { parsePositiveIntId } = require('./eventPhotos');

// Lazily require the shared connection so importing the pure helpers
// (daysLeftFor, validateTrashType, unlinkPhotoFile) never opens a
// MySQL connection -- only actual DB operations call getDb().
let cachedDb = null;
function getDb() {
  if (!cachedDb) cachedDb = require('../db');
  return cachedDb;
}

// ---------------------------------------------------------------------
// 30-day Recently Deleted (Trash) core helpers.
//
// Deletes in Purchase, Dispatch, View Event, the Gallery and Vendors
// are soft deletes: the row's deleted_at is set to NOW() and the row disappears
// from every normal screen/report (all normal queries filter
// `deleted_at IS NULL`). The row can be restored within 30 days from
// /recently-deleted (Routes/recentlyDeleted.js); after 30 days
// purgeExpiredTrash() removes it permanently (and unlinks gallery
// photo files from disk).
//
// Stock rules (Purchase = table `purchase`, Dispatch = `dispatch1`,
// live stock in `current`):
//   soft-delete  -> same stock adjustment as the old hard delete
//   restore      -> the exact reverse adjustment (transactional)
//   permanent    -> row removal only, NO second stock adjustment
// ---------------------------------------------------------------------

const TRASH_RETENTION_DAYS = 30;
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'event-photos');

const SOFT_DELETE_TABLES = ['purchase', 'dispatch1', 'events', 'photo_albums', 'event_photos', 'vendors'];

const TABLE_BY_TYPE = {
  purchase: 'purchase',
  dispatch: 'dispatch1',
  events: 'events',
  vendors: 'vendors',
  // gallery spans photo_albums + event_photos and is handled specially.
};

function trashError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function validateTrashType(type) {
  const key = String(type || '').trim().toLowerCase();
  return TRASH_TABLES_SET.has(key) ? key : null;
}
const TRASH_TYPES = ['purchase', 'dispatch', 'events', 'gallery', 'vendors'];
const TRASH_TABLES_SET = new Set(TRASH_TYPES);

// Whole days left before a soft-deleted row is permanently purged:
// 30 on the day it was deleted, counting down to 0 at expiry.
function daysLeftFor(deletedAt, now = new Date()) {
  if (!deletedAt) return TRASH_RETENTION_DAYS;
  const deletedMs = new Date(deletedAt).getTime();
  if (!Number.isFinite(deletedMs)) return 0;
  const expiryMs = deletedMs + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const days = Math.ceil((expiryMs - new Date(now).getTime()) / (24 * 60 * 60 * 1000));
  return Math.min(TRASH_RETENTION_DAYS, Math.max(0, days));
}

function withDaysLeft(row, now = new Date()) {
  return { ...row, daysLeft: daysLeftFor(row.deleted_at, now) };
}

// ---------------------------------------------------------------------
// Schema: make sure every soft-deletable table has deleted_at + index
// (migration 013 adds them in SQL; this startup check mirrors the
// saved_emails / meal_types pattern so a database works even before
// the migration is run). Idempotent via information_schema checks.
// ---------------------------------------------------------------------
let ensureColumnsPromise = null;
function ensureSoftDeleteColumns() {
  if (!ensureColumnsPromise) {
    ensureColumnsPromise = (async () => {
      for (const table of SOFT_DELETE_TABLES) {
        const [tables] = await getDb()
          .promise()
          .query(
            'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
            [table]
          );
        if (!tables.length) continue; // table not created yet (e.g. photo tables on a fresh DB)
        const [columns] = await getDb()
          .promise()
          .query(
            'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
            [table]
          );
        if (!columns.some((c) => c.COLUMN_NAME === 'deleted_at')) {
          await getDb()
            .promise()
            .query(`ALTER TABLE ${table} ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL`);
        }
        const indexName = `idx_${table}_deleted_at`;
        const [indexes] = await getDb()
          .promise()
          .query(
            `SELECT INDEX_NAME FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
            [table, indexName]
          );
        if (!indexes.length) {
          await getDb().promise().query(`ALTER TABLE ${table} ADD INDEX ${indexName} (deleted_at)`);
        }
      }
    })()
      .then(() => undefined)
      .catch((err) => {
        ensureColumnsPromise = null; // allow a later retry
        throw err;
      });
  }
  return ensureColumnsPromise;
}

// Best-effort photo file removal: a missing file (ENOENT) or any other
// unlink failure must never fail the surrounding delete/restore.
async function unlinkPhotoFile(filename, uploadDir = UPLOAD_DIR) {
  if (!filename) return;
  try {
    await fs.promises.unlink(path.join(uploadDir, path.basename(String(filename))));
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      console.error('[trash] Could not unlink photo file:', filename, err.message);
    }
  }
}

async function unlinkPhotoFiles(filenames, uploadDir = UPLOAD_DIR) {
  await Promise.allSettled((filenames || []).map((f) => unlinkPhotoFile(f, uploadDir)));
}

async function withTransaction(work) {
  const conn = getDb().promise();
  await conn.query('START TRANSACTION');
  try {
    const result = await work(conn);
    await conn.query('COMMIT');
    return result;
  } catch (err) {
    await conn.query('ROLLBACK').catch(() => {});
    throw err;
  }
}

// ---------------------------------------------------------------------
// Restore: reverse the stock adjustment (purchase/dispatch), or simply
// clear deleted_at (events/gallery). Gallery albums restore exactly
// the photos that were soft-deleted together with the album (same
// deleted_at timestamp); photos deleted individually beforehand stay
// deleted and reappear as standalone Gallery trash items.
// ---------------------------------------------------------------------
async function resolveGalleryKind(id, kind, conn) {
  const wanted = String(kind || '').trim().toLowerCase();
  if (wanted === 'album' || wanted === 'photo') return wanted;
  if (wanted) throw trashError(400, 'Gallery kind must be "album" or "photo".');
  const [albums] = await conn.query(
    'SELECT id FROM photo_albums WHERE id = ? AND deleted_at IS NOT NULL',
    [id]
  );
  const [photos] = await conn.query(
    'SELECT id FROM event_photos WHERE id = ? AND deleted_at IS NOT NULL',
    [id]
  );
  if (albums.length && photos.length) {
    throw trashError(400, 'An album and a photo share this id. Restore it from the Recently Deleted page so the kind is clear.');
  }
  if (albums.length) return 'album';
  if (photos.length) return 'photo';
  throw trashError(404, 'Gallery item not found in Recently Deleted.');
}

async function restoreTrashRecord(type, id, { kind } = {}) {
  const trashType = validateTrashType(type);
  if (!trashType) throw trashError(400, `Unknown trash type "${type}".`);
  const recordId = parsePositiveIntId(id);
  if (!recordId) throw trashError(400, 'Valid id is required.');

  return withTransaction(async (conn) => {
    if (trashType === 'purchase') {
      const [rows] = await conn.query(
        'SELECT * FROM purchase WHERE id = ? AND deleted_at IS NOT NULL FOR UPDATE',
        [recordId]
      );
      if (!rows.length) throw trashError(404, 'Purchase record not found in Recently Deleted.');
      const row = rows[0];
      const qty = Number(row.quantity || 0);
      // Reverse of the soft-delete subtraction: put the stock back.
      const [currentRows] = await conn.query(
        'SELECT id FROM current WHERE item = ? FOR UPDATE',
        [row.item]
      );
      if (currentRows.length) {
        await conn.query('UPDATE current SET quantity = quantity + ? WHERE item = ?', [qty, row.item]);
      } else {
        await conn.query('INSERT INTO current (item, category, quantity, date) VALUES (?, ?, ?, ?)', [
          row.item,
          row.category,
          qty,
          row.date,
        ]);
      }
      await conn.query('UPDATE purchase SET deleted_at = NULL WHERE id = ?', [recordId]);
      return { type: trashType, id: recordId };
    }

    if (trashType === 'dispatch') {
      const [rows] = await conn.query(
        'SELECT * FROM dispatch1 WHERE id = ? AND deleted_at IS NOT NULL FOR UPDATE',
        [recordId]
      );
      if (!rows.length) throw trashError(404, 'Dispatch record not found in Recently Deleted.');
      const row = rows[0];
      const qty =
        Number(row.RMK || 0) + Number(row.RMD || 0) + Number(row.RMKCET || 0) + Number(row.RMKSCHOOL || 0);
      // Reverse of the soft-delete refund: take the stock back out.
      const [upd] = await conn.query(
        'UPDATE current SET quantity = quantity - ? WHERE item = ? AND quantity >= ?',
        [qty, row.item, qty]
      );
      if (upd.affectedRows === 0) {
        throw trashError(400, 'Cannot restore dispatch: stock already used. Restore or adjust stock first.');
      }
      await conn.query('UPDATE dispatch1 SET deleted_at = NULL WHERE id = ?', [recordId]);
      return { type: trashType, id: recordId };
    }

    if (trashType === 'events') {
      const [result] = await conn.query(
        'UPDATE events SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL',
        [recordId]
      );
      if (!result.affectedRows) throw trashError(404, 'Event not found in Recently Deleted.');
      return { type: trashType, id: recordId };
    }

    if (trashType === 'vendors') {
      const [result] = await conn.query(
        'UPDATE vendors SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL',
        [recordId]
      );
      if (!result.affectedRows) throw trashError(404, 'Vendor not found in Recently Deleted.');
      return { type: trashType, id: recordId };
    }

    // gallery
    const resolvedKind = await resolveGalleryKind(recordId, kind, conn);
    if (resolvedKind === 'album') {
      const [rows] = await conn.query(
        'SELECT deleted_at FROM photo_albums WHERE id = ? AND deleted_at IS NOT NULL FOR UPDATE',
        [recordId]
      );
      if (!rows.length) throw trashError(404, 'Album not found in Recently Deleted.');
      // Only the photos deleted together with this album (same timestamp).
      await conn.query(
        'UPDATE event_photos SET deleted_at = NULL WHERE album_id = ? AND deleted_at = ?',
        [recordId, rows[0].deleted_at]
      );
      await conn.query('UPDATE photo_albums SET deleted_at = NULL WHERE id = ?', [recordId]);
    } else {
      const [result] = await conn.query(
        'UPDATE event_photos SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL',
        [recordId]
      );
      if (!result.affectedRows) throw trashError(404, 'Photo not found in Recently Deleted.');
    }
    return { type: trashType, id: recordId, kind: resolvedKind };
  });
}

// Soft-delete an album together with its not-yet-deleted photos, all
// stamped with the album's deleted_at so a later album restore brings
// exactly those photos back. Used by the album DELETE endpoint.
async function softDeleteAlbum(albumId) {
  return withTransaction(async (conn) => {
    const [result] = await conn.query(
      'UPDATE photo_albums SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL',
      [albumId]
    );
    if (!result.affectedRows) throw trashError(404, 'Album not found.');
    const [rows] = await conn.query('SELECT deleted_at FROM photo_albums WHERE id = ?', [albumId]);
    const deletedAt = rows[0]?.deleted_at;
    await conn.query(
      'UPDATE event_photos SET deleted_at = ? WHERE album_id = ? AND deleted_at IS NULL',
      [deletedAt, albumId]
    );
    return deletedAt;
  });
}

// ---------------------------------------------------------------------
// Permanent delete: remove the (already soft-deleted) row(s) only.
// Stock is NOT adjusted again -- it was adjusted at soft-delete time.
// Gallery files are unlinked from disk after the rows are gone.
// ---------------------------------------------------------------------
async function permanentlyDeleteTrashRecord(type, id, { kind } = {}) {
  const trashType = validateTrashType(type);
  if (!trashType) throw trashError(400, `Unknown trash type "${type}".`);
  const recordId = parsePositiveIntId(id);
  if (!recordId) throw trashError(400, 'Valid id is required.');

  const filenames = [];
  const result = await withTransaction(async (conn) => {
    if (trashType === 'purchase') {
      const [del] = await conn.query('DELETE FROM purchase WHERE id = ? AND deleted_at IS NOT NULL', [recordId]);
      if (!del.affectedRows) throw trashError(404, 'Purchase record not found in Recently Deleted.');
      return { type: trashType, id: recordId };
    }
    if (trashType === 'dispatch') {
      const [del] = await conn.query('DELETE FROM dispatch1 WHERE id = ? AND deleted_at IS NOT NULL', [recordId]);
      if (!del.affectedRows) throw trashError(404, 'Dispatch record not found in Recently Deleted.');
      return { type: trashType, id: recordId };
    }
    if (trashType === 'events') {
      const [rows] = await conn.query('SELECT id FROM events WHERE id = ? AND deleted_at IS NOT NULL', [recordId]);
      if (!rows.length) throw trashError(404, 'Event not found in Recently Deleted.');
      const [photos] = await conn.query('SELECT filename FROM event_photos WHERE event_id = ?', [recordId]);
      filenames.push(...photos.map((p) => p.filename));
      await conn.query('DELETE FROM event_photos WHERE event_id = ?', [recordId]);
      await conn.query('DELETE FROM events WHERE id = ?', [recordId]);
      return { type: trashType, id: recordId };
    }
    if (trashType === 'vendors') {
      const [del] = await conn.query('DELETE FROM vendors WHERE id = ? AND deleted_at IS NOT NULL', [recordId]);
      if (!del.affectedRows) throw trashError(404, 'Vendor not found in Recently Deleted.');
      return { type: trashType, id: recordId };
    }
    // gallery
    const resolvedKind = await resolveGalleryKind(recordId, kind, conn);
    if (resolvedKind === 'album') {
      const [rows] = await conn.query(
        'SELECT id FROM photo_albums WHERE id = ? AND deleted_at IS NOT NULL',
        [recordId]
      );
      if (!rows.length) throw trashError(404, 'Album not found in Recently Deleted.');
      const [photos] = await conn.query('SELECT filename FROM event_photos WHERE album_id = ?', [recordId]);
      filenames.push(...photos.map((p) => p.filename));
      await conn.query('DELETE FROM event_photos WHERE album_id = ?', [recordId]);
      await conn.query('DELETE FROM photo_albums WHERE id = ?', [recordId]);
    } else {
      const [rows] = await conn.query(
        'SELECT filename FROM event_photos WHERE id = ? AND deleted_at IS NOT NULL',
        [recordId]
      );
      if (!rows.length) throw trashError(404, 'Photo not found in Recently Deleted.');
      filenames.push(rows[0].filename);
      await conn.query('DELETE FROM event_photos WHERE id = ?', [recordId]);
    }
    return { type: trashType, id: recordId, kind: resolvedKind };
  });

  await unlinkPhotoFiles(filenames);
  return result;
}

// Empty one trash section: permanently delete every soft-deleted row
// in it (and, for gallery/events, their photo files).
async function emptyTrashSection(type) {
  const trashType = validateTrashType(type);
  if (!trashType) throw trashError(400, `Unknown trash type "${type}".`);
  await ensureSoftDeleteColumns();

  if (trashType === 'purchase' || trashType === 'dispatch' || trashType === 'vendors') {
    const table = TABLE_BY_TYPE[trashType];
    const [del] = await getDb().promise().query(`DELETE FROM ${table} WHERE deleted_at IS NOT NULL`);
    return { type: trashType, deleted: del.affectedRows };
  }

  const filenames = [];
  const deleted = await withTransaction(async (conn) => {
    if (trashType === 'events') {
      const [photos] = await conn.query(
        `SELECT p.filename FROM event_photos p
         JOIN events e ON e.id = p.event_id WHERE e.deleted_at IS NOT NULL`
      );
      filenames.push(...photos.map((p) => p.filename));
      await conn.query(
        'DELETE FROM event_photos WHERE event_id IN (SELECT id FROM events WHERE deleted_at IS NOT NULL)'
      );
      const [del] = await conn.query('DELETE FROM events WHERE deleted_at IS NOT NULL');
      return del.affectedRows;
    }
    // gallery: albums (with all their photos) + standalone deleted photos
    const [photos] = await conn.query(
      `SELECT filename FROM event_photos
       WHERE deleted_at IS NOT NULL
          OR album_id IN (SELECT id FROM photo_albums WHERE deleted_at IS NOT NULL)`
    );
    filenames.push(...photos.map((p) => p.filename));
    await conn.query(
      'DELETE FROM event_photos WHERE album_id IN (SELECT id FROM photo_albums WHERE deleted_at IS NOT NULL)'
    );
    const [delPhotos] = await conn.query('DELETE FROM event_photos WHERE deleted_at IS NOT NULL');
    const [delAlbums] = await conn.query('DELETE FROM photo_albums WHERE deleted_at IS NOT NULL');
    return delPhotos.affectedRows + delAlbums.affectedRows;
  });

  await unlinkPhotoFiles(filenames);
  return { type: trashType, deleted };
}

// Counts for the Recently Deleted landing cards. Gallery = deleted
// albums + standalone deleted photos (photos deleted together with an
// album are represented by the album entry, not counted twice).
async function getTrashCounts() {
  await ensureSoftDeleteColumns();
  const query = async (sql) => {
    const [rows] = await getDb().promise().query(sql);
    return Number(rows[0]?.count || 0);
  };
  const [purchase, dispatch, events, vendors, galleryAlbums, galleryPhotos] = await Promise.all([
    query('SELECT COUNT(*) AS count FROM purchase WHERE deleted_at IS NOT NULL'),
    query('SELECT COUNT(*) AS count FROM dispatch1 WHERE deleted_at IS NOT NULL'),
    query('SELECT COUNT(*) AS count FROM events WHERE deleted_at IS NOT NULL'),
    query('SELECT COUNT(*) AS count FROM vendors WHERE deleted_at IS NOT NULL'),
    query('SELECT COUNT(*) AS count FROM photo_albums WHERE deleted_at IS NOT NULL'),
    query(
      `SELECT COUNT(*) AS count FROM event_photos p WHERE p.deleted_at IS NOT NULL
       AND (p.album_id IS NULL OR NOT EXISTS (
         SELECT 1 FROM photo_albums a WHERE a.id = p.album_id AND a.deleted_at IS NOT NULL))`
    ),
  ]);
  return { purchase, dispatch, events, vendors, gallery: galleryAlbums + galleryPhotos };
}

// ---------------------------------------------------------------------
// 30-day automatic purge: permanently delete every row soft-deleted
// more than 30 days ago (across all five sections) and unlink expired
// gallery photo files. Runs once on backend startup and every 24h.
// ---------------------------------------------------------------------
async function purgeExpiredTrash() {
  await ensureSoftDeleteColumns();
  const expired = 'deleted_at IS NOT NULL AND deleted_at < NOW() - INTERVAL 30 DAY';
  const expiredFor = (prefix) =>
    `${prefix}deleted_at IS NOT NULL AND ${prefix}deleted_at < NOW() - INTERVAL 30 DAY`;
  const summary = { purchase: 0, dispatch: 0, events: 0, vendors: 0, galleryPhotos: 0, galleryAlbums: 0 };
  const filenames = [];

  await withTransaction(async (conn) => {
    const [p] = await conn.query(`DELETE FROM purchase WHERE ${expired}`);
    summary.purchase = p.affectedRows;
    const [d] = await conn.query(`DELETE FROM dispatch1 WHERE ${expired}`);
    summary.dispatch = d.affectedRows;
    const [v] = await conn.query(`DELETE FROM vendors WHERE ${expired}`);
    summary.vendors = v.affectedRows;

    // Expired events: their photos (files included) go with them.
    const [eventPhotos] = await conn.query(
      `SELECT p.filename FROM event_photos p JOIN events e ON e.id = p.event_id WHERE ${expiredFor('e.')}`
    );
    filenames.push(...eventPhotos.map((row) => row.filename));
    await conn.query(`DELETE FROM event_photos WHERE event_id IN (SELECT id FROM events WHERE ${expired})`);
    const [e] = await conn.query(`DELETE FROM events WHERE ${expired}`);
    summary.events = e.affectedRows;

    // Expired gallery photos (standalone + album photos deleted with albums).
    const [photos] = await conn.query(`SELECT filename FROM event_photos WHERE ${expired}`);
    filenames.push(...photos.map((row) => row.filename));
    const [delExpiredPhotos] = await conn.query(`DELETE FROM event_photos WHERE ${expired}`);
    summary.galleryPhotos = delExpiredPhotos.affectedRows;

    // Expired albums: remove any remaining photos of theirs + files.
    const [albumPhotos] = await conn.query(
      `SELECT p.filename FROM event_photos p JOIN photo_albums a ON a.id = p.album_id WHERE ${expiredFor('a.')}`
    );
    filenames.push(...albumPhotos.map((row) => row.filename));
    await conn.query(
      `DELETE FROM event_photos WHERE album_id IN (SELECT id FROM photo_albums WHERE ${expired})`
    );
    const [delAlbums] = await conn.query(`DELETE FROM photo_albums WHERE ${expired}`);
    summary.galleryAlbums = delAlbums.affectedRows;
  });

  await unlinkPhotoFiles(filenames);
  const total =
    summary.purchase + summary.dispatch + summary.events + summary.vendors + summary.galleryPhotos + summary.galleryAlbums;
  if (total > 0) {
    console.log('[trash] Purged expired Recently Deleted items:', summary);
  }
  return summary;
}

let cleanupTimer = null;
function startTrashCleanup() {
  if (cleanupTimer) return cleanupTimer;
  const run = () => {
    purgeExpiredTrash().catch((err) => console.error('[trash] Cleanup purge failed:', err.message));
  };
  run(); // once on backend startup
  cleanupTimer = setInterval(run, 24 * 60 * 60 * 1000); // then every 24 hours
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();
  return cleanupTimer;
}

module.exports = {
  TRASH_RETENTION_DAYS,
  TRASH_TYPES,
  SOFT_DELETE_TABLES,
  TABLE_BY_TYPE,
  UPLOAD_DIR,
  trashError,
  validateTrashType,
  daysLeftFor,
  withDaysLeft,
  ensureSoftDeleteColumns,
  unlinkPhotoFile,
  unlinkPhotoFiles,
  resolveGalleryKind,
  restoreTrashRecord,
  softDeleteAlbum,
  permanentlyDeleteTrashRecord,
  emptyTrashSection,
  getTrashCounts,
  purgeExpiredTrash,
  startTrashCleanup,
};
