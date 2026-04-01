'use strict';
/**
 * GET /api/jobs/:id — poll processing job status
 */

const express = require('express');
const { queryOne } = require('../db');

const router = express.Router();

router.get('/:id', async (req, res) => {
  try {
    const job = await queryOne(
      'SELECT id, status, progress, progress_message, error_message, created_at, completed_at FROM processing_jobs WHERE id = $1',
      [req.params.id]
    );
    if (!job) return res.status(404).json({ error: 'Job not found' });
    res.json(job);
  } catch (err) {
    res.status(500).json({ error: 'Failed to get job status' });
  }
});

module.exports = router;
