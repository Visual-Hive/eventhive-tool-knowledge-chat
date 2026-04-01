'use strict';
/**
 * GET  /api/documents     — list all documents
 * GET  /api/documents/:id — get a single document with its latest job
 * DELETE /api/documents/:id — delete a document and its chunks
 */

const express = require('express');
const fs = require('fs');
const { query, queryOne } = require('../db');

const router = express.Router();

// List all documents with their latest job status
router.get('/', async (_req, res) => {
  try {
    const docs = await query(
      `SELECT
         d.*,
         j.status   AS job_status,
         j.progress AS job_progress,
         j.progress_message AS job_progress_message,
         j.error_message AS job_error_message
       FROM knowledge_documents d
       LEFT JOIN LATERAL (
         SELECT status, progress, progress_message, error_message
         FROM processing_jobs
         WHERE document_id = d.id
         ORDER BY created_at DESC
         LIMIT 1
       ) j ON true
       ORDER BY d.created_at DESC`
    );
    res.json(docs);
  } catch (err) {
    console.error('[documents] List error:', err.message);
    res.status(500).json({ error: 'Failed to list documents' });
  }
});

// Get a single document
router.get('/:id', async (req, res) => {
  try {
    const doc = await queryOne(
      'SELECT * FROM knowledge_documents WHERE id = $1',
      [req.params.id]
    );
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    res.json(doc);
  } catch (err) {
    res.status(500).json({ error: 'Failed to get document' });
  }
});

// Delete a document (cascades to chunks via FK)
router.delete('/:id', async (req, res) => {
  try {
    const doc = await queryOne(
      'SELECT storage_path FROM knowledge_documents WHERE id = $1',
      [req.params.id]
    );
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    await query('DELETE FROM knowledge_documents WHERE id = $1', [req.params.id]);

    // Best-effort file deletion
    try { fs.unlinkSync(doc.storage_path); } catch {}

    res.json({ deleted: true });
  } catch (err) {
    console.error('[documents] Delete error:', err.message);
    res.status(500).json({ error: 'Failed to delete document' });
  }
});

module.exports = router;
