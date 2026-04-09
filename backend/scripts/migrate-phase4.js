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

async function columnExists(tableName, columnName) {
  const rows = await queryAsync(
    `
      SELECT 1 AS ok
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = ?
        AND column_name = ?
      LIMIT 1
    `,
    [tableName, columnName]
  );
  return !!rows.length;
}

async function migratePhase4() {
  console.log('Migrating Phase 4 (Escrow Payments)...');

  try {
    // 1. Add balance to users
    if (!(await columnExists('users', 'balance'))) {
      console.log('Adding balance column to users...');
      await queryAsync(`
        ALTER TABLE users
        ADD COLUMN balance DECIMAL(10,2) NOT NULL DEFAULT 0.00
      `);
    }

    // 2. Modify payments status ENUM
    console.log('Updating payments status enum...');
    await queryAsync(`
      ALTER TABLE payments
      MODIFY COLUMN status ENUM('PENDING', 'IN_ESCROW', 'RELEASED', 'SUCCEEDED', 'FAILED') NOT NULL DEFAULT 'PENDING'
    `);
    // Note: I kept SUCCEEDED just in case any old mock data was in there.

    console.log('Phase 4 schema migration completed successfully.');
    process.exit(0);
  } catch (err) {
    console.error('Phase 4 migration error:', err);
    process.exit(1);
  }
}

migratePhase4();
