const mysql = require('mysql2');

const DB_PORT = Number(process.env.DB_PORT || 3306);

const db = mysql.createConnection({
  host: process.env.DB_HOST || 'localhost',
  port: Number.isFinite(DB_PORT) ? DB_PORT : 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'tradeconnect'
});

db.connect(err => {
  if (err) {
    console.error('DB connection failed:', err);
  } else {
    console.log(
      `Connected to MySQL at ${process.env.DB_HOST || 'localhost'}:${Number.isFinite(DB_PORT) ? DB_PORT : 3306}/${process.env.DB_NAME || 'tradeconnect'}`
    );
  }
});

module.exports = db;
