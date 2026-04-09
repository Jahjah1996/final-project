require('dotenv').config();

const db = require('../db');

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

async function run() {
  try {
    await queryAsync(`
      CREATE TABLE IF NOT EXISTS categories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL UNIQUE,
        slug VARCHAR(120) NOT NULL UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await queryAsync(`
      CREATE TABLE IF NOT EXISTS tasker_profiles (
        user_id INT PRIMARY KEY,
        bio TEXT NULL,
        hourly_rate DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        rating DECIMAL(3,2) NOT NULL DEFAULT 0.00,
        completed_tasks INT NOT NULL DEFAULT 0,
        avatar_url VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_tasker_profiles_user
          FOREIGN KEY (user_id) REFERENCES users(id)
          ON DELETE CASCADE
      )
    `);

    await queryAsync(`
      CREATE TABLE IF NOT EXISTS tasker_categories (
        tasker_id INT NOT NULL,
        category_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tasker_id, category_id),
        CONSTRAINT fk_tasker_categories_tasker
          FOREIGN KEY (tasker_id) REFERENCES users(id)
          ON DELETE CASCADE,
        CONSTRAINT fk_tasker_categories_category
          FOREIGN KEY (category_id) REFERENCES categories(id)
          ON DELETE CASCADE
      )
    `);

    const existingIndexes = await queryAsync(`SHOW INDEX FROM tasker_categories`);
    const hasCategoryIndex = existingIndexes.some(
      (idx) => idx.Key_name === 'idx_tasker_categories_category'
    );

    if (!hasCategoryIndex) {
      await queryAsync(`
        CREATE INDEX idx_tasker_categories_category
        ON tasker_categories (category_id)
      `);
    }

    console.log('Tasker schema migration completed.');
    db.end();
  } catch (err) {
    console.error('Tasker schema migration failed:', err.message);
    db.end();
    process.exitCode = 1;
  }
}

run();
