'use strict';
/**
 * POST /api/upload — upload a document and queue it for processing.
 */

const express = require('express');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const { query } = require('../db');

const router = express.Router();
const UPLOAD_DIR = process.env.UPLOAD_DIR || '/data/uploads';
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
const ALLOWED_TYPES = { pdf: true, docx: true, xlsx: true, csv: true, json: true };

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
    cb(null, !!ALLOWED_TYPES[ext]);
  },
});

router.post('/', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded or unsupported file type. Allowed: pdf, docx, xlsx, csv, json.' });
  }

  const ext = path.extname(req.file.originalname).toLowerCase().replace('.', '');
  const tags = req.body.tags ? JSON.parse(req.body.tags).filter(Boolean) : [];
  const description = req.body.description || null;

  try {
    // Create document record
    const [doc] = await query(
      `INSERT INTO knowledge_documents
         (filename, original_filename, file_type, file_size, storage_path, tags, description)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
       RETURNING *`,
      [
        req.file.filename,
        req.file.originalname,
        ext,
        req.file.size,
        req.file.path,
        JSON.stringify(tags),
        description,
      ]
    );

    // Queue a processing job
    const [job] = await query(
      `INSERT INTO processing_jobs (document_id) VALUES ($1) RETURNING *`,
      [doc.id]
    );

    res.json({ document: doc, job });
  } catch (err) {
    console.error('[upload] Error:', err.message);
    res.status(500).json({ error: 'Failed to save document record' });
  }
});

module.exports = router;
