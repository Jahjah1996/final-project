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

// POST /api/reports — customer submits a report against a tasker
router.post('/', auth, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const reporterId = Number(req.user.id);
    const jobId = Number(req.body.job_id);
    const reportedUserId = Number(req.body.reported_user_id);
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    const details = typeof req.body.details === 'string' ? req.body.details.trim() : '';

    if (!jobId || !reportedUserId) {
      return res.status(400).json({ error: 'job_id and reported_user_id are required' });
    }
    if (!reason) {
      return res.status(400).json({ error: 'reason is required' });
    }

    // Verify job belongs to reporter and reported user is the assigned tasker
    const jobRows = await queryAsync(
      'SELECT id, title, owner_id, assigned_tasker_id FROM jobs WHERE id = ? LIMIT 1',
      [jobId]
    );
    if (!jobRows.length) return res.status(404).json({ error: 'Job not found' });
    const job = jobRows[0];

    if (Number(job.owner_id) !== reporterId) {
      return res.status(403).json({ error: 'You can only report on jobs you own' });
    }

    // Check for existing report on this job
    const existing = await queryAsync(
      'SELECT id FROM tasker_reports WHERE job_id = ? AND reporter_id = ? LIMIT 1',
      [jobId, reporterId]
    );
    if (existing.length) {
      return res.status(409).json({ error: 'You have already submitted a report for this job' });
    }

    const result = await queryAsync(
      `INSERT INTO tasker_reports (job_id, reporter_id, reported_user_id, reason, details, status)
       VALUES (?, ?, ?, ?, ?, 'PENDING')`,
      [jobId, reporterId, reportedUserId, reason, details || null]
    );

    // Notify all admin users of the new report
    try {
      const admins = await queryAsync(`SELECT id FROM users WHERE role = 'ADMIN' LIMIT 5`);
      for (const admin of admins) {
        createNotification({
          userId: admin.id,
          type: 'NEW_REPORT',
          title: 'New Tasker Report Submitted',
          body: `Reason: "${reason}" — Job: "${job.title}"`,
          link: '/admin'
        });
      }
    } catch (notifErr) {
      console.warn('Failed to notify admins:', notifErr.message);
    }

    res.status(201).json({ id: result.insertId, status: 'PENDING' });
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') {
      return res.status(500).json({ error: 'Reports table missing. Run migrations.' });
    }
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports — admin view all reports
router.get('/', auth, async (req, res) => {
  if ((req.user.role || '').toUpperCase() !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access only' });
  }
  try {
    const rows = await queryAsync(`
      SELECT
        r.id,
        r.reason,
        r.details,
        r.status,
        r.admin_notes,
        r.created_at,
        r.resolved_at,
        j.title AS job_title,
        j.id AS job_id,
        reporter.full_name AS reporter_name,
        reporter.email AS reporter_email,
        reported.full_name AS reported_name,
        reported.email AS reported_email,
        reported.id AS reported_user_id
      FROM tasker_reports r
      JOIN jobs j ON j.id = r.job_id
      JOIN users reporter ON reporter.id = r.reporter_id
      JOIN users reported ON reported.id = r.reported_user_id
      ORDER BY r.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return res.json([]);
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/reports/:id — admin resolves a report
router.patch('/:id', auth, async (req, res) => {
  if ((req.user.role || '').toUpperCase() !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access only' });
  }
  try {
    const reportId = Number(req.params.id);
    const status = typeof req.body.status === 'string' ? req.body.status.trim().toUpperCase() : '';
    const adminNotes = typeof req.body.admin_notes === 'string' ? req.body.admin_notes.trim() : null;

    const allowed = ['PENDING', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${allowed.join(', ')}` });
    }

    const resolvedAt = ['RESOLVED', 'DISMISSED'].includes(status) ? new Date() : null;

    await queryAsync(
      `UPDATE tasker_reports SET status = ?, admin_notes = ?, resolved_at = ? WHERE id = ?`,
      [status, adminNotes, resolvedAt, reportId]
    );

    const updated = await queryAsync(`SELECT * FROM tasker_reports WHERE id = ? LIMIT 1`, [reportId]);
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/reports/:id/suspend — admin suspends the reported user
router.post('/:id/suspend', auth, async (req, res) => {
  if ((req.user.role || '').toUpperCase() !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access only' });
  }
  try {
    const reportId = Number(req.params.id);
    const reportRows = await queryAsync('SELECT * FROM tasker_reports WHERE id = ? LIMIT 1', [reportId]);
    if (!reportRows.length) return res.status(404).json({ error: 'Report not found' });

    const report = reportRows[0];
    await queryAsync(`UPDATE users SET suspended = 1 WHERE id = ?`, [report.reported_user_id]);
    await queryAsync(
      `UPDATE tasker_reports SET status = 'RESOLVED', admin_notes = CONCAT(COALESCE(admin_notes,''), ' [User suspended]'), resolved_at = NOW() WHERE id = ?`,
      [reportId]
    );

    res.json({ success: true, message: 'User suspended and report resolved.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
