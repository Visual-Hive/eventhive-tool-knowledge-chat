'use strict';
/**
 * Background worker — polls processing_jobs for queued jobs and processes them.
 * Runs as a separate process alongside the API server.
 *
 * Uses optimistic locking: marks a job as locked before processing so multiple
 * worker instances don't pick up the same job.
 */

require('dotenv').config();

const { query, queryOne } = require('./db');
const { processDocument } = require('./knowledge/processor');

const WORKER_ID = `worker-${process.pid}`;
const POLL_INTERVAL_MS = 3000;   // Check for new jobs every 3 seconds
const LOCK_TIMEOUT_MS  = 5 * 60 * 1000; // Release stale locks after 5 minutes

console.log(`[worker] Starting ${WORKER_ID}`);

async function claimNextJob() {
  // Release stale locks first (jobs locked more than 5 minutes ago)
  await query(
    `UPDATE processing_jobs
     SET locked_at = NULL, locked_by = NULL
     WHERE locked_at < NOW() - INTERVAL '5 minutes'
       AND status = 'processing'`
  );

  // Claim the oldest queued job atomically
  const [job] = await query(
    `UPDATE processing_jobs
     SET locked_at = NOW(), locked_by = $1, attempts = attempts + 1, updated_at = NOW()
     WHERE id = (
       SELECT id FROM processing_jobs
       WHERE status = 'queued'
         AND locked_at IS NULL
         AND attempts < max_attempts
       ORDER BY created_at ASC
       LIMIT 1
     )
     RETURNING *`,
    [WORKER_ID]
  );

  return job ?? null;
}

async function runJob(job) {
  console.log(`[worker] Processing job ${job.id} (document: ${job.document_id})`);
  try {
    await processDocument(job.document_id, job.id);
    console.log(`[worker] Job ${job.id} completed`);
  } catch (err) {
    console.error(`[worker] Job ${job.id} failed:`, err.message);
    // processDocument already updates the job to 'failed' status
  }
}

async function poll() {
  try {
    const job = await claimNextJob();
    if (job) {
      await runJob(job);
    }
  } catch (err) {
    console.error('[worker] Poll error:', err.message);
  }
}

// Start polling loop
setInterval(poll, POLL_INTERVAL_MS);

// Also run immediately on startup
poll();

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[worker] Shutting down…');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('[worker] Shutting down…');
  process.exit(0);
});
