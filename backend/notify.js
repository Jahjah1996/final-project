/**
 * notify.js — fire-and-forget notification helper
 *
 * Usage (inside any route):
 *   const { createNotification } = require('../notify');
 *   createNotification({ userId, type, title, body, link });
 *
 * Errors are swallowed so a notification failure never breaks the main response.
 */
const db = require('./db');
const { sendEmail } = require('./emailService');

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

/**
 * @param {object} opts
 * @param {number}  opts.userId  — recipient user id
 * @param {string}  opts.type   — e.g. 'NEW_APPLICATION' | 'HIRED' | 'NEW_MESSAGE' | 'JOB_COMPLETED'
 * @param {string}  opts.title  — short title shown in notification
 * @param {string} [opts.body]  — optional longer text
 * @param {string} [opts.link]  — optional frontend path e.g. '/jobs/3'
 */
async function createNotification({ userId, type, title, body = null, link = null }) {
  try {
    // 1. Core notification row
    await queryAsync(
      `INSERT INTO notifications (user_id, type, title, body, link)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, type, title, body || null, link || null]
    );

    // 2. Automated email dispatch
    const userRows = await queryAsync(`SELECT email, full_name FROM users WHERE id = ? LIMIT 1`, [userId]);
    if (userRows.length) {
      const { email, full_name } = userRows[0];

      const htmlBody = `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; padding: 20px;">
          <h2 style="color: #2e7d32; margin-top: 0;">TradeConnect Notification</h2>
          <p>Hi ${full_name},</p>
          <p><strong>${title}</strong></p>
          ${body ? `<p style="padding: 12px; background: #f5f5f5; border-radius: 4px; font-style: italic;">${body}</p>` : ''}
          ${link ? `<p style="margin-top: 24px;"><a href="http://localhost:4200${link}" style="display: inline-block; background: #2e7d32; color: #fff; text-decoration: none; padding: 10px 16px; border-radius: 6px; font-weight: bold;">View Details</a></p>` : ''}
          <p style="margin-top: 32px; font-size: 12px; color: #757575;">This is an automated message from the TradeConnect platform. Please do not reply.</p>
        </div>
      `;

      await sendEmail(email, title, body || title, htmlBody);
    }
  } catch (err) {
    // Non-fatal — log but never crash the caller
    console.error('[notify] Failed to create notification:', err.message);
  }
}

module.exports = { createNotification };
