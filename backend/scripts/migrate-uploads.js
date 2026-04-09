require('dotenv').config({ path: __dirname + '/../.env' });
const db = require('../db');

async function migrateUploads() {
  console.log('Checking tools table for image_url column...');

  try {
    const [rows] = await db.promise().query("SHOW COLUMNS FROM tools LIKE 'image_url'");
    
    if (rows.length === 0) {
      console.log('Adding image_url column to tools table...');
      await db.promise().query('ALTER TABLE tools ADD COLUMN image_url VARCHAR(255) NULL AFTER type;');
      console.log('Successfully added image_url to tools table.');
    } else {
      console.log('image_url column already exists. Skipping migration.');
    }
    
    // Create the uploads directory if it doesn't exist
    const fs = require('fs');
    const path = require('path');
    const uploadDir = path.join(__dirname, '..', 'uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir);
      console.log('Created uploads directory.');
    }

  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exit(1);
  } finally {
    db.end();
  }
}

migrateUploads();
