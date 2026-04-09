require('dotenv').config();

const bcrypt = require('bcrypt');
const db = require('../db');

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

async function ensureUser({ full_name, email, password, role }) {
  const rows = await queryAsync(`SELECT id, email FROM users WHERE email = ? LIMIT 1`, [email]);
  if (rows.length) return Number(rows[0].id);

  const hashed = await bcrypt.hash(password, 10);
  const result = await queryAsync(
    `INSERT INTO users (full_name, email, password, role) VALUES (?, ?, ?, ?)`,
    [full_name, email, hashed, role]
  );
  return Number(result.insertId);
}

async function ensureJob({ title, description, budget, location, owner_id }) {
  const rows = await queryAsync(
    `SELECT id FROM jobs WHERE owner_id = ? AND title = ? LIMIT 1`,
    [owner_id, title]
  );
  if (rows.length) return Number(rows[0].id);

  const result = await queryAsync(
    `INSERT INTO jobs (title, description, budget, location, status, owner_id)
     VALUES (?, ?, ?, ?, 'OPEN', ?)`,
    [title, description, Number(budget), location || null, owner_id]
  );
  return Number(result.insertId);
}

async function ensureTool({ name, description, price, type, owner_id }) {
  const rows = await queryAsync(
    `SELECT id FROM tools WHERE owner_id = ? AND name = ? LIMIT 1`,
    [owner_id, name]
  );
  if (rows.length) return Number(rows[0].id);

  const result = await queryAsync(
    `INSERT INTO tools (name, description, price, type, owner_id) VALUES (?, ?, ?, ?, ?)`,
    [name, description, Number(price), type, owner_id]
  );
  return Number(result.insertId);
}

async function ensureConversation({ job_id, tool_id, buyer_id, seller_id }) {
  const rows = await queryAsync(
    `SELECT id FROM conversations
     WHERE job_id <=> ? AND tool_id <=> ? AND buyer_id = ? AND seller_id = ?
     LIMIT 1`,
    [job_id || null, tool_id || null, buyer_id, seller_id]
  );
  if (rows.length) return Number(rows[0].id);

  const result = await queryAsync(
    `INSERT INTO conversations (job_id, tool_id, buyer_id, seller_id) VALUES (?, ?, ?, ?)`,
    [job_id || null, tool_id || null, buyer_id, seller_id]
  );
  return Number(result.insertId);
}

async function addMessageIfNeeded({ conversation_id, sender_id, message }) {
  const existing = await queryAsync(
    `SELECT id FROM messages
     WHERE conversation_id = ? AND sender_id = ? AND message = ? LIMIT 1`,
    [conversation_id, sender_id, message]
  );
  if (existing.length) return;
  await queryAsync(
    `INSERT INTO messages (conversation_id, sender_id, message) VALUES (?, ?, ?)`,
    [conversation_id, sender_id, message]
  );
}

async function run() {
  try {
    const demoPassword = process.env.SEED_DEMO_PASSWORD || 'password123';

    // ── Users ────────────────────────────────────────────────────────
    const customerId = await ensureUser({
      full_name: 'Demo Customer',
      email: 'customer@demo.local',
      password: demoPassword,
      role: 'CUSTOMER'
    });

    const tasker1Id = await ensureUser({
      full_name: 'Demo Tasker',
      email: 'tasker@demo.local',
      password: demoPassword,
      role: 'TASKER'
    });

    const tasker2Id = await ensureUser({
      full_name: 'Alex Rivera',
      email: 'tasker2@demo.local',
      password: demoPassword,
      role: 'TASKER'
    });

    // ── Jobs (posted by customer) ─────────────────────────────────────
    const job1Id = await ensureJob({
      title: 'Assemble IKEA desk',
      description: 'Need help assembling a large corner desk. All hardware included. Should take about 1-2 hours.',
      budget: 75,
      location: 'Downtown',
      owner_id: customerId
    });

    const job2Id = await ensureJob({
      title: 'Fix leaky kitchen faucet',
      description: 'Kitchen faucet is dripping constantly. Need a licensed plumber or someone experienced with basic plumbing. Parts already purchased.',
      budget: 120,
      location: 'Midtown',
      owner_id: customerId
    });

    const job3Id = await ensureJob({
      title: 'Move furniture to new apartment',
      description: 'Moving a 1-bedroom apartment worth of furniture 3 miles. Have a sofa, bed frame, dresser, and 15 boxes. Need 2 people for ~4 hours.',
      budget: 200,
      location: 'Eastside',
      owner_id: customerId
    });

    const job4Id = await ensureJob({
      title: 'Paint bedroom walls (2 coats)',
      description: 'Medium-sized bedroom, roughly 12x14ft. Walls need two coats — colour is already chosen (warm beige). Paint and supplies will be provided.',
      budget: 180,
      location: 'Westpark',
      owner_id: customerId
    });

    // ── Tools (listed by taskers) ─────────────────────────────────────
    const tool1Id = await ensureTool({
      name: 'Power Drill (18V)',
      description: 'Reliable cordless drill, includes a full bit set. Great for furniture assembly and mounting. Available daily or weekly.',
      price: 15,
      type: 'RENT',
      owner_id: tasker1Id
    });

    const tool2Id = await ensureTool({
      name: 'Pressure Washer (2000 PSI)',
      description: 'Electric pressure washer, perfect for driveways, decks, and siding. Includes 3 nozzle attachments.',
      price: 35,
      type: 'RENT',
      owner_id: tasker1Id
    });

    const tool3Id = await ensureTool({
      name: 'Moving Dolly + Furniture Straps',
      description: 'Heavy-duty appliance dolly with adjustable straps. Rated for 800 lbs. Ideal for moving appliances and heavy furniture.',
      price: 20,
      type: 'RENT',
      owner_id: tasker2Id
    });

    // ── Conversation 1: tasker1 → customer about IKEA desk job ───────
    const convo1Id = await ensureConversation({
      job_id: job1Id,
      tool_id: null,
      buyer_id: tasker1Id,
      seller_id: customerId
    });

    await addMessageIfNeeded({
      conversation_id: convo1Id,
      sender_id: tasker1Id,
      message: 'Hi! I can help with the desk assembly. When would you like to schedule it?'
    });
    await addMessageIfNeeded({
      conversation_id: convo1Id,
      sender_id: customerId,
      message: 'Tomorrow afternoon works. How long do you expect it to take?'
    });
    await addMessageIfNeeded({
      conversation_id: convo1Id,
      sender_id: tasker1Id,
      message: 'About 1.5 hours for that size desk. I bring my own tools so no prep needed on your end.'
    });
    await addMessageIfNeeded({
      conversation_id: convo1Id,
      sender_id: customerId,
      message: 'Perfect, let\'s do 2pm tomorrow.'
    });

    // ── Conversation 2: customer → tasker1 about Power Drill ─────────
    const convo2Id = await ensureConversation({
      job_id: null,
      tool_id: tool1Id,
      buyer_id: customerId,
      seller_id: tasker1Id
    });

    await addMessageIfNeeded({
      conversation_id: convo2Id,
      sender_id: customerId,
      message: 'Is the drill available this weekend?'
    });
    await addMessageIfNeeded({
      conversation_id: convo2Id,
      sender_id: tasker1Id,
      message: 'Yes, Saturday is open. I can drop it off Friday evening if that helps.'
    });
    await addMessageIfNeeded({
      conversation_id: convo2Id,
      sender_id: customerId,
      message: 'That would be great, thanks!'
    });

    // ── Conversation 3: customer → tasker2 about moving job ──────────
    const convo3Id = await ensureConversation({
      job_id: job3Id,
      tool_id: null,
      buyer_id: tasker2Id,
      seller_id: customerId
    });

    await addMessageIfNeeded({
      conversation_id: convo3Id,
      sender_id: tasker2Id,
      message: 'I have a van and can bring a helper. Is the new place on the same floor or do we need stairs?'
    });
    await addMessageIfNeeded({
      conversation_id: convo3Id,
      sender_id: customerId,
      message: 'New place is 2nd floor, elevator available. Old place is ground floor.'
    });
    await addMessageIfNeeded({
      conversation_id: convo3Id,
      sender_id: tasker2Id,
      message: 'Easy! We should be able to wrap it up in under 3 hours. When works for you?'
    });

    console.log('Core seed completed.');
    console.log('Demo logins:');
    console.log(`  Customer : customer@demo.local  / ${demoPassword}`);
    console.log(`  Tasker 1 : tasker@demo.local    / ${demoPassword}`);
    console.log(`  Tasker 2 : tasker2@demo.local   / ${demoPassword}`);
    console.log('');
    console.log('Seeded:');
    console.log(`  ${4} jobs (all OPEN), ${3} tools, ${3} conversations with messages`);

    db.end();
  } catch (err) {
    console.error('Core seed failed:', err.message);
    db.end();
    process.exitCode = 1;
  }
}

run();
