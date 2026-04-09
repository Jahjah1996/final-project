require('dotenv').config();

const db = require('../db');

const CATEGORIES = [
  { name: 'Furniture Assembly', slug: 'furniture-assembly' },
  { name: 'Mounting and Installation', slug: 'mounting-and-installation' },
  { name: 'Cleaning', slug: 'cleaning' },
  { name: 'Home Repairs', slug: 'home-repairs' },
  { name: 'Moving Help', slug: 'moving-help' },
  { name: 'Delivery', slug: 'delivery' },
  { name: 'Plumbing', slug: 'plumbing' },
  { name: 'Electrical', slug: 'electrical' },
  { name: 'Painting', slug: 'painting' },
  { name: 'Outdoor Work', slug: 'outdoor-work' }
];

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });
}

function makeProfile(tasker) {
  const id = Number(tasker.id);
  const firstName = (tasker.full_name || 'Tasker').split(' ')[0];

  const hourlyRate = 20 + (id % 9) * 5;
  const rating = (4 + ((id % 10) * 0.07)).toFixed(2);
  const completedTasks = 8 + (id % 15) * 3;

  const bio = `${firstName} is a verified tasker focused on reliable service, clear communication, and on-time delivery.`;

  return {
    bio,
    hourlyRate,
    rating: Number(rating),
    completedTasks,
    avatarUrl: id % 2 === 0 ? '/assets/default_tasker_1.png' : '/assets/default_tasker_2.png'
  };
}

async function ensureCategories() {
  for (const category of CATEGORIES) {
    await queryAsync(
      `
        INSERT INTO categories (name, slug)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE
          name = VALUES(name),
          slug = VALUES(slug)
      `,
      [category.name, category.slug]
    );
  }

  return queryAsync(`SELECT id, name, slug FROM categories ORDER BY id ASC`);
}

async function ensureTaskerProfile(tasker) {
  const profile = makeProfile(tasker);
  await queryAsync(
    `
      INSERT INTO tasker_profiles (
        user_id,
        bio,
        hourly_rate,
        rating,
        completed_tasks,
        avatar_url
      )
      VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        bio = VALUES(bio),
        hourly_rate = VALUES(hourly_rate),
        rating = VALUES(rating),
        completed_tasks = VALUES(completed_tasks),
        avatar_url = VALUES(avatar_url)
    `,
    [
      tasker.id,
      profile.bio,
      profile.hourlyRate,
      profile.rating,
      profile.completedTasks,
      profile.avatarUrl
    ]
  );
}

async function ensureTaskerCategories(taskerId, categories) {
  const existing = await queryAsync(
    `SELECT category_id FROM tasker_categories WHERE tasker_id = ?`,
    [taskerId]
  );

  const assigned = new Set(existing.map((row) => Number(row.category_id)));

  if (assigned.size >= 2) return;

  const primary = categories[taskerId % categories.length];
  const secondary = categories[(taskerId + 3) % categories.length];

  const desired = [primary?.id, secondary?.id].filter(Boolean);
  for (const categoryId of desired) {
    if (assigned.has(categoryId)) continue;

    await queryAsync(
      `INSERT IGNORE INTO tasker_categories (tasker_id, category_id) VALUES (?, ?)`,
      [taskerId, categoryId]
    );
    assigned.add(categoryId);
  }
}

async function run() {
  try {
    const categories = await ensureCategories();

    const taskers = await queryAsync(
      `
        SELECT id, full_name
        FROM users
        WHERE UPPER(role) = 'TASKER'
        ORDER BY id ASC
      `
    );

    if (!taskers.length) {
      console.log('No TASKER users found. Categories were seeded.');
      db.end();
      return;
    }

    for (const tasker of taskers) {
      await ensureTaskerProfile(tasker);
      await ensureTaskerCategories(Number(tasker.id), categories);
    }

    console.log(`Seeded categories and profiles for ${taskers.length} tasker(s).`);
    db.end();
  } catch (err) {
    console.error('Tasker seed failed:', err.message);
    console.error('Run: npm run migrate:taskers first if tables are missing.');
    db.end();
    process.exitCode = 1;
  }
}

run();
