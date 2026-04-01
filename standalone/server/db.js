'use strict';
// PostgreSQL connection pool — shared across all modules.

const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL environment variable is required');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('[db] Unexpected pool error:', err.message);
});

// Simple query helper — returns rows directly
async function query(sql, params) {
  const client = await pool.connect();
  try {
    const result = await client.query(sql, params);
    return result.rows;
  } finally {
    client.release();
  }
}

// Single-row helper — returns first row or null
async function queryOne(sql, params) {
  const rows = await query(sql, params);
  return rows[0] ?? null;
}

module.exports = { pool, query, queryOne };
