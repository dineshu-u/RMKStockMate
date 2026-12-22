CREATE TABLE IF NOT EXISTS form_drafts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_key VARCHAR(100) NOT NULL,
  form_type ENUM('purchase', 'dispatch', 'add_event') NOT NULL,
  payload LONGTEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_user_form (user_key, form_type)
);
