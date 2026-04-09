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

async function ensureIndex({ table, indexName, createSql }) {
  const rows = await queryAsync(`SHOW INDEX FROM \`${table}\``);
  const exists = rows.some((row) => row.Key_name === indexName);
  if (!exists) {
    await queryAsync(createSql);
  }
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

async function upgradeLegacyUsersTable() {
  if (!(await tableExists('users'))) return;

  const hasLegacyPassword = await columnExists('users', 'PASSWORD');
  const hasPassword = await columnExists('users', 'password');

  if (hasLegacyPassword && !hasPassword) {
    await queryAsync(`
      ALTER TABLE users
      CHANGE COLUMN \`PASSWORD\` password VARCHAR(255) NOT NULL
    `);
  }

  await queryAsync(`
    ALTER TABLE users
    MODIFY COLUMN full_name VARCHAR(150) NOT NULL,
    MODIFY COLUMN email VARCHAR(190) NOT NULL
  `);

  if (await columnExists('users', 'password')) {
    await queryAsync(`
      ALTER TABLE users
      MODIFY COLUMN password VARCHAR(255) NOT NULL
    `);
  }

  if (await columnExists('users', 'role')) {
    await queryAsync(`
      ALTER TABLE users
      MODIFY COLUMN role ENUM('CUSTOMER','TASKER','USER','OWNER','TRADESMAN') NOT NULL DEFAULT 'CUSTOMER'
    `);

    await queryAsync(`
      UPDATE users
      SET role = CASE
        WHEN role = 'OWNER' THEN 'CUSTOMER'
        WHEN role = 'TRADESMAN' THEN 'TASKER'
        ELSE role
      END
    `);

    await queryAsync(`
      ALTER TABLE users
      MODIFY COLUMN role ENUM('CUSTOMER','TASKER','USER') NOT NULL DEFAULT 'CUSTOMER'
    `);
  }
}

async function upgradeLegacyJobsTable() {
  if (!(await tableExists('jobs'))) return;

  const hasTradesmanId = await columnExists('jobs', 'tradesman_id');

  await queryAsync(`
    ALTER TABLE jobs
    MODIFY COLUMN title VARCHAR(200) NOT NULL,
    MODIFY COLUMN description TEXT NOT NULL,
    MODIFY COLUMN budget DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    MODIFY COLUMN location VARCHAR(200) NULL
  `);

  if (!(await columnExists('jobs', 'preferred_date'))) {
    await queryAsync(`ALTER TABLE jobs ADD COLUMN preferred_date DATE NULL AFTER location`);
  }
  if (!(await columnExists('jobs', 'preferred_time_window'))) {
    await queryAsync(`
      ALTER TABLE jobs
      ADD COLUMN preferred_time_window ENUM('ANYTIME','MORNING','AFTERNOON','EVENING') NOT NULL DEFAULT 'ANYTIME' AFTER preferred_date
    `);
  } else {
    await queryAsync(`
      ALTER TABLE jobs
      MODIFY COLUMN preferred_time_window ENUM('ANYTIME','MORNING','AFTERNOON','EVENING') NOT NULL DEFAULT 'ANYTIME'
    `);
  }

  if (await columnExists('jobs', 'status')) {
    await queryAsync(`
      ALTER TABLE jobs
      MODIFY COLUMN status ENUM('OPEN','IN_PROGRESS','COMPLETED','ASSIGNED') NULL DEFAULT 'OPEN'
    `);
    await queryAsync(`UPDATE jobs SET status = 'IN_PROGRESS' WHERE status = 'ASSIGNED'`);
    await queryAsync(`
      ALTER TABLE jobs
      MODIFY COLUMN status ENUM('OPEN','IN_PROGRESS','COMPLETED') NULL DEFAULT 'OPEN'
    `);
  }

  if (!(await columnExists('jobs', 'assigned_tasker_id'))) {
    await queryAsync(`ALTER TABLE jobs ADD COLUMN assigned_tasker_id INT NULL`);
  }
  if (!(await columnExists('jobs', 'hired_at'))) {
    await queryAsync(`ALTER TABLE jobs ADD COLUMN hired_at TIMESTAMP NULL`);
  }
  if (!(await columnExists('jobs', 'accepted_at'))) {
    await queryAsync(`ALTER TABLE jobs ADD COLUMN accepted_at TIMESTAMP NULL`);
  }
  if (!(await columnExists('jobs', 'completed_at'))) {
    await queryAsync(`ALTER TABLE jobs ADD COLUMN completed_at TIMESTAMP NULL`);
  }
  if (!(await columnExists('jobs', 'updated_at'))) {
    await queryAsync(`
      ALTER TABLE jobs
      ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    `);
  }

  if (hasTradesmanId) {
    await queryAsync(`
      UPDATE jobs
      SET assigned_tasker_id = COALESCE(assigned_tasker_id, tradesman_id)
      WHERE tradesman_id IS NOT NULL
    `);
  }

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
}

async function run() {
  try {
    await queryAsync(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        full_name VARCHAR(150) NOT NULL,
        email VARCHAR(190) NOT NULL,
        password VARCHAR(255) NOT NULL,
        role ENUM('CUSTOMER','TASKER','USER') NOT NULL DEFAULT 'CUSTOMER',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_users_email (email)
      )
    `);

    await upgradeLegacyUsersTable();

    await queryAsync(`
      CREATE TABLE IF NOT EXISTS jobs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        description TEXT NOT NULL,
        budget DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        location VARCHAR(200) NULL,
        preferred_date DATE NULL,
        preferred_time_window ENUM('ANYTIME','MORNING','AFTERNOON','EVENING') NOT NULL DEFAULT 'ANYTIME',
        status ENUM('OPEN','IN_PROGRESS','COMPLETED') NULL DEFAULT 'OPEN',
        owner_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_jobs_owner
          FOREIGN KEY (owner_id) REFERENCES users(id)
          ON DELETE CASCADE
      )
    `);

    await upgradeLegacyJobsTable();

    await ensureIndex({
      table: 'jobs',
      indexName: 'idx_jobs_owner',
      createSql: 'CREATE INDEX idx_jobs_owner ON jobs (owner_id)'
    });
    await ensureIndex({
      table: 'jobs',
      indexName: 'idx_jobs_status',
      createSql: 'CREATE INDEX idx_jobs_status ON jobs (status)'
    });
    await ensureIndex({
      table: 'jobs',
      indexName: 'idx_jobs_created_at',
      createSql: 'CREATE INDEX idx_jobs_created_at ON jobs (created_at)'
    });

    await queryAsync(`
      CREATE TABLE IF NOT EXISTS tools (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(200) NOT NULL,
        description TEXT NOT NULL,
        price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        type ENUM('RENT','SALE') NOT NULL,
        owner_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_tools_owner
          FOREIGN KEY (owner_id) REFERENCES users(id)
          ON DELETE CASCADE
      )
    `);

    await ensureIndex({
      table: 'tools',
      indexName: 'idx_tools_owner',
      createSql: 'CREATE INDEX idx_tools_owner ON tools (owner_id)'
    });
    await ensureIndex({
      table: 'tools',
      indexName: 'idx_tools_type',
      createSql: 'CREATE INDEX idx_tools_type ON tools (type)'
    });
    await ensureIndex({
      table: 'tools',
      indexName: 'idx_tools_created_at',
      createSql: 'CREATE INDEX idx_tools_created_at ON tools (created_at)'
    });

    await queryAsync(`
      CREATE TABLE IF NOT EXISTS conversations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        job_id INT NULL,
        tool_id INT NULL,
        buyer_id INT NOT NULL,
        seller_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_conversations_job
          FOREIGN KEY (job_id) REFERENCES jobs(id)
          ON DELETE SET NULL,
        CONSTRAINT fk_conversations_tool
          FOREIGN KEY (tool_id) REFERENCES tools(id)
          ON DELETE SET NULL,
        CONSTRAINT fk_conversations_buyer
          FOREIGN KEY (buyer_id) REFERENCES users(id)
          ON DELETE CASCADE,
        CONSTRAINT fk_conversations_seller
          FOREIGN KEY (seller_id) REFERENCES users(id)
          ON DELETE CASCADE
      )
    `);

    await ensureIndex({
      table: 'conversations',
      indexName: 'idx_conversations_buyer',
      createSql: 'CREATE INDEX idx_conversations_buyer ON conversations (buyer_id)'
    });
    await ensureIndex({
      table: 'conversations',
      indexName: 'idx_conversations_seller',
      createSql: 'CREATE INDEX idx_conversations_seller ON conversations (seller_id)'
    });
    await ensureIndex({
      table: 'conversations',
      indexName: 'idx_conversations_job',
      createSql: 'CREATE INDEX idx_conversations_job ON conversations (job_id)'
    });
    await ensureIndex({
      table: 'conversations',
      indexName: 'idx_conversations_tool',
      createSql: 'CREATE INDEX idx_conversations_tool ON conversations (tool_id)'
    });

    await queryAsync(`
      CREATE TABLE IF NOT EXISTS messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        conversation_id INT NOT NULL,
        sender_id INT NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_messages_conversation
          FOREIGN KEY (conversation_id) REFERENCES conversations(id)
          ON DELETE CASCADE,
        CONSTRAINT fk_messages_sender
          FOREIGN KEY (sender_id) REFERENCES users(id)
          ON DELETE CASCADE
      )
    `);

    await ensureIndex({
      table: 'messages',
      indexName: 'idx_messages_conversation_created',
      createSql: 'CREATE INDEX idx_messages_conversation_created ON messages (conversation_id, created_at)'
    });

    console.log('Core schema migration completed.');
    db.end();
  } catch (err) {
    console.error('Core schema migration failed:', err.message);
    db.end();
    process.exitCode = 1;
  }
}

run();
