require('dotenv').config({ path: __dirname + '/../.env' });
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
  console.log('--- Starting Phase 6 Migration (Password Reset auth tokens) ---');

  try {
    // 1) Add reset_token and reset_token_expiry to users
    try {
      await queryAsync(`ALTER TABLE users ADD COLUMN reset_token VARCHAR(255) DEFAULT NULL`);
      console.log('  ✓ users.reset_token column added');
    } catch (err) {
      if (err.code === 'ER_DUP_FIELDNAME') {
        console.log('  · users.reset_token already exists');
      } else {
        throw err;
      }
    }

    try {
      await queryAsync(`ALTER TABLE users ADD COLUMN reset_token_expiry DATETIME DEFAULT NULL`);
      console.log('  ✓ users.reset_token_expiry column added');
    } catch (err) {
      if (err.code === 'ER_DUP_FIELDNAME') {
        console.log('  · users.reset_token_expiry already exists');
      } else {
        throw err;
      }
    }

    console.log('Phase 6 migration completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
