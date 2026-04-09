const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');
const { createNotification } = require('../notify');

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

async function getConversationById(conversationId) {
  const rows = await queryAsync(
    `
      SELECT *
      FROM conversations
      WHERE id = ?
      LIMIT 1
    `,
    [conversationId]
  );
  return rows[0] || null;
}

function getCounterpartyId(body, requesterId) {
  const rawCandidates = [body.other_user_id, body.seller_id, body.buyer_id];

  for (const candidate of rawCandidates) {
    const parsed = Number(candidate);
    if (!Number.isInteger(parsed) || parsed <= 0) continue;
    if (parsed !== requesterId) return parsed;
  }

  return null;
}

async function resolveConversationParties({ job_id, tool_id, requesterId, counterpartyId }) {
  if (job_id) {
    const jobRows = await queryAsync('SELECT id, owner_id FROM jobs WHERE id = ? LIMIT 1', [job_id]);
    if (!jobRows.length) return { error: { status: 404, payload: { error: 'Job not found' } } };

    const sellerId = Number(jobRows[0].owner_id);
    if (!sellerId) {
      return { error: { status: 400, payload: { error: 'Job owner is missing' } } };
    }

    if (requesterId === sellerId) {
      if (!counterpartyId || counterpartyId === sellerId) {
        return {
          error: {
            status: 400,
            payload: { error: 'Counterparty is required when owner starts a conversation' }
          }
        };
      }
      return { buyerId: counterpartyId, sellerId };
    }

    return { buyerId: requesterId, sellerId };
  }

  if (tool_id) {
    const toolRows = await queryAsync(
      'SELECT id, owner_id, seller_id FROM tools WHERE id = ? LIMIT 1',
      [tool_id]
    );
    if (!toolRows.length) return { error: { status: 404, payload: { error: 'Tool not found' } } };

    const row = toolRows[0];
    const sellerId = Number(row.owner_id || row.seller_id);

    if (!sellerId) {
      return { error: { status: 400, payload: { error: 'Tool owner is missing' } } };
    }

    if (requesterId === sellerId) {
      if (!counterpartyId || counterpartyId === sellerId) {
        return {
          error: {
            status: 400,
            payload: { error: 'Counterparty is required when owner starts a conversation' }
          }
        };
      }
      return { buyerId: counterpartyId, sellerId };
    }

    return { buyerId: requesterId, sellerId };
  }

  if (!counterpartyId) {
    return {
      error: {
        status: 400,
        payload: { error: 'A counterparty user is required' }
      }
    };
  }

  return { buyerId: requesterId, sellerId: counterpartyId };
}

router.post('/conversations', auth, async (req, res) => {
  try {
    const requesterId = Number(req.user.id);
    const jobId = req.body.job_id ? Number(req.body.job_id) : null;
    const toolId = req.body.tool_id ? Number(req.body.tool_id) : null;

    if (jobId && toolId) {
      return res.status(400).json({ error: 'Provide either job_id or tool_id, not both' });
    }

    const counterpartyId = getCounterpartyId(req.body, requesterId);
    const parties = await resolveConversationParties({
      job_id: jobId,
      tool_id: toolId,
      requesterId,
      counterpartyId
    });

    if (parties.error) {
      return res.status(parties.error.status).json(parties.error.payload);
    }

    const { buyerId, sellerId } = parties;
    if (buyerId === sellerId) {
      return res.status(400).json({ error: "You can't message yourself" });
    }

    const existing = await queryAsync(
      `
        SELECT *
        FROM conversations
        WHERE job_id <=> ? AND tool_id <=> ? AND buyer_id = ? AND seller_id = ?
        LIMIT 1
      `,
      [jobId, toolId, buyerId, sellerId]
    );

    if (existing.length) return res.json(existing[0]);

    const result = await queryAsync(
      `
        INSERT INTO conversations (job_id, tool_id, buyer_id, seller_id)
        VALUES (?, ?, ?, ?)
      `,
      [jobId, toolId, buyerId, sellerId]
    );

    res.status(201).json({
      id: result.insertId,
      job_id: jobId,
      tool_id: toolId,
      buyer_id: buyerId,
      seller_id: sellerId
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/inbox/:userId', auth, async (req, res) => {
  try {
    const requestedUserId = Number(req.params.userId);
    const authUserId = Number(req.user.id);

    if (requestedUserId !== authUserId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const rows = await queryAsync(
      `
        SELECT
          c.*,
          j.title AS job_title,
          t.name AS tool_name,
          (
            SELECT m.message
            FROM messages m
            WHERE m.conversation_id = c.id
            ORDER BY m.created_at DESC
            LIMIT 1
          ) AS last_message,
          (
            SELECT m.created_at
            FROM messages m
            WHERE m.conversation_id = c.id
            ORDER BY m.created_at DESC
            LIMIT 1
          ) AS last_message_at
        FROM conversations c
        LEFT JOIN jobs j ON j.id = c.job_id
        LEFT JOIN tools t ON t.id = c.tool_id
        WHERE c.buyer_id = ? OR c.seller_id = ?
        ORDER BY COALESCE(last_message_at, c.created_at) DESC
      `,
      [authUserId, authUserId]
    );

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/conversations/:conversationId', auth, async (req, res) => {
  try {
    const conversationId = Number(req.params.conversationId);
    const userId = Number(req.user.id);
    const conversation = await getConversationById(conversationId);

    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    if (conversation.buyer_id !== userId && conversation.seller_id !== userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const rows = await queryAsync(
      `
        SELECT *
        FROM messages
        WHERE conversation_id = ?
        ORDER BY created_at ASC
      `,
      [conversationId]
    );

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/conversations/:conversationId', auth, async (req, res) => {
  try {
    const conversationId = Number(req.params.conversationId);
    const senderId = Number(req.user.id);
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';

    if (!message) {
      return res.status(400).json({ error: 'message is required' });
    }

    const conversation = await getConversationById(conversationId);
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    if (conversation.buyer_id !== senderId && conversation.seller_id !== senderId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const result = await queryAsync(
      `
        INSERT INTO messages (conversation_id, sender_id, message)
        VALUES (?, ?, ?)
      `,
      [conversationId, senderId, message]
    );

    // Notify the other participant in the conversation
    const recipientId = conversation.buyer_id === senderId
      ? conversation.seller_id
      : conversation.buyer_id;
    createNotification({
      userId: recipientId,
      type: 'NEW_MESSAGE',
      title: 'New message',
      body: message.length > 80 ? message.slice(0, 80) + '…' : message,
      link: `/conversation/${conversationId}`
    });

    res.status(201).json({
      id: result.insertId,
      conversation_id: conversationId,
      sender_id: senderId,
      message
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


module.exports = router;
