const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');
const { normalizeRole, requireRole } = require('../middleware/roles');
const { createNotification } = require('../notify');

const JOB_STATUSES = ['OPEN', 'IN_PROGRESS', 'COMPLETED'];
const JOB_TIME_WINDOWS = ['ANYTIME', 'MORNING', 'AFTERNOON', 'EVENING'];
const TASKER_AVAILABILITY_WINDOWS = ['MORNING', 'AFTERNOON', 'EVENING', 'SATURDAY', 'SUNDAY'];

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

function normalizeStatus(input) {
  const value = (input || '').toString().trim().toUpperCase();
  if (!value) return '';
  return value;
}

function buildStatusFilter(status) {
  if (!status || status === 'ALL') return { clause: '', params: [] };
  if (status === 'OPEN') return { clause: '(status = ? OR status IS NULL)', params: ['OPEN'] };
  return { clause: 'status = ?', params: [status] };
}

function getEffectiveJobStatus(job) {
  return normalizeStatus(job?.status || 'OPEN') || 'OPEN';
}

function isMissingTableError(err) {
  return !!err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146);
}

function parseList(value) {
  return (value || '')
    .toString()
    .split(',')
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);
}

function getTimeWindowLabel(value) {
  const labels = {
    ANYTIME: 'Anytime',
    MORNING: 'Morning',
    AFTERNOON: 'Afternoon',
    EVENING: 'Evening'
  };

  return labels[(value || 'ANYTIME').toString().trim().toUpperCase()] || 'Anytime';
}

function buildScheduleFit(job, profile = {}) {
  const preferredTimeWindow = (job?.preferred_time_window || 'ANYTIME').toString().trim().toUpperCase();
  const preferredDate = job?.preferred_date ? new Date(job.preferred_date) : null;
  const availability = (profile?.availability || 'FLEXIBLE').toString().trim().toUpperCase();
  const availabilityWindows = [...new Set(
    parseList(profile?.availability_windows).filter((item) => TASKER_AVAILABILITY_WINDOWS.includes(item))
  )];

  let score = 0;
  let reason = 'Schedule not set yet';

  if (preferredTimeWindow === 'ANYTIME') {
    score += 8;
    reason = 'Flexible job timing';
  } else if (availabilityWindows.includes(preferredTimeWindow)) {
    score += 35;
    reason = `Available ${getTimeWindowLabel(preferredTimeWindow).toLowerCase()}`;
  }

  if (preferredTimeWindow === 'EVENING' && (availability === 'EVENINGS' || availability === 'FLEXIBLE')) {
    score += 15;
    reason = 'Strong evening fit';
  }

  if ((preferredTimeWindow === 'MORNING' || preferredTimeWindow === 'AFTERNOON') && (availability === 'WEEKDAYS' || availability === 'FLEXIBLE')) {
    score += 12;
    if (reason === 'Schedule not set yet') {
      reason = 'Weekday availability fits';
    }
  }

  if (preferredDate && !Number.isNaN(preferredDate.getTime())) {
    const day = preferredDate.getUTCDay();
    if ((day === 6 && availabilityWindows.includes('SATURDAY')) || (day === 0 && availabilityWindows.includes('SUNDAY'))) {
      score += 24;
      reason = `Available on ${day === 6 ? 'Saturday' : 'Sunday'}`;
    } else if ((day === 6 || day === 0) && (availability === 'WEEKENDS' || availability === 'FLEXIBLE')) {
      score += 16;
      reason = 'Weekend-ready';
    } else if (day >= 1 && day <= 5 && (availability === 'WEEKDAYS' || availability === 'FLEXIBLE')) {
      score += 10;
      if (reason === 'Schedule not set yet') {
        reason = 'Weekday-ready';
      }
    }
  }

  if (!availabilityWindows.length && availability === 'FLEXIBLE') {
    score += 6;
    if (reason === 'Schedule not set yet') {
      reason = 'Flexible availability';
    }
  }

  return {
    schedule_fit_score: score,
    schedule_fit_reason: reason
  };
}

function sortJobsForTasker(jobs) {
  return [...jobs].sort((left, right) =>
    Number(right.schedule_fit_score || 0) - Number(left.schedule_fit_score || 0) ||
    Number(right.budget || 0) - Number(left.budget || 0) ||
    Number(right.id || 0) - Number(left.id || 0)
  );
}

function sortApplicationsForJob(job, applications) {
  return [...applications]
    .map((application) => ({
      ...application,
      ...buildScheduleFit(job, {
        availability: application.tasker_availability,
        availability_windows: application.tasker_availability_windows
      })
    }))
    .sort((left, right) =>
      Number(right.schedule_fit_score || 0) - Number(left.schedule_fit_score || 0) ||
      Number(right.tasker_rating || 0) - Number(left.tasker_rating || 0) ||
      Number(left.tasker_hourly_rate || 0) - Number(right.tasker_hourly_rate || 0) ||
      Number(left.id || 0) - Number(right.id || 0)
    );
}

async function ensurePhase2TablesExist() {
  try {
    await queryAsync('SELECT 1 FROM job_applications LIMIT 1');
    return true;
  } catch (err) {
    if (isMissingTableError(err)) return false;
    throw err;
  }
}

async function getOrCreateConversationForJob({ jobId, buyerId, sellerId }) {
  const existing = await queryAsync(
    `
      SELECT *
      FROM conversations
      WHERE job_id <=> ? AND tool_id <=> NULL AND buyer_id = ? AND seller_id = ?
      LIMIT 1
    `,
    [jobId, buyerId, sellerId]
  );
  if (existing.length) return existing[0];

  const result = await queryAsync(
    `
      INSERT INTO conversations (job_id, tool_id, buyer_id, seller_id)
      VALUES (?, NULL, ?, ?)
    `,
    [jobId, buyerId, sellerId]
  );

  return {
    id: result.insertId,
    job_id: jobId,
    tool_id: null,
    buyer_id: buyerId,
    seller_id: sellerId
  };
}

// GET jobs for taskers (default OPEN, optional ?status=ALL|OPEN|IN_PROGRESS|COMPLETED)
router.get('/', auth, requireRole('TASKER'), async (req, res) => {
  try {
    const taskerId = Number(req.user.id);
    const status = normalizeStatus(req.query.status || 'OPEN');
    if (status !== 'ALL' && !JOB_STATUSES.includes(status)) {
      return res.status(400).json({
        error: 'Invalid status filter',
        allowed_statuses: ['ALL', ...JOB_STATUSES]
      });
    }

    const filter = buildStatusFilter(status);
    const whereParts = ['owner_id IS NOT NULL'];
    if (filter.clause) {
      whereParts.push(filter.clause);
    }
    const whereClause = `WHERE ${whereParts.join(' AND ')}`;
    const rows = await queryAsync(
      `
        SELECT *
        FROM jobs
        ${whereClause}
        ORDER BY created_at DESC
      `,
      filter.params
    );

    let taskerProfile = null;
    try {
      const profileRows = await queryAsync(
        `SELECT availability, availability_windows FROM tasker_profiles WHERE user_id = ? LIMIT 1`,
        [taskerId]
      );
      taskerProfile = profileRows[0] || null;
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
    }

    const jobs = rows.map((job) => ({
      ...job,
      ...buildScheduleFit(job, taskerProfile || {})
    }));

    res.json(sortJobsForTasker(jobs));
  } catch (err) {
    res.status(500).json({
      error: 'Database error',
      details: err.message
    });
  }
});

// GET jobs assigned to the logged-in tasker
router.get('/assigned/me', auth, requireRole('TASKER'), async (req, res) => {
  try {
    const taskerId = Number(req.user.id);
    const status = normalizeStatus(req.query.status || 'ALL');
    if (status !== 'ALL' && !JOB_STATUSES.includes(status)) {
      return res.status(400).json({
        error: 'Invalid status filter',
        allowed_statuses: ['ALL', ...JOB_STATUSES]
      });
    }

    const filter = buildStatusFilter(status);
    const whereStatus = filter.clause ? `AND ${filter.clause}` : '';
    const rows = await queryAsync(
      `
        SELECT *
        FROM jobs
        WHERE assigned_tasker_id = ?
        ${whereStatus}
        ORDER BY COALESCE(hired_at, created_at) DESC
      `,
      [taskerId, ...filter.params]
    );

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// GET jobs created by logged-in customer (optional ?status=ALL|OPEN|IN_PROGRESS|COMPLETED)
router.get('/my', auth, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const status = normalizeStatus(req.query.status || 'ALL');
    if (status !== 'ALL' && !JOB_STATUSES.includes(status)) {
      return res.status(400).json({
        error: 'Invalid status filter',
        allowed_statuses: ['ALL', ...JOB_STATUSES]
      });
    }

    const filter = buildStatusFilter(status);
    const statusClause = filter.clause ? `AND ${filter.clause}` : '';
    const rows = await queryAsync(
      `
        SELECT
          j.*,
          COALESCE(app_stats.total_applications, 0) AS applications_count,
          COALESCE(app_stats.active_applications, 0) AS active_applications_count,
          COALESCE(app_stats.hired_applications, 0) AS hired_applications_count,
          assigned_user.full_name AS assigned_tasker_name,
          COALESCE(assigned_profile.rating, 0) AS assigned_tasker_rating,
          COALESCE(assigned_profile.completed_tasks, 0) AS assigned_tasker_completed_tasks
        FROM jobs j
        LEFT JOIN (
          SELECT
            job_id,
            COUNT(*) AS total_applications,
            SUM(CASE WHEN status = 'APPLIED' THEN 1 ELSE 0 END) AS active_applications,
            SUM(CASE WHEN status = 'HIRED' THEN 1 ELSE 0 END) AS hired_applications
          FROM job_applications
          GROUP BY job_id
        ) app_stats ON app_stats.job_id = j.id
        LEFT JOIN users assigned_user ON assigned_user.id = j.assigned_tasker_id
        LEFT JOIN tasker_profiles assigned_profile ON assigned_profile.user_id = j.assigned_tasker_id
        WHERE j.owner_id = ?
        ${statusClause}
        ORDER BY j.id DESC
      `,
      [userId, ...filter.params]
    );

    res.json(rows);
  } catch (err) {
    if (isMissingTableError(err)) {
      try {
        const filter = buildStatusFilter(status);
        const statusClause = filter.clause ? `AND ${filter.clause}` : '';
        const fallbackRows = await queryAsync(
          `
            SELECT *
            FROM jobs
            WHERE owner_id = ?
            ${statusClause}
            ORDER BY id DESC
          `,
          [userId, ...filter.params]
        );
        return res.json(fallbackRows);
      } catch (fallbackErr) {
        return res.status(500).json({ error: fallbackErr.message });
      }
    }
    res.status(500).json({ error: err.message });
  }
});

// GET a single job (taskers can view any; customers can only view their own)
router.get('/:id', auth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const rows = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [id]);
    if (!rows.length) return res.status(404).json({ error: 'Job not found' });

    const job = rows[0];
    const role = normalizeRole(req.user.role);
    const isOwner = Number(job.owner_id) === Number(req.user.id);

    if (role !== 'TASKER' && !isOwner) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (role === 'TASKER') {
      try {
        const profileRows = await queryAsync(
          `SELECT availability, availability_windows FROM tasker_profiles WHERE user_id = ? LIMIT 1`,
          [Number(req.user.id)]
        );
        const profile = profileRows[0] || {};
        return res.json({
          ...job,
          ...buildScheduleFit(job, profile)
        });
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }
    }

    res.json(job);
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// POST accept a hired job (assigned tasker only)
router.post('/:id/accept', auth, requireRole('TASKER'), async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const taskerId = Number(req.user.id);

    const rows = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [jobId]);
    if (!rows.length) return res.status(404).json({ error: 'Job not found' });
    const job = rows[0];

    if (Number(job.assigned_tasker_id || 0) !== taskerId) {
      return res.status(403).json({ error: 'Only the assigned tasker can accept this job' });
    }

    const status = getEffectiveJobStatus(job);
    if (status !== 'IN_PROGRESS') {
      return res.status(400).json({ error: 'Only IN_PROGRESS jobs can be accepted' });
    }

    if (job.accepted_at) {
      return res.json(job);
    }

    await queryAsync(`UPDATE jobs SET accepted_at = CURRENT_TIMESTAMP WHERE id = ?`, [jobId]);
    const updated = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [jobId]);

    createNotification({
      userId: Number(job.owner_id),
      type: 'JOB_ACCEPTED',
      title: 'Tasker accepted your job',
      body: `Your hired tasker accepted the job: "${job.title}"`,
      link: `/jobs/${jobId}`
    });

    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// POST apply to a job (taskers only)
router.post('/:id/apply', auth, requireRole('TASKER'), async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const taskerId = Number(req.user.id);
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    const hasPhase2 = await ensurePhase2TablesExist();
    if (!hasPhase2) {
      return res.status(500).json({
        error: 'Job applications table is missing',
        details: 'Run: npm run migrate:phase2 in backend/'
      });
    }

    const jobRows = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [jobId]);
    if (!jobRows.length) return res.status(404).json({ error: 'Job not found' });
    const job = jobRows[0];

    if (!job.owner_id) {
      return res.status(400).json({ error: 'This job is missing an owner and cannot accept applications' });
    }

    if (Number(job.owner_id) === taskerId) {
      return res.status(400).json({ error: "You can't apply to your own job" });
    }

    const status = getEffectiveJobStatus(job);
    if (status !== 'OPEN') {
      return res.status(400).json({ error: 'Only OPEN jobs can be applied to' });
    }

    const existing = await queryAsync(
      `
        SELECT *
        FROM job_applications
        WHERE job_id = ? AND tasker_id = ?
        LIMIT 1
      `,
      [jobId, taskerId]
    );
    if (existing.length) return res.json(existing[0]);

    const result = await queryAsync(
      `
        INSERT INTO job_applications (job_id, tasker_id, message, status)
        VALUES (?, ?, ?, 'APPLIED')
      `,
      [jobId, taskerId, message || null]
    );

    const rows = await queryAsync(`SELECT * FROM job_applications WHERE id = ? LIMIT 1`, [result.insertId]);

    // Notify job owner about new application
    const jobOwnerRows = await queryAsync(`SELECT owner_id, title FROM jobs WHERE id = ? LIMIT 1`, [jobId]);
    if (jobOwnerRows.length) {
      createNotification({
        userId: jobOwnerRows[0].owner_id,
        type: 'NEW_APPLICATION',
        title: 'New application received',
        body: `A tasker applied to your job: "${jobOwnerRows[0].title}"`,
        link: `/jobs/${jobId}`
      });
    }

    return res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// POST withdraw my application (taskers only; job must still be OPEN)
router.post('/:id/withdraw', auth, requireRole('TASKER'), async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const taskerId = Number(req.user.id);

    const hasPhase2 = await ensurePhase2TablesExist();
    if (!hasPhase2) {
      return res.status(500).json({
        error: 'Job applications table is missing',
        details: 'Run: npm run migrate:phase2 in backend/'
      });
    }

    const jobRows = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [jobId]);
    if (!jobRows.length) return res.status(404).json({ error: 'Job not found' });
    const job = jobRows[0];

    const status = getEffectiveJobStatus(job);
    if (status !== 'OPEN') {
      return res.status(400).json({ error: 'You can only withdraw while the job is OPEN' });
    }

    const rows = await queryAsync(
      `
        SELECT *
        FROM job_applications
        WHERE job_id = ? AND tasker_id = ?
        LIMIT 1
      `,
      [jobId, taskerId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Application not found' });

    const application = rows[0];
    if (application.status === 'WITHDRAWN') return res.json(application);
    if (application.status === 'HIRED') {
      return res.status(400).json({ error: "You can't withdraw after being hired" });
    }

    await queryAsync(
      `
        UPDATE job_applications
        SET status = 'WITHDRAWN'
        WHERE id = ?
      `,
      [application.id]
    );
    const updated = await queryAsync(`SELECT * FROM job_applications WHERE id = ? LIMIT 1`, [application.id]);
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// GET my application for a job (taskers only)
router.get('/:id/my-application', auth, requireRole('TASKER'), async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const taskerId = Number(req.user.id);

    const hasPhase2 = await ensurePhase2TablesExist();
    if (!hasPhase2) return res.json(null);

    const rows = await queryAsync(
      `
        SELECT *
        FROM job_applications
        WHERE job_id = ? AND tasker_id = ?
        LIMIT 1
      `,
      [jobId, taskerId]
    );

    return res.json(rows[0] || null);
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// GET applications for a job (customers only, owner only)
router.get('/:id/applications', auth, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const customerId = Number(req.user.id);

    const hasPhase2 = await ensurePhase2TablesExist();
    if (!hasPhase2) return res.json([]);

    const jobRows = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [jobId]);
    if (!jobRows.length) return res.status(404).json({ error: 'Job not found' });
    const job = jobRows[0];

    if (Number(job.owner_id) !== customerId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const rows = await queryAsync(
      `
        SELECT
          a.*,
          u.full_name AS tasker_full_name,
          COALESCE(p.hourly_rate, 0) AS tasker_hourly_rate,
          COALESCE(p.rating, 0) AS tasker_rating,
          COALESCE(p.completed_tasks, 0) AS tasker_completed_tasks,
          COALESCE(p.avatar_url, '') AS tasker_avatar_url,
          COALESCE(p.availability, 'FLEXIBLE') AS tasker_availability,
          COALESCE(p.availability_windows, '') AS tasker_availability_windows
        FROM job_applications a
        JOIN users u ON u.id = a.tasker_id
        LEFT JOIN tasker_profiles p ON p.user_id = u.id
        WHERE a.job_id = ?
        ORDER BY a.created_at DESC
      `,
      [jobId]
    );

    res.json(sortApplicationsForJob(job, rows));
  } catch (err) {
    if (isMissingTableError(err)) return res.json([]);
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// POST hire a tasker for a job (customers only, owner only)
router.post('/:id/hire', auth, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const customerId = Number(req.user.id);
    const taskerId = Number(req.body?.tasker_id);

    if (!Number.isInteger(taskerId) || taskerId <= 0) {
      return res.status(400).json({ error: 'tasker_id is required' });
    }

    const hasPhase2 = await ensurePhase2TablesExist();
    if (!hasPhase2) {
      return res.status(500).json({
        error: 'Job applications table is missing',
        details: 'Run: npm run migrate:phase2 in backend/'
      });
    }

    const jobRows = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [jobId]);
    if (!jobRows.length) return res.status(404).json({ error: 'Job not found' });
    const job = jobRows[0];

    if (Number(job.owner_id) !== customerId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const status = getEffectiveJobStatus(job);
    if (status !== 'OPEN') {
      return res.status(400).json({ error: 'Only OPEN jobs can be hired' });
    }

    const applicantRows = await queryAsync(
      `
        SELECT *
        FROM job_applications
        WHERE job_id = ? AND tasker_id = ?
        LIMIT 1
      `,
      [jobId, taskerId]
    );
    if (!applicantRows.length) {
      return res.status(400).json({ error: 'Tasker has not applied to this job' });
    }

    // Ensure the selected tasker is actually a TASKER
    const roleRows = await queryAsync(`SELECT id, role FROM users WHERE id = ? LIMIT 1`, [taskerId]);
    if (!roleRows.length) return res.status(404).json({ error: 'Tasker not found' });
    if (normalizeRole(roleRows[0].role) !== 'TASKER') {
      return res.status(400).json({ error: 'Selected user is not a TASKER' });
    }

    // Move job to IN_PROGRESS and assign tasker. (Columns are added via migrate:phase2.)
    await queryAsync(
      `
        UPDATE jobs
        SET assigned_tasker_id = ?, status = 'IN_PROGRESS', hired_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `,
      [taskerId, jobId]
    );

    await queryAsync(
      `
        UPDATE job_applications
        SET status = CASE WHEN tasker_id = ? THEN 'HIRED' ELSE 'REJECTED' END
        WHERE job_id = ?
      `,
      [taskerId, jobId]
    );

    const conversation = await getOrCreateConversationForJob({
      jobId,
      buyerId: taskerId,
      sellerId: customerId
    });

    const updatedRows = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [jobId]);

    // Notify the hired tasker
    createNotification({
      userId: taskerId,
      type: 'HIRED',
      title: 'You have been hired!',
      body: `You were hired for the job: "${job.title}"`,
      link: `/jobs/${jobId}`
    });

    res.json({ job: updatedRows[0], conversation });
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// POST a new job (customers only)
router.post('/', auth, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const { title, description, budget, location } = req.body;
    const preferredDateInput = typeof req.body?.preferred_date === 'string' ? req.body.preferred_date.trim() : '';
    const preferredTimeWindow = (req.body?.preferred_time_window || 'ANYTIME').toString().trim().toUpperCase();

    if (!title || !description || budget === undefined || budget === null) {
      return res.status(400).json({
        error: 'Missing fields',
        details: 'Required: title, description, budget'
      });
    }

    if (preferredDateInput && !/^\d{4}-\d{2}-\d{2}$/.test(preferredDateInput)) {
      return res.status(400).json({ error: 'preferred_date must be in YYYY-MM-DD format' });
    }

    if (!JOB_TIME_WINDOWS.includes(preferredTimeWindow)) {
      return res.status(400).json({
        error: 'Invalid preferred_time_window',
        allowed_values: JOB_TIME_WINDOWS
      });
    }

    const result = await queryAsync(
      `
        INSERT INTO jobs (title, description, budget, location, preferred_date, preferred_time_window, status, owner_id)
        VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?)
      `,
      [
        title.trim(),
        description.trim(),
        Number(budget),
        location?.trim() || null,
        preferredDateInput || null,
        preferredTimeWindow,
        userId
      ]
    );

    res.status(201).json({
      id: result.insertId,
      title: title.trim(),
      description: description.trim(),
      budget: Number(budget),
      location: location?.trim() || null,
      preferred_date: preferredDateInput || null,
      preferred_time_window: preferredTimeWindow,
      status: 'OPEN',
      owner_id: userId
    });
  } catch (err) {
    res.status(500).json({
      error: 'Database error',
      details: err.message
    });
  }
});

// PATCH job status
router.patch('/:id/status', auth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const nextStatus = normalizeStatus(req.body?.status);

    if (!JOB_STATUSES.includes(nextStatus)) {
      return res.status(400).json({
        error: 'Invalid status value',
        allowed_statuses: JOB_STATUSES
      });
    }

    const rows = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [id]);
    if (!rows.length) return res.status(404).json({ error: 'Job not found' });

    const job = rows[0];
    const currentStatus = getEffectiveJobStatus(job);
    const role = normalizeRole(req.user.role);
    const isOwner = Number(job.owner_id) === Number(req.user.id);
    const assignedTaskerId = Number(job.assigned_tasker_id || 0);

    if (role !== 'CUSTOMER' && role !== 'TASKER') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (role === 'CUSTOMER') {
      if (!isOwner) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      if (nextStatus === 'OPEN') {
        return res.status(400).json({ error: 'Customers cannot move a job back to OPEN once it has been posted' });
      }

      if (nextStatus === 'IN_PROGRESS') {
        return res.status(400).json({ error: 'Use the hire endpoint to move a job into IN_PROGRESS' });
      }

      if (nextStatus === 'COMPLETED') {
        if (currentStatus !== 'IN_PROGRESS') {
          return res.status(400).json({ error: 'Only IN_PROGRESS jobs can be completed' });
        }
        if (!assignedTaskerId) {
          return res.status(400).json({ error: 'A tasker must be assigned before completing this job' });
        }
        if (!job.accepted_at) {
          return res.status(400).json({ error: 'The assigned tasker must accept the job first' });
        }
      }
    }

    if (role === 'TASKER') {
      if (!assignedTaskerId || assignedTaskerId !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Only the assigned tasker can update this job' });
      }

      if (nextStatus !== 'COMPLETED') {
        return res.status(400).json({ error: 'Taskers can only mark their assigned jobs as COMPLETED' });
      }

      if (currentStatus !== 'IN_PROGRESS') {
        return res.status(400).json({ error: 'Only IN_PROGRESS jobs can be completed' });
      }

      if (!job.accepted_at) {
        return res.status(400).json({ error: 'Accept the job before marking it completed' });
      }
    }

    if (nextStatus === 'COMPLETED') {
      await queryAsync(
        `UPDATE jobs SET status = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [nextStatus, id]
      );
    } else {
      await queryAsync(`UPDATE jobs SET status = ? WHERE id = ?`, [nextStatus, id]);
    }

    if (nextStatus === 'COMPLETED') {
      const notifyUserId = role === 'CUSTOMER' ? assignedTaskerId : Number(job.owner_id);
      if (notifyUserId) {
        createNotification({
          userId: notifyUserId,
          type: 'JOB_COMPLETED',
          title: 'Job marked as completed',
          body: `The job "${job.title}" has been marked complete.`,
          link: `/jobs/${id}`
        });
      }

      if (role === 'CUSTOMER' && assignedTaskerId) {
        const paymentRows = await queryAsync('SELECT * FROM payments WHERE job_id = ? AND status = "IN_ESCROW" LIMIT 1', [id]);
        if (paymentRows.length) {
          const payment = paymentRows[0];
          await queryAsync(`UPDATE payments SET status = 'RELEASED' WHERE id = ?`, [payment.id]);
          await queryAsync(`UPDATE users SET balance = balance + ? WHERE id = ?`, [payment.amount, assignedTaskerId]);
        }
      }
    }

    const updated = await queryAsync(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [id]);
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});
// PATCH job budget (Customer only, before tasker accepts)
router.patch('/:id/budget', auth, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const jobId = Number(req.params.id);
    const newBudget = Number(req.body?.budget);
    const customerId = Number(req.user.id);

    if (newBudget === undefined || newBudget === null || isNaN(newBudget) || newBudget < 0) {
      return res.status(400).json({ error: 'Valid budget is required' });
    }

    const jobRows = await queryAsync('SELECT * FROM jobs WHERE id = ? LIMIT 1', [jobId]);
    if (!jobRows.length) return res.status(404).json({ error: 'Job not found' });
    
    const job = jobRows[0];
    if (Number(job.owner_id) !== customerId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (job.accepted_at) {
      return res.status(400).json({ error: 'Cannot modify the budget after the tasker has accepted the job' });
    }

    await queryAsync('UPDATE jobs SET budget = ? WHERE id = ?', [newBudget, jobId]);
    const updated = await queryAsync('SELECT * FROM jobs WHERE id = ? LIMIT 1', [jobId]);

    // Add simple notification if a tasker is already assigned
    if (job.assigned_tasker_id) {
       createNotification({
         userId: Number(job.assigned_tasker_id),
         type: 'JOB_UPDATED',
         title: 'Job Budget Updated',
         body: `The budget for "${job.title}" was updated to $${newBudget}.`,
         link: `/jobs/${jobId}`
       });
    }

    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

module.exports = router;
