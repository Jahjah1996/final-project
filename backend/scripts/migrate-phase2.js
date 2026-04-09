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

async function tableExists(tableName) {
  const rows = await queryAsync(
    `
      SELECT 1 AS ok
      FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name = ?
      LIMIT 1
    `,
    [tableName]
  );
  return !!rows.length;
}

async function columnExists(tableName, columnName) {
  const rows = await queryAsync(
    `
      SELECT 1 AS ok
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = ?
        AND column_name = ?
      LIMIT 1
    `,
    [tableName, columnName]
  );
  return !!rows.length;
}

async function ensureColumn(tableName, columnName, definitionSql) {
  const exists = await columnExists(tableName, columnName);
  if (exists) return;
  await queryAsync(`ALTER TABLE \`${tableName}\` ADD COLUMN ${definitionSql}`);
}

async function ensureIndex({ table, indexName, createSql }) {
  const rows = await queryAsync(`SHOW INDEX FROM \`${table}\``);
  const exists = rows.some((row) => row.Key_name === indexName);
  if (!exists) await queryAsync(createSql);
}

async function ensureForeignKey({ table, constraintName, createSql }) {
  const rows = await queryAsync(
    `
      SELECT 1 AS ok
      FROM information_schema.table_constraints
      WHERE table_schema = DATABASE()
        AND table_name = ?
        AND constraint_name = ?
        AND constraint_type = 'FOREIGN KEY'
      LIMIT 1
    `,
    [table, constraintName]
  );
  if (!rows.length) {
    await queryAsync(createSql);
  }
}

async function run() {
  try {
    const hasJobs = await tableExists('jobs');
    const hasUsers = await tableExists('users');

    if (!hasJobs || !hasUsers) {
      throw new Error('Missing core tables. Run: npm run setup:core first.');
    }

    await ensureColumn(
      'jobs',
      'assigned_tasker_id',
      '`assigned_tasker_id` INT NULL'
    );
    await ensureColumn('jobs', 'hired_at', '`hired_at` TIMESTAMP NULL');
    await ensureColumn('jobs', 'accepted_at', '`accepted_at` TIMESTAMP NULL');
    await ensureColumn('jobs', 'completed_at', '`completed_at` TIMESTAMP NULL');

    await ensureIndex({
      table: 'jobs',
      indexName: 'idx_jobs_assigned_tasker',
      createSql: 'CREATE INDEX idx_jobs_assigned_tasker ON jobs (assigned_tasker_id)'
    });

    await ensureForeignKey({
      table: 'jobs',
      constraintName: 'fk_jobs_assigned_tasker',
      createSql: `
        ALTER TABLE jobs
        ADD CONSTRAINT fk_jobs_assigned_tasker
        FOREIGN KEY (assigned_tasker_id) REFERENCES users(id)
        ON DELETE SET NULL
      `
    });

    await queryAsync(`
      CREATE TABLE IF NOT EXISTS job_applications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        job_id INT NOT NULL,
        tasker_id INT NOT NULL,
        message TEXT NULL,
        status ENUM('APPLIED','WITHDRAWN','REJECTED','HIRED') NOT NULL DEFAULT 'APPLIED',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_job_applications_job_tasker (job_id, tasker_id),
        CONSTRAINT fk_job_applications_job
          FOREIGN KEY (job_id) REFERENCES jobs(id)
          ON DELETE CASCADE,
        CONSTRAINT fk_job_applications_tasker
          FOREIGN KEY (tasker_id) REFERENCES users(id)
          ON DELETE CASCADE
      )
    `);

    await ensureIndex({
      table: 'job_applications',
      indexName: 'idx_job_applications_job',
      createSql: 'CREATE INDEX idx_job_applications_job ON job_applications (job_id)'
    });
    await ensureIndex({
      table: 'job_applications',
      indexName: 'idx_job_applications_tasker',
      createSql: 'CREATE INDEX idx_job_applications_tasker ON job_applications (tasker_id)'
    });
    await ensureIndex({
      table: 'job_applications',
      indexName: 'idx_job_applications_status',
      createSql: 'CREATE INDEX idx_job_applications_status ON job_applications (status)'
    });

    await queryAsync(`
      CREATE TABLE IF NOT EXISTS notifications (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        user_id    INT         NOT NULL,
        type       VARCHAR(50) NOT NULL,
        title      VARCHAR(200) NOT NULL,
        body       TEXT        NULL,
        link       VARCHAR(255) NULL,
        is_read    TINYINT(1)  NOT NULL DEFAULT 0,
        created_at TIMESTAMP   DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_notifications_user
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    await ensureIndex({
      table: 'notifications',
      indexName: 'idx_notifications_user_read',
      createSql: 'CREATE INDEX idx_notifications_user_read ON notifications (user_id, is_read)'
    });

    const hasTaskerProfiles = await tableExists('tasker_profiles');
    if (hasTaskerProfiles) {
      await ensureColumn('tasker_profiles', 'city', '`city` VARCHAR(100) NULL');
      await ensureColumn('tasker_profiles', 'parish', '`parish` VARCHAR(100) NULL');
      await ensureColumn('tasker_profiles', 'service_radius_km', '`service_radius_km` INT NOT NULL DEFAULT 10');
      await ensureColumn(
        'tasker_profiles',
        'availability',
        "`availability` ENUM('WEEKDAYS','WEEKENDS','EVENINGS','FLEXIBLE') NOT NULL DEFAULT 'FLEXIBLE'"
      );
      await ensureColumn('tasker_profiles', 'availability_windows', '`availability_windows` VARCHAR(255) NULL');
    } else {
      console.log('Skipping tasker_profiles.city because tasker_profiles does not exist yet. Run: npm run migrate:taskers');
    }

    await queryAsync(`
      CREATE TABLE IF NOT EXISTS job_reviews (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        job_id       INT     NOT NULL UNIQUE,
        reviewer_id  INT     NOT NULL,
        tasker_id    INT     NOT NULL,
        rating       TINYINT NOT NULL,
        comment      TEXT    NULL,
        created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_review_job
          FOREIGN KEY (job_id)       REFERENCES jobs(id)  ON DELETE CASCADE,
        CONSTRAINT fk_review_reviewer
          FOREIGN KEY (reviewer_id)  REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_review_tasker
          FOREIGN KEY (tasker_id)    REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    await ensureIndex({
      table: 'job_reviews',
      indexName: 'idx_job_reviews_tasker',
      createSql: 'CREATE INDEX idx_job_reviews_tasker ON job_reviews (tasker_id)'
    });

    console.log('Phase 2 migration completed (assignments + applications + notifications + reviews + location + availability windows).');


    db.end();
  } catch (err) {
    console.error('Phase 2 migration failed:', err.message);
    db.end();
    process.exitCode = 1;
  }
}

run();
