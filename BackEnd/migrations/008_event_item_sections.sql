-- =====================================================================
-- RMKStockMate - Event Menu sections: extend the legacy diet_type ENUM
-- ---------------------------------------------------------------------
-- Context: the live section of a meal item is its `type` inside the
-- events.meal_details JSON (no ENUM involved), so this script is not
-- required for the Event Menu layout to work. The event_items catalogue
-- still carries the legacy diet_type ENUM from 004_event_item_type.sql;
-- widening it to the full canonical section set
-- (Sweets / Non-Veg / Veg / Common / Desserts) keeps the column
-- consistent with the values the application now stores.
--
-- Safety: MODIFY COLUMN with a strict superset of the existing values
-- (same spelling/order for the original three, new values appended).
-- Existing rows are untouched, NULL/default behaviour is unchanged,
-- and running the script twice is a no-op. It does not read or write
-- the inventory tables or any historical events rows.
--
-- Run with:  mysql -u <user> -p < 008_event_item_sections.sql
-- =====================================================================

USE food;

ALTER TABLE event_items
  MODIFY COLUMN diet_type ENUM('veg', 'common', 'non_veg', 'sweets', 'desserts')
  NOT NULL DEFAULT 'common';
