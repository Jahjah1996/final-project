const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

// POST create mock payment intent
router.post('/create-intent', auth, async (req, res) => {
  try {
    const { jobId } = req.body;
    if (!jobId) {
      return res.status(400).json({ error: 'jobId is required' });
    }

    const jobRows = await queryAsync('SELECT budget FROM jobs WHERE id = ? LIMIT 1', [jobId]);
    if (!jobRows.length) {
      return res.status(404).json({ error: 'Job not found' });
    }

    const amount = jobRows[0].budget;
    const stripePaymentId = 'mock_pi_' + Math.random().toString(36).substring(2, 15);

    const result = await queryAsync(
      `INSERT INTO payments (job_id, amount, status, stripe_payment_id) VALUES (?, ?, 'PENDING', ?)`,
      [jobId, amount, stripePaymentId]
    );

    res.json({
      clientSecret: stripePaymentId + '_secret_' + Math.random().toString(36).substring(2, 10),
      paymentIntentId: stripePaymentId,
      amount
    });
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// POST confirm mock payment
router.post('/confirm', auth, async (req, res) => {
  try {
    const { paymentIntentId } = req.body;
    if (!paymentIntentId) {
      return res.status(400).json({ error: 'paymentIntentId is required' });
    }

    const paymentRows = await queryAsync('SELECT * FROM payments WHERE stripe_payment_id = ? LIMIT 1', [paymentIntentId]);
    if (!paymentRows.length) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    const payment = paymentRows[0];
    
    // Update payment status
    await queryAsync(`UPDATE payments SET status = 'IN_ESCROW' WHERE id = ?`, [payment.id]);
    
    res.json({ success: true, paymentId: payment.id, status: 'IN_ESCROW' });
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// GET payment status for a job
router.get('/job/:jobId', auth, async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    const rows = await queryAsync('SELECT status FROM payments WHERE job_id = ? ORDER BY created_at DESC LIMIT 1', [jobId]);
    
    if (rows.length) {
      res.json({ status: rows[0].status });
    } else {
      res.json({ status: null });
    }
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// POST release mock payment from escrow
router.post('/release/:jobId', auth, async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    
    // Check if the user is the customer/owner of the job
    const jobRows = await queryAsync('SELECT owner_id, assigned_tasker_id FROM jobs WHERE id = ? LIMIT 1', [jobId]);
    if (!jobRows.length) return res.status(404).json({ error: 'Job not found' });
    
    const job = jobRows[0];
    if (job.owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the job owner can release the payment' });
    }
    if (!job.assigned_tasker_id) {
       return res.status(400).json({ error: 'No tasker assigned to this job' });
    }

    const paymentRows = await queryAsync('SELECT * FROM payments WHERE job_id = ? AND status = "IN_ESCROW" LIMIT 1', [jobId]);
    if (!paymentRows.length) {
      return res.status(400).json({ error: 'No payment in escrow to release' });
    }

    const payment = paymentRows[0];
    
    // Update payment status
    await queryAsync(`UPDATE payments SET status = 'RELEASED' WHERE id = ?`, [payment.id]);
    
    // Add payment amount to tasker's balance
    await queryAsync(`UPDATE users SET balance = balance + ? WHERE id = ?`, [payment.amount, job.assigned_tasker_id]);
    
    res.json({ success: true, paymentId: payment.id, status: 'RELEASED' });
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// POST withdraw tasker balance
router.post('/withdraw', auth, async (req, res) => {
  try {
    const userId = req.user.id;
    
    const userRows = await queryAsync('SELECT balance FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!userRows.length) return res.status(404).json({ error: 'User not found' });
    
    const balance = Number(userRows[0].balance);
    if (balance <= 0) {
      return res.status(400).json({ error: 'No balance to withdraw' });
    }
    
    // Mock withdrawal: set balance to 0
    await queryAsync(`UPDATE users SET balance = 0 WHERE id = ?`, [userId]);
    
    res.json({ success: true, withdrawnAmount: balance });
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

module.exports = router;
