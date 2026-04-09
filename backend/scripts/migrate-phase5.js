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

async function migrate() {
  console.log('Migrating Phase 5 (Reports & Admin)...');

  // tasker_reports table
  await queryAsync(`
    CREATE TABLE IF NOT EXISTS tasker_reports (
      id INT AUTO_INCREMENT PRIMARY KEY,
      job_id INT NOT NULL,
      reporter_id INT NOT NULL,
      reported_user_id INT NOT NULL,
      reason VARCHAR(255) NOT NULL,
      details TEXT,
      status ENUM('PENDING','UNDER_REVIEW','RESOLVED','DISMISSED') NOT NULL DEFAULT 'PENDING',
      admin_notes TEXT,
      resolved_at DATETIME DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (job_id) REFERENCES jobs(id),
      FOREIGN KEY (reporter_id) REFERENCES users(id),
      FOREIGN KEY (reported_user_id) REFERENCES users(id)
    )
  `);
  console.log('  ✓ tasker_reports table ready');

  // Add suspended column to users if missing
  try {
    await queryAsync(`ALTER TABLE users ADD COLUMN suspended TINYINT(1) DEFAULT 0`);
    console.log('  ✓ users.suspended column added');
  } catch (err) {
    if (err.code === 'ER_DUP_FIELDNAME') {
      console.log('  · users.suspended already exists');
    } else {
      throw err;
    }
  }

  // Ensure an ADMIN user exists (login: admin@tradeconnect.local / admin123)
  // First ensure the role ENUM supports ADMIN
  try {
    await queryAsync(`ALTER TABLE users MODIFY COLUMN role ENUM('CUSTOMER','TASKER','USER','ADMIN') NOT NULL DEFAULT 'CUSTOMER'`);
    console.log('  ✓ users.role ENUM updated to include ADMIN');
  } catch (err) {
    console.log('  · role ENUM already includes ADMIN or could not update:', err.message);
  }

  const bcrypt = require('bcrypt');
  const existing = await queryAsync(`SELECT id FROM users WHERE email = 'admin@tradeconnect.local' LIMIT 1`);
  if (!existing.length) {
    const hash = await bcrypt.hash('admin123', 10);
    await queryAsync(
      `INSERT INTO users (full_name, email, password, role) VALUES ('Admin', 'admin@tradeconnect.local', ?, 'ADMIN')`,
      [hash]
    );
    console.log('  ✓ Admin user created: admin@tradeconnect.local / admin123');
  } else {
    // Ensure their role is ADMIN
    await queryAsync(`UPDATE users SET role = 'ADMIN' WHERE email = 'admin@tradeconnect.local'`);
    console.log('  · Admin user already exists, role updated to ADMIN');
  }

  console.log('Phase 5 migration completed successfully.');
  process.exit(0);
}

migrate().catch(err => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
