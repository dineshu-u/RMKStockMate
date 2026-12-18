-- Saved recipient email addresses for report emails (Send Email / Residential mail).
-- Safe to run multiple times. The backend route also runs this CREATE TABLE
-- IF NOT EXISTS on startup (see BackEnd/Routes/Emails.js), so this file is
-- mainly documentation / manual setup.
CREATE TABLE IF NOT EXISTS saved_emails (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  label VARCHAR(100) DEFAULT '',
  category ENUM('general', 'residential', 'all') DEFAULT 'all',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
