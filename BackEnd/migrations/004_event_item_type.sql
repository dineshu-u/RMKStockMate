ALTER TABLE event_items
ADD COLUMN diet_type ENUM('veg', 'common', 'non_veg') NOT NULL DEFAULT 'common';
