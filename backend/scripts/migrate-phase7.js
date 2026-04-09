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
  console.log('--- Starting Phase 7 Migration (Admin Approval and Qualifications) ---');

  try {
    // 1) Add approval_status to users
    try {
      await queryAsync(`ALTER TABLE users ADD COLUMN approval_status ENUM('PENDING', 'APPROVED', 'REJECTED') DEFAULT 'APPROVED'`);
      console.log('  ✓ users.approval_status column added');
    } catch (err) {
      if (err.code === 'ER_DUP_FIELDNAME') {
        console.log('  · users.approval_status already exists');
      } else {
        throw err;
      }
    }

    // 2) Add qualifications to tasker_profiles
    try {
      await queryAsync(`ALTER TABLE tasker_profiles ADD COLUMN qualifications TEXT DEFAULT NULL`);
      console.log('  ✓ tasker_profiles.qualifications column added');
    } catch (err) {
      if (err.code === 'ER_DUP_FIELDNAME') {
        console.log('  · tasker_profiles.qualifications already exists');
      } else {
        throw err;
      }
    }

    console.log('Phase 7 migration completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
