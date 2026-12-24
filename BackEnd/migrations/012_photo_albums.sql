-- =====================================================================
-- RMKStockMate - Standalone photo albums
-- ---------------------------------------------------------------------
-- Staff can now create albums with any name and upload photos without an
-- Event Menu record. A photo belongs to an event (existing 011 rows,
-- event_id set, album_id NULL) or to a standalone album (album_id set,
-- event_id NULL) — never to both, and existing rows are untouched.
--
-- Safety: photo_albums is CREATE TABLE IF NOT EXISTS; the event_photos
-- changes only widen event_id to NULL and add a nullable indexed
-- album_id column, so every existing event photo row stays valid. The
-- backend also ensures all of this on startup (Routes/eventPhotos.js,
-- including the column widening via information_schema checks), so a
-- database works even before this file is run.
--
-- Run with:  mysql -u <user> -p < 012_photo_albums.sql
-- =====================================================================

USE food;

CREATE TABLE IF NOT EXISTS photo_albums (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(150) NOT NULL,
  album_date DATE NULL,
  description VARCHAR(255) NULL,
  created_by VARCHAR(100) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE event_photos
  ADD COLUMN album_id INT NULL,
  ADD INDEX idx_event_photos_album (album_id),
  MODIFY COLUMN event_id INT NULL;
