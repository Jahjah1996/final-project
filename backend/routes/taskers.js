const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

function isMissingTableError(err) {
  return !!err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146);
}

function slugify(value) {
  return (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-');
}

function parseList(value) {
  return (value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const AVAILABILITY_WINDOW_OPTIONS = ['MORNING', 'AFTERNOON', 'EVENING', 'SATURDAY', 'SUNDAY'];

function parseAvailabilityWindows(value) {
  return [...new Set(
    parseList(value)
      .map((item) => item.toUpperCase())
      .filter((item) => AVAILABILITY_WINDOW_OPTIONS.includes(item))
  )];
}

function normalizeText(value) {
  return (value || '').toString().trim().toLowerCase();
}

function formatAvailabilityLabel(value) {
  const labels = {
    WEEKDAYS: 'Weekdays',
    WEEKENDS: 'Weekends',
    EVENINGS: 'Evenings',
    FLEXIBLE: 'Flexible'
  };

  return labels[(value || '').toString().trim().toUpperCase()] || 'Flexible';
}

function inferAvailabilityFromWindows(windows) {
  const values = Array.isArray(windows) ? windows : [];

  if (values.includes('SATURDAY') || values.includes('SUNDAY')) {
    return 'WEEKENDS';
  }

  if (values.includes('EVENING')) {
    return 'EVENINGS';
  }

  if (values.includes('MORNING') || values.includes('AFTERNOON')) {
    return 'WEEKDAYS';
  }

  return 'FLEXIBLE';
}

function buildTaskerRanking(row, criteria) {
  const categories = row.categories || [];
  const categoryQuery = normalizeText(criteria.category);
  const searchQuery = normalizeText(criteria.search);
  const cityQuery = normalizeText(criteria.city);
  const parishQuery = normalizeText(criteria.parish);
  const availabilityQuery = normalizeText(criteria.availability);
  const availabilityWindowQuery = normalizeText(criteria.availability_window);
  const availabilityWindows = Array.isArray(row.availability_windows) ? row.availability_windows : [];

  let score = 0;
  const reasons = [];

  if (categoryQuery) {
    const categoryMatched = categories.some((category) => {
      const idMatch = /^\d+$/.test(categoryQuery) && Number(category.id) === Number(categoryQuery);
      return (
        idMatch ||
        normalizeText(category.slug) === categoryQuery ||
        normalizeText(category.name) === categoryQuery
      );
    });

    if (categoryMatched) {
      score += 45;
      reasons.push('Matches your selected service');
    }
  }

  if (searchQuery) {
    const haystacks = [
      normalizeText(row.full_name),
      normalizeText(row.bio),
      ...categories.map((category) => normalizeText(category.name))
    ];
    const terms = searchQuery.split(/\s+/).filter(Boolean);
    let matchedTerms = 0;

    for (const term of terms) {
      if (haystacks.some((value) => value.includes(term))) {
        matchedTerms += 1;
      }
    }

    if (matchedTerms > 0) {
      score += Math.min(20, matchedTerms * 8);
      reasons.push('Fits your search');
    }
  }

  if (cityQuery && normalizeText(row.city).includes(cityQuery)) {
    score += 14;
    reasons.push(`Serves ${row.city}`);
  }

  if (parishQuery && normalizeText(row.parish).includes(parishQuery)) {
    score += 12;
    if (!reasons.some((reason) => reason.includes('Serves'))) {
      reasons.push(`Works in ${row.parish}`);
    }
  }

  if (availabilityQuery) {
    const availability = normalizeText(row.availability);
    if (availability === availabilityQuery) {
      score += 10;
      reasons.push(`Available ${formatAvailabilityLabel(row.availability).toLowerCase()}`);
    } else if (availability === 'flexible') {
      score += 6;
      reasons.push('Flexible schedule');
    }
  }

  if (availabilityWindowQuery && availabilityWindows.some((window) => normalizeText(window) === availabilityWindowQuery)) {
    score += 12;
    reasons.push('Matches your preferred time');
  }

  const rating = Number(row.rating || 0);
  const completedTasks = Number(row.completed_tasks || 0);
  const hourlyRate = Number(row.hourly_rate || 0);

  score += Math.min(20, rating * 4);
  score += Math.min(10, completedTasks / 5);

  if (hourlyRate > 0) {
    score += Math.max(0, 8 - Math.min(8, hourlyRate / 25));
  }

  if (!reasons.length) {
    if (rating >= 4.5) {
      reasons.push('Top-rated tasker');
    } else if (completedTasks >= 10) {
      reasons.push('Strong track record');
    } else if (hourlyRate > 0) {
      reasons.push('Competitive hourly rate');
    } else {
      reasons.push('Ready for new jobs');
    }
  }

  return {
    ranking_score: Number(score.toFixed(1)),
    ranking_reason: reasons[0]
  };
}

function sortTaskers(taskers, sort) {
  const compareText = (left, right) => left.localeCompare(right);

  const sorts = {
    best_match: (left, right) =>
      right.ranking_score - left.ranking_score ||
      right.rating - left.rating ||
      right.completed_tasks - left.completed_tasks ||
      left.hourly_rate - right.hourly_rate ||
      compareText(left.full_name, right.full_name),
    rating: (left, right) =>
      right.rating - left.rating ||
      right.completed_tasks - left.completed_tasks ||
      left.hourly_rate - right.hourly_rate ||
      compareText(left.full_name, right.full_name),
    price_asc: (left, right) =>
      left.hourly_rate - right.hourly_rate ||
      right.rating - left.rating ||
      compareText(left.full_name, right.full_name),
    price_desc: (left, right) =>
      right.hourly_rate - left.hourly_rate ||
      right.rating - left.rating ||
      compareText(left.full_name, right.full_name),
    tasks: (left, right) =>
      right.completed_tasks - left.completed_tasks ||
      right.rating - left.rating ||
      compareText(left.full_name, right.full_name)
  };

  const sorter = sorts[sort] || sorts.best_match;
  return [...taskers].sort(sorter);
}

function normalizeTaskerRow(row) {
  const categoryIds = parseList(row.category_ids).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0);
  const categoryNames = parseList(row.category_names);
  const categorySlugs = parseList(row.category_slugs);
  const categoryCount = Math.max(categoryIds.length, categoryNames.length, categorySlugs.length);

  const categories = [];
  for (let i = 0; i < categoryCount; i += 1) {
    const name = categoryNames[i] || '';
    const slug = categorySlugs[i] || slugify(name);
    const id = categoryIds[i] || null;
    if (!name && !id) continue;
    categories.push({ id, name, slug });
  }

  return {
    id: Number(row.id),
    full_name: row.full_name,
    email: row.email || '',
    balance: Number(row.balance || 0),
    bio: row.bio || '',
    hourly_rate: Number(row.hourly_rate || 0),
    rating: Number(row.rating || 0),
    completed_tasks: Number(row.completed_tasks || 0),
    avatar_url: row.avatar_url || '',
    city: row.city || '',
    parish: row.parish || '',
    service_radius_km: Number(row.service_radius_km || 0),
    availability: row.availability || 'FLEXIBLE',
    availability_windows: parseAvailabilityWindows(row.availability_windows),
    review_count: Number(row.review_count || 0),
    recent_review_comment: row.recent_review_comment || '',
    recent_review_rating: Number(row.recent_review_rating || 0),
    recent_review_reviewer_name: row.recent_review_reviewer_name || '',
    ranking_score: Number(row.ranking_score || 0),
    ranking_reason: row.ranking_reason || '',
    categories
  };
}

async function fetchTaskerRowById(taskerId) {
  const rows = await queryAsync(
    `
      SELECT
        u.id,
        u.full_name,
        u.email,
        COALESCE(u.balance, 0) AS balance,
        COALESCE(p.bio, '') AS bio,
        COALESCE(p.hourly_rate, 0) AS hourly_rate,
        COALESCE(p.rating, 0) AS rating,
        COALESCE(p.completed_tasks, 0) AS completed_tasks,
        COALESCE(p.avatar_url, '') AS avatar_url,
        COALESCE(p.city, '') AS city,
        COALESCE(p.parish, '') AS parish,
        COALESCE(p.service_radius_km, 10) AS service_radius_km,
        COALESCE(p.availability, 'FLEXIBLE') AS availability,
        COALESCE(p.availability_windows, '') AS availability_windows,
        (
          SELECT COUNT(*)
          FROM job_reviews jr
          WHERE jr.tasker_id = u.id
        ) AS review_count,
        (
          SELECT jr.comment
          FROM job_reviews jr
          WHERE jr.tasker_id = u.id
            AND jr.comment IS NOT NULL
            AND TRIM(jr.comment) <> ''
          ORDER BY jr.created_at DESC
          LIMIT 1
        ) AS recent_review_comment,
        (
          SELECT jr.rating
          FROM job_reviews jr
          WHERE jr.tasker_id = u.id
          ORDER BY jr.created_at DESC
          LIMIT 1
        ) AS recent_review_rating,
        (
          SELECT reviewer.full_name
          FROM job_reviews jr
          JOIN users reviewer ON reviewer.id = jr.reviewer_id
          WHERE jr.tasker_id = u.id
          ORDER BY jr.created_at DESC
          LIMIT 1
        ) AS recent_review_reviewer_name,
        GROUP_CONCAT(DISTINCT c.id ORDER BY c.name SEPARATOR ',') AS category_ids,
        GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ',') AS category_names,
        GROUP_CONCAT(DISTINCT c.slug ORDER BY c.name SEPARATOR ',') AS category_slugs
      FROM users u
      LEFT JOIN tasker_profiles p ON p.user_id = u.id
      LEFT JOIN tasker_categories tc ON tc.tasker_id = u.id
      LEFT JOIN categories c ON c.id = tc.category_id
      WHERE u.id = ? AND UPPER(u.role) IN ('TASKER')
      GROUP BY
        u.id,
        u.full_name,
        u.email,
        u.balance,
        p.bio,
        p.hourly_rate,
        p.rating,
        p.completed_tasks,
        p.avatar_url,
        p.city
        ,
        p.parish,
        p.service_radius_km,
        p.availability,
        p.availability_windows
      LIMIT 1
    `,
    [taskerId]
  );

  return rows[0] || null;
}

async function fetchTaskerTools(taskerId) {
  try {
    return await queryAsync(
      `
        SELECT id, name, description, price, type
        FROM tools
        WHERE owner_id = ?
        ORDER BY id DESC
        LIMIT 8
      `,
      [taskerId]
    );
  } catch (err) {
    if (isMissingTableError(err)) return [];
    throw err;
  }
}

async function fetchTaskerFallback(taskerId) {
  const rows = await queryAsync(
    `
      SELECT u.id, u.full_name, u.email, COALESCE(u.balance, 0) AS balance
      FROM users u
      WHERE u.id = ? AND UPPER(u.role) IN ('TASKER')
      LIMIT 1
    `,
    [taskerId]
  );

  if (!rows.length) return null;

  return {
    id: Number(rows[0].id),
    full_name: rows[0].full_name,
    email: rows[0].email || '',
    balance: Number(rows[0].balance || 0),
    bio: '',
    hourly_rate: 0,
    rating: 0,
    completed_tasks: 0,
    avatar_url: '',
    categories: [],
    tools: [],
    city: '',
    parish: '',
    service_radius_km: 0,
    availability: 'FLEXIBLE',
    availability_windows: [],
    review_count: 0,
    recent_review_comment: '',
    recent_review_rating: 0,
    recent_review_reviewer_name: ''
  };
}

router.get('/categories', auth, requireRole('CUSTOMER', 'TASKER'), async (req, res) => {
  try {
    const rows = await queryAsync(
      `
        SELECT
          c.id,
          c.name,
          c.slug,
          COUNT(DISTINCT tc.tasker_id) AS tasker_count
        FROM categories c
        LEFT JOIN tasker_categories tc ON tc.category_id = c.id
        LEFT JOIN users u ON u.id = tc.tasker_id
        WHERE tc.tasker_id IS NULL OR UPPER(u.role) IN ('TASKER')
        GROUP BY c.id, c.name, c.slug
        ORDER BY c.name ASC
      `
    );

    return res.json(
      rows.map((r) => ({
        id: Number(r.id),
        name: r.name,
        slug: r.slug || slugify(r.name),
        tasker_count: Number(r.tasker_count || 0)
      }))
    );
  } catch (err) {
    if (isMissingTableError(err)) return res.json([]);
    return res.status(500).json({ error: err.message });
  }
});

router.get('/me/profile', auth, requireRole('TASKER'), async (req, res) => {
  const taskerId = Number(req.user.id);

  try {
    const row = await fetchTaskerRowById(taskerId);
    if (!row) return res.status(404).json({ error: 'Tasker profile not found' });

    const tasker = normalizeTaskerRow(row);
    return res.json(tasker);
  } catch (err) {
    if (isMissingTableError(err)) {
      const fallback = await fetchTaskerFallback(taskerId);
      if (!fallback) return res.status(404).json({ error: 'Tasker profile not found' });
      return res.json(fallback);
    }
    return res.status(500).json({ error: err.message });
  }
});

router.put('/me/profile', auth, requireRole('TASKER'), async (req, res) => {
  const taskerId = Number(req.user.id);
  const bio = typeof req.body.bio === 'string' ? req.body.bio.trim() : '';
  const avatarUrl = typeof req.body.avatar_url === 'string' ? req.body.avatar_url.trim() : '';
  const city = typeof req.body.city === 'string' ? req.body.city.trim() : '';
  const parish = typeof req.body.parish === 'string' ? req.body.parish.trim() : '';
  const hourlyRate = Number(req.body.hourly_rate);
  const serviceRadius = Number(req.body.service_radius_km);
  const requestedAvailability = (req.body.availability || '').toString().trim().toUpperCase();
  const allowedAvailability = ['WEEKDAYS', 'WEEKENDS', 'EVENINGS', 'FLEXIBLE'];
  const availabilityWindows = [...new Set(
    (Array.isArray(req.body.availability_windows) ? req.body.availability_windows : [])
      .map((item) => item.toString().trim().toUpperCase())
      .filter((item) => AVAILABILITY_WINDOW_OPTIONS.includes(item))
  )];
  const availability = allowedAvailability.includes(requestedAvailability)
    ? requestedAvailability
    : inferAvailabilityFromWindows(availabilityWindows);

  if (!Number.isFinite(hourlyRate) || hourlyRate < 0) {
    return res.status(400).json({ error: 'hourly_rate must be a non-negative number' });
  }

  if (!Number.isFinite(serviceRadius) || serviceRadius < 0 || serviceRadius > 200) {
    return res.status(400).json({ error: 'service_radius_km must be between 0 and 200' });
  }

  if (requestedAvailability && !allowedAvailability.includes(requestedAvailability)) {
    return res.status(400).json({ error: `availability must be one of: ${allowedAvailability.join(', ')}` });
  }

  const rawCategoryIds = Array.isArray(req.body.category_ids) ? req.body.category_ids : [];
  const categoryIds = [...new Set(
    rawCategoryIds
      .map((id) => Number(id))
      .filter((id) => Number.isInteger(id) && id > 0)
  )];

  try {
    const taskerUpdated = await queryAsync(
      `SELECT id FROM users WHERE id = ? AND UPPER(role) IN ('TASKER') LIMIT 1`,
      [taskerId]
    );
    if (!taskerUpdated.length) {
      return res.status(403).json({ error: 'Only taskers can update tasker profiles' });
    }

    if (categoryIds.length) {
      const placeholders = categoryIds.map(() => '?').join(',');
      const existingCategories = await queryAsync(
        `SELECT id FROM categories WHERE id IN (${placeholders})`,
        categoryIds
      );
      if (existingCategories.length !== categoryIds.length) {
        return res.status(400).json({ error: 'One or more category_ids are invalid' });
      }
    }

    await queryAsync(
      `
        INSERT INTO tasker_profiles (user_id, bio, hourly_rate, avatar_url, city, parish, service_radius_km, availability, availability_windows)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          bio = VALUES(bio),
          hourly_rate = VALUES(hourly_rate),
          avatar_url = VALUES(avatar_url),
          city = VALUES(city),
          parish = VALUES(parish),
          service_radius_km = VALUES(service_radius_km),
          availability = VALUES(availability),
          availability_windows = VALUES(availability_windows),
          updated_at = CURRENT_TIMESTAMP
      `,
      [
        taskerId,
        bio,
        hourlyRate,
        avatarUrl,
        city || null,
        parish || null,
        Math.round(serviceRadius),
        availability,
        availabilityWindows.join(',')
      ]
    );

    await queryAsync(`DELETE FROM tasker_categories WHERE tasker_id = ?`, [taskerId]);
    for (const categoryId of categoryIds) {
      await queryAsync(
        `INSERT INTO tasker_categories (tasker_id, category_id) VALUES (?, ?)`,
        [taskerId, categoryId]
      );
    }

    const updatedRow = await fetchTaskerRowById(taskerId);
    if (!updatedRow) return res.status(404).json({ error: 'Tasker profile not found' });

    return res.json(normalizeTaskerRow(updatedRow));
  } catch (err) {
    if (isMissingTableError(err)) {
      return res.status(500).json({
        error: 'Tasker profile tables are missing',
        details: 'Run: npm run setup:taskers in backend/'
      });
    }
    return res.status(500).json({ error: err.message });
  }
});

router.get('/', auth, requireRole('CUSTOMER', 'TASKER'), async (req, res) => {
  try {
    const category = (req.query.category || '').toString().trim();
    const search   = (req.query.search   || '').toString().trim();
    const city     = (req.query.city     || '').toString().trim();
    const parish   = (req.query.parish   || '').toString().trim();
    const availability = (req.query.availability || '').toString().trim().toUpperCase();
    const availabilityWindow = (req.query.availability_window || '').toString().trim().toUpperCase();
    const maxRadius = Number(req.query.max_radius_km);
    const sort     = (req.query.sort     || 'best_match').toString().trim();

    const where = ["UPPER(u.role) IN ('TASKER')"];
    const params = [];

    if (category) {
      if (/^\d+$/.test(category)) {
        where.push('tc.category_id = ?');
        params.push(Number(category));
      } else {
        where.push('(LOWER(c.slug) = LOWER(?) OR LOWER(c.name) = LOWER(?))');
        params.push(category, category);
      }
    }

    if (search) {
      where.push('(u.full_name LIKE ? OR p.bio LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }

    if (city) {
      where.push('p.city LIKE ?');
      params.push(`%${city}%`);
    }

    if (parish) {
      where.push('p.parish LIKE ?');
      params.push(`%${parish}%`);
    }

    if (availability) {
      where.push('(p.availability = ? OR p.availability = \'FLEXIBLE\')');
      params.push(availability);
    }

    if (availabilityWindow && AVAILABILITY_WINDOW_OPTIONS.includes(availabilityWindow)) {
      where.push("(FIND_IN_SET(?, COALESCE(p.availability_windows, '')) > 0 OR p.availability = 'FLEXIBLE')");
      params.push(availabilityWindow);
    }

    if (Number.isFinite(maxRadius) && maxRadius >= 0) {
      where.push('COALESCE(p.service_radius_km, 10) <= ?');
      params.push(Math.round(maxRadius));
    }

    const rows = await queryAsync(
      `
        SELECT
          u.id,
          u.full_name,
          u.email,
          COALESCE(u.balance, 0) AS balance,
          COALESCE(p.bio, '') AS bio,
          COALESCE(p.hourly_rate, 0) AS hourly_rate,
          COALESCE(p.rating, 0) AS rating,
          COALESCE(p.completed_tasks, 0) AS completed_tasks,
          COALESCE(p.avatar_url, '') AS avatar_url,
          COALESCE(p.city, '') AS city,
          COALESCE(p.parish, '') AS parish,
          COALESCE(p.service_radius_km, 10) AS service_radius_km,
          COALESCE(p.availability, 'FLEXIBLE') AS availability,
          COALESCE(p.availability_windows, '') AS availability_windows,
          (
            SELECT COUNT(*)
            FROM job_reviews jr
            WHERE jr.tasker_id = u.id
          ) AS review_count,
          (
            SELECT jr.comment
            FROM job_reviews jr
            WHERE jr.tasker_id = u.id
              AND jr.comment IS NOT NULL
              AND TRIM(jr.comment) <> ''
            ORDER BY jr.created_at DESC
            LIMIT 1
          ) AS recent_review_comment,
          (
            SELECT jr.rating
            FROM job_reviews jr
            WHERE jr.tasker_id = u.id
            ORDER BY jr.created_at DESC
            LIMIT 1
          ) AS recent_review_rating,
          (
            SELECT reviewer.full_name
            FROM job_reviews jr
            JOIN users reviewer ON reviewer.id = jr.reviewer_id
            WHERE jr.tasker_id = u.id
            ORDER BY jr.created_at DESC
            LIMIT 1
          ) AS recent_review_reviewer_name,
          GROUP_CONCAT(DISTINCT c.id ORDER BY c.name SEPARATOR ',') AS category_ids,
          GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ',') AS category_names,
          GROUP_CONCAT(DISTINCT c.slug ORDER BY c.name SEPARATOR ',') AS category_slugs
        FROM users u
        LEFT JOIN tasker_profiles p ON p.user_id = u.id
        LEFT JOIN tasker_categories tc ON tc.tasker_id = u.id
        LEFT JOIN categories c ON c.id = tc.category_id
        WHERE ${where.join(' AND ')}
        GROUP BY
          u.id,
          u.full_name,
          u.email,
          u.balance,
          p.bio,
          p.hourly_rate,
          p.rating,
          p.completed_tasks,
          p.avatar_url,
          p.city,
          p.parish,
          p.service_radius_km,
          p.availability,
          p.availability_windows
        ORDER BY u.full_name ASC
      `,
      params
    );

    const taskers = rows.map((row) => {
      const tasker = normalizeTaskerRow(row);
      return {
        ...tasker,
        ...buildTaskerRanking(tasker, { category, search, city, parish, availability, availability_window: availabilityWindow })
      };
    });

    return res.json(sortTaskers(taskers, sort));
  } catch (err) {
    if (!isMissingTableError(err)) return res.status(500).json({ error: err.message });

    try {
      const search = (req.query.search || '').toString().trim();
      const fallbackParams = [];
      const searchClause = search ? 'AND u.full_name LIKE ?' : '';
      if (search) fallbackParams.push(`%${search}%`);

      const rows = await queryAsync(
        `
          SELECT u.id, u.full_name, u.email, COALESCE(u.balance, 0) AS balance
          FROM users u
          WHERE UPPER(u.role) IN ('TASKER') ${searchClause}
          ORDER BY u.full_name ASC
        `,
        fallbackParams
      );

      return res.json(
        rows.map((row) => ({
          id: Number(row.id),
          full_name: row.full_name,
          email: row.email || '',
          balance: Number(row.balance || 0),
          bio: '',
          hourly_rate: 0,
          rating: 0,
          completed_tasks: 0,
          avatar_url: '',
          categories: [],
          city: '',
          parish: '',
          service_radius_km: 0,
          availability: 'FLEXIBLE',
          availability_windows: [],
          review_count: 0,
          recent_review_comment: '',
          recent_review_rating: 0,
          recent_review_reviewer_name: '',
          ranking_score: 0,
          ranking_reason: 'Ready for new jobs'
        }))
      );
    } catch (fallbackErr) {
      return res.status(500).json({ error: fallbackErr.message });
    }
  }
});

router.get('/:id', auth, requireRole('CUSTOMER', 'TASKER'), async (req, res) => {
  const taskerId = Number(req.params.id);
  if (!Number.isInteger(taskerId) || taskerId <= 0) {
    return res.status(400).json({ error: 'Invalid tasker id' });
  }

  try {
    const row = await fetchTaskerRowById(taskerId);
    if (!row) return res.status(404).json({ error: 'Tasker not found' });

    const tasker = normalizeTaskerRow(row);
    tasker.tools = await fetchTaskerTools(taskerId);
    return res.json(tasker);
  } catch (err) {
    if (!isMissingTableError(err)) return res.status(500).json({ error: err.message });

    try {
      const fallback = await fetchTaskerFallback(taskerId);
      if (!fallback) return res.status(404).json({ error: 'Tasker not found' });
      return res.json(fallback);
    } catch (fallbackErr) {
      return res.status(500).json({ error: fallbackErr.message });
    }
  }
});

module.exports = router;
