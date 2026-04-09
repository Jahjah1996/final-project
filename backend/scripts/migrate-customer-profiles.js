require('dotenv').config({ path: __dirname + '/../.env' });
const db = require('../db');

console.log('Starting migration for customer_profiles...');

// Create the table
const createTableQuery = `
  CREATE TABLE IF NOT EXISTS customer_profiles (
    user_id INT PRIMARY KEY,
    avatar_url VARCHAR(255) NULL,
    city VARCHAR(100) NULL,
    parish VARCHAR(100) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_customer_profiles_user
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`;

db.query(createTableQuery, (err) => {
  if (err) {
    console.error('❌ Failed to create customer_profiles table:', err);
    process.exit(1);
  }
  console.log('✅ TABLE customer_profiles created or already exists.');

  // Insert existing customers into the new table
  const backfillQuery = `
    INSERT IGNORE INTO customer_profiles (user_id)
    SELECT id FROM users WHERE role = 'CUSTOMER';
  `;

  db.query(backfillQuery, (err, result) => {
    if (err) {
      console.error('❌ Failed to backfill existing customers:', err);
      process.exit(1);
    }
    console.log(`✅ Backfilled existing customers. Affected rows: ${result.affectedRows}`);
    db.end(() => {
      console.log('✅ Migration complete!');
      process.exit(0);
    });
  });
});
