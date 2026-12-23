-- =====================================================================
-- RMKStockMate - Event item diet_type: canonical section ENUM + backfill
-- ---------------------------------------------------------------------
-- Prerequisites: 003_event_items.sql (table) and 004_event_item_type.sql
-- (diet_type column). 008 widened the ENUM with plural spellings
-- ('sweets'/'desserts'); this migration settles on the canonical values
-- used by the app: 'sweet', 'non_veg', 'veg', 'common', 'dessert'.
--
-- Steps (safe on databases that have or have not run 008):
--   1. Widen the ENUM to a superset so plural values can be rewritten.
--   2. Rewrite plural legacy values to their canonical spelling.
--   3. Categorize the known catalogue rows by id:
--        sweet:   1, 28, 35, 38, 39, 40
--        non_veg: 10, 11, 12, 13, 24
--        veg:     14, 15, 17
--        dessert: 23, 31, 37
--      Every remaining row stays/becomes 'common'.
--   4. Narrow the ENUM to the canonical five values.
--
-- Existing rows other than the diet_type classifications above are
-- untouched; no inventory tables or historical events rows are read or
-- written. Re-running is a no-op (the UPDATEs are idempotent and the
-- final ENUM matches step 4 exactly).
--
-- Run with:  mysql -u <user> -p < 009_event_item_diet_type_sections.sql
-- =====================================================================

USE food;

-- 1. Superset ENUM (only adds values; existing rows unaffected)
ALTER TABLE event_items
  MODIFY COLUMN diet_type ENUM('veg', 'common', 'non_veg', 'sweets', 'desserts', 'sweet', 'dessert')
  NOT NULL DEFAULT 'common';

-- 2. Canonicalize plural spellings from 008 (if it was applied)
UPDATE event_items SET diet_type = 'sweet' WHERE diet_type = 'sweets';
UPDATE event_items SET diet_type = 'dessert' WHERE diet_type = 'desserts';

-- 3. Categorize known catalogue rows by id; everything else is common
UPDATE event_items SET diet_type = 'sweet'   WHERE id IN (1, 28, 35, 38, 39, 40);
UPDATE event_items SET diet_type = 'non_veg' WHERE id IN (10, 11, 12, 13, 24);
UPDATE event_items SET diet_type = 'veg'     WHERE id IN (14, 15, 17);
UPDATE event_items SET diet_type = 'dessert' WHERE id IN (23, 31, 37);
UPDATE event_items SET diet_type = 'common'
  WHERE id NOT IN (1, 28, 35, 38, 39, 40, 10, 11, 12, 13, 24, 14, 15, 17, 23, 31, 37);

-- 4. Final canonical ENUM
ALTER TABLE event_items
  MODIFY COLUMN diet_type ENUM('sweet', 'non_veg', 'veg', 'common', 'dessert')
  NOT NULL DEFAULT 'common';
