-- =====================================================================
-- RMKStockMate - 30-day Recently Deleted (Trash) / soft-delete tracking
-- ---------------------------------------------------------------------
-- Every destructive delete in Purchase, Dispatch, View Event and the
-- Gallery (Albums + Photos) is now a soft delete: the row stays in its
-- table with deleted_at = NOW() for 30 days, can be restored from the
-- Recently Deleted pages (stock is reversed for purchase/dispatch,
-- photo files stay on disk), and is permanently removed after 30 days
-- by the backend purge (BackEnd/utils/trash.js).
--
-- Safety: this script only ADDS a nullable deleted_at column plus an
-- index on it to each table. No existing row is altered or deleted --
-- every current record keeps deleted_at = NULL, so it stays visible in
-- all normal lists/reports (which now filter WHERE deleted_at IS NULL).
-- The backend also adds the columns/indexes on startup
-- (ensureSoftDeleteColumns in BackEnd/utils/trash.js, mirroring the
-- saved_emails / meal_types / photo_tables startup pattern), so a
-- database works even before this file is run; if the columns already
-- exist, skip the failing ALTER for that table.
--
-- Run with:  mysql -u <user> -p < 013_soft_delete_trash.sql
-- =====================================================================

USE food;

-- Purchase entries (recent history + all purchase-based reports/graphs)
ALTER TABLE purchase
  ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL,
  ADD INDEX idx_purchase_deleted_at (deleted_at);

-- Dispatch entries (the table is named dispatch1)
ALTER TABLE dispatch1
  ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL,
  ADD INDEX idx_dispatch1_deleted_at (deleted_at);

-- Event menus (View Event)
ALTER TABLE events
  ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL,
  ADD INDEX idx_events_deleted_at (deleted_at);

-- Standalone gallery albums
ALTER TABLE photo_albums
  ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL,
  ADD INDEX idx_photo_albums_deleted_at (deleted_at);

-- Gallery photos (both event photos and album photos)
ALTER TABLE event_photos
  ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL,
  ADD INDEX idx_event_photos_deleted_at (deleted_at);
