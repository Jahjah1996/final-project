const express = require('express');
const router = express.Router();
const db = require('../db');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { sendEmail } = require('../emailService');
const auth = require('../middleware/auth');

const JWT_SECRET = process.env.JWT_SECRET || 'your_secret_key';
const APP_ROLES = ['CUSTOMER', 'TASKER'];
const ROLE_ALIASES = {
  USER: 'CUSTOMER'
};

let cachedRoleConfig = null;

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

function parseEnumValues(enumType) {
  const match = /^enum\((.*)\)$/i.exec(enumType || '');
  if (!match) return [];
  return match[1]
    .split(',')
    .map((v) => v.trim().replace(/^'(.*)'$/, '$1'))
    .filter(Boolean);
}

function normalizeRole(role) {
  if (!role || typeof role !== 'string') return '';
  const upper = role.trim().toUpperCase();
  return ROLE_ALIASES[upper] || upper;
}

function buildRoleConfig(allowedDbRoles) {
  const dbRoleByCanonical = {};

  for (const dbRole of allowedDbRoles) {
    const canonical = normalizeRole(dbRole);
    if (APP_ROLES.includes(canonical) && !dbRoleByCanonical[canonical]) {
      dbRoleByCanonical[canonical] = dbRole;
    }
  }

  if (!Object.keys(dbRoleByCanonical).length) {
    dbRoleByCanonical.CUSTOMER = allowedDbRoles[0] || 'CUSTOMER';
  }

  const allowedCanonicalRoles = Object.keys(dbRoleByCanonical);
  const defaultCanonicalRole = allowedCanonicalRoles.includes('CUSTOMER')
    ? 'CUSTOMER'
    : allowedCanonicalRoles[0];

  return {
    allowedDbRoles,
    allowedCanonicalRoles,
    dbRoleByCanonical,
    defaultCanonicalRole
  };
}

async function getRoleConfig() {
  if (cachedRoleConfig) return cachedRoleConfig;

  const rows = await queryAsync("SHOW COLUMNS FROM users LIKE 'role'");
  const enumType = rows?.[0]?.Type || '';
  const allowedDbRoles = parseEnumValues(enumType);

  if (!allowedDbRoles.length) {
    cachedRoleConfig = buildRoleConfig(APP_ROLES);
    return cachedRoleConfig;
  }

  cachedRoleConfig = buildRoleConfig(allowedDbRoles);
  return cachedRoleConfig;
}

function pickRole(inputRole, roleConfig) {
  const normalizedInput = normalizeRole(inputRole);
  const canonicalRole = normalizedInput || roleConfig.defaultCanonicalRole;
  const dbRole = roleConfig.dbRoleByCanonical[canonicalRole];

  if (!dbRole) {
    return { ok: false, allowedRoles: roleConfig.allowedCanonicalRoles };
  }

  return {
    ok: true,
    canonicalRole,
    dbRole
  };
}

router.post('/register', async (req, res) => {
  try {
    const { full_name, name, email, password, role, avatar_url, qualifications } = req.body;
    const normalizedFullName = (full_name || name || '').trim();

    if (!normalizedFullName || !email || !password) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const roleConfig = await getRoleConfig();
    const selectedRole = pickRole(role, roleConfig);
    if (!selectedRole.ok) {
      return res.status(400).json({
        error: 'Invalid role value',
        allowed_roles: roleConfig.allowedCanonicalRoles
      });
    }

    if (selectedRole.canonicalRole === 'TASKER' && (!qualifications || !qualifications.trim())) {
      return res.status(400).json({ error: 'Qualifications are required for Tasker registration.' });
    }

    // (Removed strict backend requirement for Tasker profile photo)

    const hashedPassword = await bcrypt.hash(password, 10);
    const approvalStatus = selectedRole.canonicalRole === 'TASKER' ? 'PENDING' : 'APPROVED';

    const sql = `
      INSERT INTO users (full_name, email, password, role, approval_status)
      VALUES (?, ?, ?, ?, ?)
    `;

    db.query(
      sql,
      [normalizedFullName, email, hashedPassword, selectedRole.dbRole, approvalStatus],
      (err, result) => {
        if (err) {
          if (err.code === 'ER_DUP_ENTRY' || err.errno === 1062) {
            return res.status(400).json({ error: 'This email is already registered.' });
          }
          if (err.code === 'ER_WARN_DATA_TRUNCATED' || err.errno === 1265) {
            return res.status(400).json({
              error: 'Invalid role value',
              allowed_roles: roleConfig.allowedCanonicalRoles
            });
          }
          return res.status(500).json({ error: err.message });
        }

        const newUserId = result.insertId;

        const sendResponse = () => {
          res.status(201).json({
            message: 'User registered successfully',
            user: {
              id: newUserId,
              full_name: normalizedFullName,
              email,
              role: selectedRole.canonicalRole
            }
          });
        };

        if (selectedRole.canonicalRole === 'TASKER') {
          const defaultAvatars = ['/assets/default_tasker_1.png', '/assets/default_tasker_2.png'];
          let finalAvatarUrl = (avatar_url || '').trim();
          if (!finalAvatarUrl) {
            finalAvatarUrl = defaultAvatars[Math.floor(Math.random() * defaultAvatars.length)];
          }
          const profileSql = `INSERT INTO tasker_profiles (user_id, avatar_url, qualifications) VALUES (?, ?, ?)`;
          db.query(profileSql, [newUserId, finalAvatarUrl, qualifications.trim()], (profileErr) => {
            if (profileErr) console.error('Failed to create tasker profile:', profileErr);
            sendResponse();
          });
        } else if (selectedRole.canonicalRole === 'CUSTOMER') {
          const profileSql = `INSERT INTO customer_profiles (user_id) VALUES (?)`;
          db.query(profileSql, [newUserId], (profileErr) => {
            if (profileErr) console.error('Failed to create customer profile:', profileErr);
            sendResponse();
          });
        } else {
          sendResponse();
        }
      }
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const sql = `SELECT * FROM users WHERE email = ?`;

  db.query(sql, [email], async (err, results) => {
    if (err) return res.status(500).json({ error: err.message });

    if (!results.length) {
      return res.status(401).json({ error: 'User not found' });
    }

    const user = results[0];
    const storedHash = user.password || user.PASSWORD || user.password_hash;

    if (!storedHash || typeof storedHash !== 'string') {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    let isMatch = false;
    try {
      isMatch = await bcrypt.compare(password, storedHash);
    } catch (compareErr) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid password' });
    }

    if (user.suspended) {
      return res.status(403).json({ error: 'Your account has been suspended. Please contact support.' });
    }

    const canonicalRole = normalizeRole(user.role) || 'CUSTOMER';

    if (canonicalRole === 'TASKER') {
      if (user.approval_status === 'PENDING') {
        return res.status(403).json({ error: 'Your account is pending approval by an administrator.' });
      }
      if (user.approval_status === 'REJECTED') {
        return res.status(403).json({ error: 'Your tasker application has been rejected. Please contact support.' });
      }
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: canonicalRole },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: canonicalRole
      }
    });
  });
});

// POST /api/users/forgot-password
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const userRows = await queryAsync('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
    if (!userRows.length) {
      // Return 200 even if not found to prevent email enumeration
      return res.json({ message: 'If an account with that email exists, we sent a password reset link.' });
    }
    const user = userRows[0];

    // Generate secure token
    const token = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const expiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await queryAsync('UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?', [hashedToken, expiry, user.id]);

    const resetLink = `http://localhost:4200/reset-password?token=${token}`;
    const mailText = `You requested a password reset. Click the following link to reset your password within 1 hour: ${resetLink}`;
    const mailHtml = `<p>You requested a password reset. Click the following link to reset your password within 1 hour:</p><p><a href="${resetLink}">${resetLink}</a></p>`;

    await sendEmail(user.email, 'TradeConnect - Password Reset Request', mailText, mailHtml);

    res.json({ message: 'If an account with that email exists, we sent a password reset link.' });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/users/reset-password
router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) return res.status(400).json({ error: 'Token and newPassword are required' });

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const userRows = await queryAsync('SELECT * FROM users WHERE reset_token = ? AND reset_token_expiry > NOW() LIMIT 1', [hashedToken]);
    if (!userRows.length) return res.status(400).json({ error: 'Invalid or expired token' });

    const user = userRows[0];
    const newHash = await bcrypt.hash(newPassword, 10);

    await queryAsync('UPDATE users SET password = ?, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?', [newHash, user.id]);

    res.json({ message: 'Password successfully reset' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/users/pending-taskers
router.get('/pending-taskers', auth, async (req, res) => {
  if ((req.user.role || '').toUpperCase() !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access only' });
  }
  try {
    const rows = await queryAsync(`
      SELECT 
        u.id, u.full_name, u.email, u.created_at, 
        tp.qualifications, tp.avatar_url 
      FROM users u
      JOIN tasker_profiles tp ON tp.user_id = u.id
      WHERE u.role = 'TASKER' AND u.approval_status = 'PENDING'
      ORDER BY u.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error('Pending taskers list error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/users/approve/:id
router.patch('/approve/:id', auth, async (req, res) => {
  if ((req.user.role || '').toUpperCase() !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access only' });
  }
  try {
    const userId = Number(req.params.id);
    const userRows = await queryAsync('SELECT * FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!userRows.length) return res.status(404).json({ error: 'User not found' });
    const user = userRows[0];

    if (user.approval_status !== 'PENDING') {
      return res.status(400).json({ error: 'User is not pending approval' });
    }

    await queryAsync('UPDATE users SET approval_status = "APPROVED" WHERE id = ?', [userId]);

    const mailText = `Good news! Your TradeConnect Tasker application has been approved. You can now log in and start accepting jobs.`;
    const mailHtml = `<p>Good news! Your TradeConnect Tasker application has been <strong>approved</strong>.</p><p>You can now log in and start accepting jobs on the platform.</p>`;
    await sendEmail(user.email, 'TradeConnect - Application Approved!', mailText, mailHtml);

    res.json({ success: true, message: 'User approved' });
  } catch (err) {
    console.error('Approve tasker error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/users/reject/:id
router.patch('/reject/:id', auth, async (req, res) => {
  if ((req.user.role || '').toUpperCase() !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access only' });
  }
  try {
    const userId = Number(req.params.id);
    const userRows = await queryAsync('SELECT * FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!userRows.length) return res.status(404).json({ error: 'User not found' });
    
    await queryAsync('UPDATE users SET approval_status = "REJECTED" WHERE id = ?', [userId]);

    res.json({ success: true, message: 'User rejected' });
  } catch (err) {
    console.error('Reject tasker error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
