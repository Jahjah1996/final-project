const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const { createNotification } = require('../notify');

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

// POST /api/reviews/:jobId — customer submits a review for a COMPLETED job
router.post('/:jobId', auth, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const jobId   = Number(req.params.jobId);
    const reviewerId = Number(req.user.id);
    const rating  = Number(req.body.rating);
    const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : null;

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'rating must be an integer 1–5' });
    }

    // Verify job exists, is COMPLETED, and belongs to this customer
    const jobRows = await queryAsync(
      `SELECT id, title, status, owner_id, assigned_tasker_id FROM jobs WHERE id = ? LIMIT 1`,
      [jobId]
    );
    if (!jobRows.length) return res.status(404).json({ error: 'Job not found' });

    const job = jobRows[0];
    if (Number(job.owner_id) !== reviewerId) {
      return res.status(403).json({ error: 'Only the job owner can leave a review' });
    }
    if ((job.status || 'OPEN') !== 'COMPLETED') {
      return res.status(400).json({ error: 'You can only review a completed job' });
    }
    if (!job.assigned_tasker_id) {
      return res.status(400).json({ error: 'No tasker assigned to this job' });
    }

    const taskerId = Number(job.assigned_tasker_id);

    // One review per job
    const existing = await queryAsync(
      `SELECT id FROM job_reviews WHERE job_id = ? LIMIT 1`,
      [jobId]
    );
    if (existing.length) {
      return res.status(409).json({ error: 'A review has already been submitted for this job' });
    }

    // Insert review
    const result = await queryAsync(
      `INSERT INTO job_reviews (job_id, reviewer_id, tasker_id, rating, comment) VALUES (?, ?, ?, ?, ?)`,
      [jobId, reviewerId, taskerId, rating, comment || null]
    );

    // Ensure a profile row exists, then recalculate aggregates from real review/job data.
    await queryAsync(
      `INSERT INTO tasker_profiles (user_id)
       VALUES (?)
       ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)`,
      [taskerId]
    );

    await queryAsync(
      `
        UPDATE tasker_profiles
        SET
          rating = (
            SELECT COALESCE(ROUND(AVG(r.rating), 2), 0)
            FROM job_reviews r
            WHERE r.tasker_id = ?
          ),
          completed_tasks = (
            SELECT COUNT(*)
            FROM jobs j
            WHERE j.assigned_tasker_id = ?
              AND j.status = 'COMPLETED'
          )
        WHERE user_id = ?
      `,
      [taskerId, taskerId, taskerId]
    );

    // Notify tasker
    createNotification({
      userId: taskerId,
      type: 'NEW_REVIEW',
      title: 'You received a new review',
      body: `Rated ${rating}/5 for job: "${job.title}"`,
      link: `/taskers/${taskerId}`
    });

    const review = await queryAsync(
      `SELECT * FROM job_reviews WHERE id = ? LIMIT 1`,
      [result.insertId]
    );
    res.status(201).json(review[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reviews/tasker/:taskerId — public list of reviews for a tasker
router.get('/tasker/:taskerId', auth, async (req, res) => {
  try {
    const taskerId = Number(req.params.taskerId);
    const rows = await queryAsync(
      `SELECT
         r.id,
         r.rating,
         r.comment,
         r.created_at,
         j.title AS job_title,
         u.full_name AS reviewer_name
       FROM job_reviews r
       JOIN jobs j  ON j.id  = r.job_id
       JOIN users u ON u.id  = r.reviewer_id
       WHERE r.tasker_id = ?
       ORDER BY r.created_at DESC
       LIMIT 50`,
      [taskerId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reviews/job/:jobId — check whether this job has already been reviewed
router.get('/job/:jobId', auth, async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    const rows = await queryAsync(
      `SELECT * FROM job_reviews WHERE job_id = ? LIMIT 1`,
      [jobId]
    );
    res.json(rows[0] || null);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reviews/all — admin view of all reviews across the platform
router.get('/all', auth, async (req, res) => {
  if ((req.user.role || '').toUpperCase() !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access only' });
  }
  try {
    const rows = await queryAsync(`
      SELECT
        r.id,
        r.rating,
        r.comment,
        r.created_at,
        j.id   AS job_id,
        j.title AS job_title,
        u.full_name  AS reviewer_name,
        u.email      AS reviewer_email,
        t.full_name  AS tasker_name,
        t.email      AS tasker_email,
        r.tasker_id
      FROM job_reviews r
      JOIN jobs  j ON j.id = r.job_id
      JOIN users u ON u.id = r.reviewer_id
      JOIN users t ON t.id = r.tasker_id
      ORDER BY r.created_at DESC
      LIMIT 200
    `);
    res.json(rows);
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return res.json([]);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
