-- =====================================================================
-- RMKStockMate - Event photos (gallery)
-- ---------------------------------------------------------------------
-- Photos uploaded for an event from the Event Detail gallery. The image
-- bytes live on disk under BackEnd/uploads/event-photos/ and are served
-- statically at /uploads/event-photos/<filename>; this table only holds
-- the metadata (stored filename, original name, mime, size, caption).
--
-- Safety: CREATE TABLE IF NOT EXISTS only. No existing table (events,
-- event_items, inventory, ...) is read, altered or dropped, and running
-- the script twice is a no-op. The backend also creates the table on
-- startup (Routes/eventPhotos.js), mirroring saved_emails / meal_types,
-- so a fresh database works without running this file.
--
-- Run with:  mysql -u <user> -p < 011_event_photos.sql
-- =====================================================================

USE food;

CREATE TABLE IF NOT EXISTS event_photos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  event_id INT NOT NULL,
  filename VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT NOT NULL,
  caption VARCHAR(255) NULL,
  uploaded_by VARCHAR(100) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_event_photos_event (event_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
