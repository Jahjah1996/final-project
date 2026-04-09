const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');

router.get('/me/profile', auth, (req, res) => {
  if (req.user.role !== 'CUSTOMER') {
    return res.status(403).json({ error: 'Only customers can access this profile.' });
  }

  const sql = `SELECT * FROM customer_profiles WHERE user_id = ?`;
  db.query(sql, [req.user.id], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!results.length) return res.status(404).json({ error: 'Profile not found' });
    res.json(results[0]);
  });
});

router.put('/me/profile', auth, (req, res) => {
  if (req.user.role !== 'CUSTOMER') {
    return res.status(403).json({ error: 'Only customers can update this profile.' });
  }

  const { avatar_url, city, parish } = req.body;
  const sql = `
    UPDATE customer_profiles
    SET avatar_url = ?, city = ?, parish = ?
    WHERE user_id = ?
  `;

  db.query(sql, [avatar_url || null, city || null, parish || null, req.user.id], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    
    // Fetch updated profile
    db.query(`SELECT * FROM customer_profiles WHERE user_id = ?`, [req.user.id], (fetchErr, fetchResults) => {
      if (fetchErr) return res.status(500).json({ error: fetchErr.message });
      res.json(fetchResults[0]);
    });
  });
});

module.exports = router;
