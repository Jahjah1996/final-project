require('dotenv').config();
const db = require('../db');

async function migratePhase3() {
  console.log('Migrating Phase 3 (Payments)...');
  
  const tables = [
    `
      CREATE TABLE IF NOT EXISTS payments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        job_id INT NOT NULL,
        amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        status ENUM('PENDING', 'SUCCEEDED', 'FAILED') NOT NULL DEFAULT 'PENDING',
        stripe_payment_id VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_payments_job
          FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
      );
    `
  ];

  for (const sql of tables) {
    await new Promise((resolve, reject) => {
      db.query(sql, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  console.log('Phase 3 tables created successfully.');
  process.exit(0);
}

migratePhase3().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
