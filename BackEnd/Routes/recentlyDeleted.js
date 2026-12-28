const express = require('express');
const db = require('../db');
const {
  validateTrashType,
  ensureSoftDeleteColumns,
  getTrashCounts,
  restoreTrashRecord,
  permanentlyDeleteTrashRecord,
  emptyTrashSection,
  withDaysLeft,
} = require('../utils/trash');
const { parseValidityExpiryDate, formatISODate } = require('../utils/vendorExpiry');

// ---------------------------------------------------------------------
// Recently Deleted (Trash) API, mounted at /recently-deleted behind
// requireAuth in server.js:
//
//   GET    /recently-deleted/counts                 -> { purchase, dispatch, events, gallery, vendors }
//   GET    /recently-deleted/:type                  -> soft-deleted rows (deleted_at DESC, daysLeft)
//   POST   /recently-deleted/:type/:id/restore      -> restore (+ reverse stock for purchase/dispatch)
//   DELETE /recently-deleted/:type/:id/permanent    -> permanent delete (+ unlink gallery files)
//   DELETE /recently-deleted/:type/empty            -> permanent delete of the whole section
//
// :type is purchase | dispatch | events | gallery | vendors. Gallery items are
// albums or photos; pass ?kind=album|photo (the UI always does) to say
// which -- album and photo ids share no sequence, so an id alone can
// be ambiguous. Stock reversal / file unlinking lives in utils/trash.js.
// ---------------------------------------------------------------------
const router = express.Router();

function sendError(res, err, fallbackMessage) {
  const status = err.statusCode || 500;
  if (status >= 500) console.error('[recently-deleted]', err);
  return res.status(status).json({ message: err.message || fallbackMessage });
}

function hostOf(req) {
  return typeof req.get === 'function' ? req.get('host') : null;
}

function serializeGalleryRow(row, req) {
  const host = hostOf(req);
  const daysLeft = withDaysLeft(row).daysLeft;
  if (row.kind === 'album') {
    const cover = row.cover_filename ? `/uploads/event-photos/${row.cover_filename}` : null;
    return {
      ...row,
      photo_count: Number(row.photo_count || 0),
      cover_photo_url: cover,
      cover_photo_absolute_url: cover && host ? `${req.protocol}://${host}${cover}` : cover,
      daysLeft,
    };
  }
  const filename = row.filename || row.cover_filename || null;
  const url = filename ? `/uploads/event-photos/${filename}` : null;
  return {
    ...row,
    filename,
    url,
    absoluteUrl: url && host ? `${req.protocol}://${host}${url}` : url,
    daysLeft,
  };
}

// GET /recently-deleted/counts (must stay above GET /:type)
router.get('/counts', async (req, res) => {
  try {
    const counts = await getTrashCounts();
    return res.status(200).json(counts);
  } catch (err) {
    return sendError(res, err, 'Failed to fetch Recently Deleted counts.');
  }
});

// GET /recently-deleted/:type
router.get('/:type', async (req, res) => {
  const type = validateTrashType(req.params.type);
  if (!type) return res.status(400).json({ message: `Unknown trash type "${req.params.type}".` });
  try {
    await ensureSoftDeleteColumns();

    if (type === 'purchase') {
      const [rows] = await db.promise().query(
        `SELECT id, item, category, quantity, amountkg, amount,
                DATE_FORMAT(date, '%Y-%m-%d') AS date, deleted_at
         FROM purchase WHERE deleted_at IS NOT NULL
         ORDER BY deleted_at DESC, id DESC`
      );
      return res.status(200).json(rows.map((row) => withDaysLeft(row)));
    }

    if (type === 'dispatch') {
      const [rows] = await db.promise().query(
        `SELECT id, item, RMK, RMD, RMKCET, RMKSCHOOL,
                (COALESCE(RMK,0) + COALESCE(RMD,0) + COALESCE(RMKCET,0) + COALESCE(RMKSCHOOL,0)) AS quantity,
                category, DATE_FORMAT(date, '%Y-%m-%d') AS date, deleted_at
         FROM dispatch1 WHERE deleted_at IS NOT NULL
         ORDER BY deleted_at DESC, id DESC`
      );
      return res.status(200).json(rows.map((row) => withDaysLeft(row)));
    }

    if (type === 'events') {
      const [rows] = await db.promise().query(
        `SELECT id, event_name, institution,
                DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, day, no_of_people, deleted_at
         FROM events WHERE deleted_at IS NOT NULL
         ORDER BY deleted_at DESC, id DESC`
      );
      return res.status(200).json(rows.map((row) => withDaysLeft(row)));
    }

    if (type === 'vendors') {
      // SELECT * so a phone/contact column (when present in a given
      // install) flows through; expiryDate is the licence end date
      // computed from the free-text validity range.
      const [rows] = await db.promise().query(
        `SELECT * FROM vendors WHERE deleted_at IS NOT NULL
         ORDER BY deleted_at DESC, id DESC`
      );
      return res.status(200).json(
        rows.map((row) => {
          const expiry = parseValidityExpiryDate(row.validity);
          return {
            ...withDaysLeft(row),
            expiryDate: expiry ? formatISODate(expiry) : null,
          };
        })
      );
    }

    // gallery: deleted albums (standing in for the photos deleted with
    // them) + standalone deleted photos, newest deletion first.
    const [rows] = await db.promise().query(
      `SELECT * FROM (
         SELECT a.id, 'album' AS kind, a.title, a.title AS name,
                DATE_FORMAT(a.album_date, '%Y-%m-%d') AS album_date,
                a.description, a.created_at, a.deleted_at,
                (SELECT COUNT(*) FROM event_photos p WHERE p.album_id = a.id) AS photo_count,
                (SELECT p.filename FROM event_photos p WHERE p.album_id = a.id
                  ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS cover_filename
         FROM photo_albums a
         WHERE a.deleted_at IS NOT NULL
         UNION ALL
         SELECT p.id, 'photo' AS kind, p.original_name AS title, p.original_name AS name,
                NULL AS album_date, p.caption AS description, p.created_at, p.deleted_at,
                NULL AS photo_count, p.filename AS cover_filename
         FROM event_photos p
         WHERE p.deleted_at IS NOT NULL
           AND (p.album_id IS NULL OR NOT EXISTS (
             SELECT 1 FROM photo_albums a2 WHERE a2.id = p.album_id AND a2.deleted_at IS NOT NULL))
       ) AS trash_gallery
       ORDER BY deleted_at DESC`
    );
    return res.status(200).json(rows.map((row) => serializeGalleryRow(row, req)));
  } catch (err) {
    return sendError(res, err, 'Failed to fetch Recently Deleted items.');
  }
});

// POST /recently-deleted/:type/:id/restore?kind=album|photo (gallery)
router.post('/:type/:id/restore', async (req, res) => {
  try {
    const kind = req.query.kind || req.body?.kind;
    const restored = await restoreTrashRecord(req.params.type, req.params.id, { kind });
    return res.status(200).json({ message: 'Restored successfully.', ...restored });
  } catch (err) {
    return sendError(res, err, 'Failed to restore item.');
  }
});

// DELETE /recently-deleted/:type/:id/permanent?kind=album|photo (gallery)
router.delete('/:type/:id/permanent', async (req, res) => {
  try {
    const kind = req.query.kind || req.body?.kind;
    const deleted = await permanentlyDeleteTrashRecord(req.params.type, req.params.id, { kind });
    return res.status(200).json({ message: 'Deleted permanently.', ...deleted });
  } catch (err) {
    return sendError(res, err, 'Failed to delete item permanently.');
  }
});

// DELETE /recently-deleted/:type/empty
router.delete('/:type/empty', async (req, res) => {
  try {
    const result = await emptyTrashSection(req.params.type);
    return res.status(200).json({ message: 'Recently Deleted section emptied.', ...result });
  } catch (err) {
    return sendError(res, err, 'Failed to empty Recently Deleted section.');
  }
});

module.exports = router;
