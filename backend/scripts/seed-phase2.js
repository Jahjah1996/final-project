/**
 * seed-phase2.js
 *
 * Seeds job-application lifecycle data so the apply → hire flow has
 * realistic demo state out of the box. Safe to re-run (idempotent).
 *
 * Requires: npm run setup:core and npm run migrate:phase2 to have run first.
 */
require('dotenv').config();

const db = require('../db');

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

async function getUserByEmail(email) {
  const rows = await queryAsync('SELECT id, full_name, role FROM users WHERE email = ? LIMIT 1', [email]);
  return rows[0] || null;
}

async function getJobByTitle(title, ownerId) {
  const rows = await queryAsync(
    'SELECT id, status FROM jobs WHERE title = ? AND owner_id = ? LIMIT 1',
    [title, ownerId]
  );
  return rows[0] || null;
}

async function ensureApplication({ jobId, taskerId, message, status }) {
  const existing = await queryAsync(
    'SELECT id, status FROM job_applications WHERE job_id = ? AND tasker_id = ? LIMIT 1',
    [jobId, taskerId]
  );
  if (existing.length) {
    // Update status if needed
    if (existing[0].status !== status) {
      await queryAsync('UPDATE job_applications SET status = ? WHERE id = ?', [status, existing[0].id]);
    }
    return existing[0].id;
  }
  const result = await queryAsync(
    'INSERT INTO job_applications (job_id, tasker_id, message, status) VALUES (?, ?, ?, ?)',
    [jobId, taskerId, message || null, status]
  );
  return result.insertId;
}

async function ensureHiredJob({ jobId, taskerId }) {
  const rows = await queryAsync('SELECT id, status, assigned_tasker_id FROM jobs WHERE id = ? LIMIT 1', [jobId]);
  if (!rows.length) return;
  const job = rows[0];
  // Only assign if still OPEN (don't overwrite existing assignments)
  if ((job.status || 'OPEN') === 'OPEN' && !job.assigned_tasker_id) {
    await queryAsync(
      `UPDATE jobs
       SET assigned_tasker_id = ?, status = 'IN_PROGRESS', hired_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [taskerId, jobId]
    );
  }
}

async function ensureConversationForJob({ jobId, buyerId, sellerId }) {
  const existing = await queryAsync(
    `SELECT id FROM conversations
     WHERE job_id <=> ? AND tool_id <=> NULL AND buyer_id = ? AND seller_id = ?
     LIMIT 1`,
    [jobId, buyerId, sellerId]
  );
  if (existing.length) return existing[0].id;

  const result = await queryAsync(
    'INSERT INTO conversations (job_id, tool_id, buyer_id, seller_id) VALUES (?, NULL, ?, ?)',
    [jobId, buyerId, sellerId]
  );
  return result.insertId;
}

async function addMessageIfNeeded({ conversationId, senderId, message }) {
  const existing = await queryAsync(
    'SELECT id FROM messages WHERE conversation_id = ? AND sender_id = ? AND message = ? LIMIT 1',
    [conversationId, senderId, message]
  );
  if (existing.length) return;
  await queryAsync(
    'INSERT INTO messages (conversation_id, sender_id, message) VALUES (?, ?, ?)',
    [conversationId, senderId, message]
  );
}

async function run() {
  try {
    // ── Verify phase2 tables exist ──────────────────────────────────
    const tableCheck = await queryAsync(
      `SELECT COUNT(*) AS cnt FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name = 'job_applications'`
    );
    if (!tableCheck[0].cnt) {
      console.error('job_applications table is missing. Run: npm run migrate:phase2 first.');
      db.end();
      process.exitCode = 1;
      return;
    }

    // ── Resolve demo users ───────────────────────────────────────────
    const customer  = await getUserByEmail('customer@demo.local');
    const tasker1   = await getUserByEmail('tasker@demo.local');
    const tasker2   = await getUserByEmail('tasker2@demo.local');

    if (!customer || !tasker1) {
      console.error('Demo users not found. Run: npm run seed:core first.');
      db.end();
      process.exitCode = 1;
      return;
    }

    // ── Scenario 1: tasker1 APPLIED to "Fix leaky kitchen faucet" ───
    const appliedJob = await getJobByTitle('Fix leaky kitchen faucet', customer.id);
    if (appliedJob) {
      await ensureApplication({
        jobId: appliedJob.id,
        taskerId: tasker1.id,
        message: "Hi! I'm a licensed plumber with 5+ years experience. I can fix this quickly.",
        status: 'APPLIED'
      });
      console.log(`  → tasker1 applied to job: "${appliedJob.id}" (APPLIED)`);
    }

    // ── Scenario 2: tasker1 HIRED on "Assemble IKEA desk" ──────────
    const hiredJob = await getJobByTitle('Assemble IKEA desk', customer.id);
    if (hiredJob) {
      await ensureApplication({
        jobId: hiredJob.id,
        taskerId: tasker1.id,
        message: 'I can do this today — I have all the tools needed.',
        status: 'HIRED'
      });
      await ensureHiredJob({ jobId: hiredJob.id, taskerId: tasker1.id });

      // Reject any other applicants (tasker2 if present)
      if (tasker2) {
        await ensureApplication({
          jobId: hiredJob.id,
          taskerId: tasker2.id,
          message: 'Happy to help with assembly!',
          status: 'REJECTED'
        });
      }

      // Create conversation for hired job
      const convoId = await ensureConversationForJob({
        jobId: hiredJob.id,
        buyerId: tasker1.id,
        sellerId: customer.id
      });
      await addMessageIfNeeded({
        conversationId: convoId,
        senderId: customer.id,
        message: "Great, you're hired! Can you come Thursday at 2pm?"
      });
      await addMessageIfNeeded({
        conversationId: convoId,
        senderId: tasker1.id,
        message: 'Thursday at 2pm works perfectly. See you then!'
      });
      console.log(`  → tasker1 hired on job: "${hiredJob.id}" (IN_PROGRESS)`);
    }

    // ── Scenario 3: tasker2 APPLIED to "Move furniture to new apartment" ─
    if (tasker2) {
      const movingJob = await getJobByTitle('Move furniture to new apartment', customer.id);
      if (movingJob) {
        await ensureApplication({
          jobId: movingJob.id,
          taskerId: tasker2.id,
          message: "I have a van and a helper. We can get this done in half a day.",
          status: 'APPLIED'
        });
        console.log(`  → tasker2 applied to job: "${movingJob.id}" (APPLIED)`);
      }
    }

    console.log('\nPhase 2 seed completed.');
    console.log('Demo job states:');
    console.log('  - "Assemble IKEA desk"            → IN_PROGRESS (tasker hired)');
    console.log('  - "Fix leaky kitchen faucet"       → OPEN (tasker applied, pending hire)');
    console.log('  - "Move furniture to new apartment"→ OPEN (tasker2 applied, pending hire)');
    db.end();
  } catch (err) {
    console.error('Phase 2 seed failed:', err.message);
    db.end();
    process.exitCode = 1;
  }
}

run();
