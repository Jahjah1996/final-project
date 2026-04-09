const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');

router.get('/', auth, requireRole('TASKER'), (req, res) => {
  const sql = `
    SELECT t.*, t.owner_id AS seller_id
    FROM tools t
    ORDER BY t.created_at DESC, t.id DESC
  `;

  db.query(sql, (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error', details: err.message });
    }
    res.json(results);
  });
});

router.post('/', auth, requireRole('TASKER'), (req, res) => {
  const ownerId = Number(req.user.id);
  const { name, description, price, type, image_url } = req.body;

  if (!name || !description || price === undefined || price === null || !type) {
    return res.status(400).json({
      error: 'Missing fields',
      details: 'Required: name, description, price, type (RENT or SALE)'
    });
  }

  if (type !== 'RENT' && type !== 'SALE') {
    return res.status(400).json({
      error: 'Invalid type',
      details: 'type must be RENT or SALE'
    });
  }

  const sql = `
    INSERT INTO tools (name, description, price, type, owner_id, image_url)
    VALUES (?, ?, ?, ?, ?, ?)
  `;

  db.query(sql, [name.trim(), description.trim(), Number(price), type, ownerId, image_url || null], (err, result) => {
    if (err) {
      return res.status(500).json({ error: 'Database error', details: err.message });
    }

    res.status(201).json({
      id: result.insertId,
      name: name.trim(),
      description: description.trim(),
      price: Number(price),
      type,
      owner_id: ownerId,
      seller_id: ownerId,
      image_url: image_url || null
    });
  });
});

router.get('/:id', auth, requireRole('TASKER'), (req, res) => {
  const { id } = req.params;
  const sql = `
    SELECT t.*, t.owner_id AS seller_id
    FROM tools t
    WHERE t.id = ?
    LIMIT 1
  `;

  db.query(sql, [id], (err, results) => {
    if (err) {
      return res.status(500).json({ error: 'Database error', details: err.message });
    }

    if (!results.length) {
      return res.status(404).json({ error: 'Tool not found' });
    }

    res.json(results[0]);
  });
});

module.exports = router;
