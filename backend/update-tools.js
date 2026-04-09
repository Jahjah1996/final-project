require('dotenv').config();
const db = require('./db');

async function migrateImages() {
  try {
    console.log('Adding image_url column to tools table...');
    // check if it exists
    await new Promise((resolve, reject) => {
      db.query(`ALTER TABLE tools ADD COLUMN image_url VARCHAR(255) NULL`, (err) => {
        if (err && err.code !== 'ER_DUP_FIELDNAME') {
          console.log('Column might exist or error:', err.message);
        }
        resolve();
      });
    });

    console.log('Updating tool images...');
    await new Promise((resolve, reject) => {
      db.query(`UPDATE tools SET image_url = '/uploads/power_drill_18v.png' WHERE name LIKE '%Power Drill%'`, (err) => {
        if (err) return reject(err); resolve();
      });
    });
    
    await new Promise((resolve, reject) => {
      db.query(`UPDATE tools SET image_url = '/uploads/pressure_washer_2000.png' WHERE name LIKE '%Pressure Washer%'`, (err) => {
        if (err) return reject(err); resolve();
      });
    });

    await new Promise((resolve, reject) => {
      db.query(`UPDATE tools SET image_url = '/uploads/moving_dolly_straps.png' WHERE name LIKE '%Moving Dolly%'`, (err) => {
        if (err) return reject(err); resolve();
      });
    });

    console.log('Tool images updated safely.');
  } catch(e) {
    console.error('Error', e);
  } finally {
    db.end();
  }
}

migrateImages();
