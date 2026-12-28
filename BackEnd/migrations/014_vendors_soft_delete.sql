-- =====================================================================
-- RMKStockMate - Vendors join the 30-day Recently Deleted (Trash)
-- ---------------------------------------------------------------------
-- Vendor deletes are now soft deletes (migration 013 system): the row
-- stays in `vendors` with deleted_at = NOW() for 30 days, disappears
-- from the Vendor Details page, the Vendor Expiry Alert and vendor
-- reports (all now filter WHERE deleted_at IS NULL), can be restored
-- from Recently Deleted (Undo toast / Vendors section), and is
-- permanently removed after 30 days by the backend purge.
--
-- Safety: this script only ADDS a nullable deleted_at column plus an
-- index on it. No existing vendor row is altered or deleted -- every
-- current vendor keeps deleted_at = NULL. The backend also adds the
-- column/index on startup (ensureSoftDeleteColumns in
-- BackEnd/utils/trash.js), so a database works even before this file
-- is run; if the column already exists, skip the failing ALTER.
--
-- Run with:  mysql -u <user> -p < 014_vendors_soft_delete.sql
-- =====================================================================

USE food;

ALTER TABLE vendors
  ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL,
  ADD INDEX idx_vendors_deleted_at (deleted_at);
