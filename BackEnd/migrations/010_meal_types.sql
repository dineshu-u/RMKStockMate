-- =====================================================================
-- RMKStockMate - Custom meal types (lookup table)
-- ---------------------------------------------------------------------
-- Context: a meal's type is stored per item... per meal inside the
-- events.meal_details JSON (`mealType`), NOT in an ENUM column, so no
-- existing column needs altering to VARCHAR for custom names to save.
-- What was missing is a durable list of the names themselves: this
-- lookup table is that list, seeded with the types the app already
-- uses (in their current display order). The Add Event form loads it
-- from GET /event/meal-types and can add new rows via POST.
--
-- Safety: CREATE TABLE IF NOT EXISTS + INSERT IGNORE seeds only.
-- Existing events, event_items and inventory tables are untouched,
-- and running the script twice is a no-op. The backend also creates
-- the table/seed rows on startup (Routes/event.js), mirroring
-- saved_emails, so a fresh database works without running this file.
--
-- Run with:  mysql -u <user> -p < 010_meal_types.sql
-- =====================================================================

USE food;

CREATE TABLE IF NOT EXISTS meal_types (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(100) NOT NULL UNIQUE,
  sort_order INT DEFAULT 99,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO meal_types (name, sort_order) VALUES
  ('Breakfast', 1),
  ('Lunch', 2),
  ('Dinner', 3),
  ('Snacks', 4),
  ('Beverages', 5);
