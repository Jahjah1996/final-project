-- =============================================================
-- TradeConnect canonical schema
-- =============================================================
-- Fresh setup:
--   mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS tradeconnect;"
--   mysql -u root -p tradeconnect < schema.sql
--
-- This file mirrors the tables and columns currently used by the app:
-- users, jobs, tools, conversations, messages, job_applications,
-- categories, tasker_profiles, tasker_categories, notifications, job_reviews
-- =============================================================

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('CUSTOMER', 'TASKER', 'USER') NOT NULL DEFAULT 'CUSTOMER',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email)
);

CREATE TABLE IF NOT EXISTS jobs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  budget DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  location VARCHAR(200) NULL,
  preferred_date DATE NULL,
  preferred_time_window ENUM('ANYTIME', 'MORNING', 'AFTERNOON', 'EVENING') NOT NULL DEFAULT 'ANYTIME',
  status ENUM('OPEN', 'IN_PROGRESS', 'COMPLETED') NULL DEFAULT 'OPEN',
  owner_id INT NOT NULL,
  assigned_tasker_id INT NULL,
  hired_at TIMESTAMP NULL,
  accepted_at TIMESTAMP NULL,
  completed_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_jobs_owner (owner_id),
  KEY idx_jobs_status (status),
  KEY idx_jobs_created_at (created_at),
  KEY idx_jobs_assigned_tasker (assigned_tasker_id),
  CONSTRAINT fk_jobs_owner
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_jobs_assigned_tasker
    FOREIGN KEY (assigned_tasker_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS tools (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  type ENUM('RENT', 'SALE') NOT NULL,
  owner_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_tools_owner (owner_id),
  KEY idx_tools_type (type),
  KEY idx_tools_created_at (created_at),
  CONSTRAINT fk_tools_owner
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS conversations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_id INT NULL,
  tool_id INT NULL,
  buyer_id INT NOT NULL,
  seller_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_conversations_buyer (buyer_id),
  KEY idx_conversations_seller (seller_id),
  KEY idx_conversations_job (job_id),
  KEY idx_conversations_tool (tool_id),
  CONSTRAINT fk_conversations_job
    FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE SET NULL,
  CONSTRAINT fk_conversations_tool
    FOREIGN KEY (tool_id) REFERENCES tools(id) ON DELETE SET NULL,
  CONSTRAINT fk_conversations_buyer
    FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversations_seller
    FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT NOT NULL,
  sender_id INT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_messages_conversation_created (conversation_id, created_at),
  CONSTRAINT fk_messages_conversation
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_messages_sender
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS job_applications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_id INT NOT NULL,
  tasker_id INT NOT NULL,
  message TEXT NULL,
  status ENUM('APPLIED', 'WITHDRAWN', 'REJECTED', 'HIRED') NOT NULL DEFAULT 'APPLIED',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_job_applications_job_tasker (job_id, tasker_id),
  KEY idx_job_applications_job (job_id),
  KEY idx_job_applications_tasker (tasker_id),
  KEY idx_job_applications_status (status),
  CONSTRAINT fk_job_applications_job
    FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  CONSTRAINT fk_job_applications_tasker
    FOREIGN KEY (tasker_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  slug VARCHAR(120) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tasker_profiles (
  user_id INT PRIMARY KEY,
  bio TEXT NULL,
  hourly_rate DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  rating DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  completed_tasks INT NOT NULL DEFAULT 0,
  avatar_url VARCHAR(255) NULL,
  city VARCHAR(100) NULL,
  parish VARCHAR(100) NULL,
  service_radius_km INT NOT NULL DEFAULT 10,
  availability ENUM('WEEKDAYS', 'WEEKENDS', 'EVENINGS', 'FLEXIBLE') NOT NULL DEFAULT 'FLEXIBLE',
  availability_windows VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tasker_profiles_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tasker_categories (
  tasker_id INT NOT NULL,
  category_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tasker_id, category_id),
  KEY idx_tasker_categories_category (category_id),
  CONSTRAINT fk_tasker_categories_tasker
    FOREIGN KEY (tasker_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_tasker_categories_category
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body TEXT NULL,
  link VARCHAR(255) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notifications_user_read (user_id, is_read),
  CONSTRAINT fk_notifications_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS job_reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_id INT NOT NULL,
  reviewer_id INT NOT NULL,
  tasker_id INT NOT NULL,
  rating TINYINT NOT NULL,
  comment TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_job_reviews_job (job_id),
  KEY idx_job_reviews_tasker (tasker_id),
  CONSTRAINT fk_review_job
    FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_reviewer
    FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_tasker
    FOREIGN KEY (tasker_id) REFERENCES users(id) ON DELETE CASCADE
);
