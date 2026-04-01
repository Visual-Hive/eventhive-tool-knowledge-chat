'use strict';
/**
 * GET  /api/settings — get all settings as a key→value object
 * POST /api/settings — update one or more settings
 */

const express = require('express');
const { query } = require('../db');

const router = express.Router();

const ALLOWED_KEYS = new Set([
  'chatTitle', 'welcomeMessage', 'systemPrompt', 'primaryColor', 'poweredByLabel',
]);

router.get('/', async (_req, res) => {
  try {
    const rows = await query('SELECT key, value FROM settings', []);
    const settings = Object.fromEntries(rows.map(r => [r.key, r.value]));
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load settings' });
  }
});

router.post('/', async (req, res) => {
  const updates = req.body;
  if (!updates || typeof updates !== 'object') {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }

  try {
    for (const [key, value] of Object.entries(updates)) {
      if (!ALLOWED_KEYS.has(key)) continue;
      await query(
        `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_at = NOW()`,
        [key, JSON.stringify(value)]
      );
    }
    res.json({ saved: true });
  } catch (err) {
    console.error('[settings] Save error:', err.message);
    res.status(500).json({ error: 'Failed to save settings' });
  }
});

module.exports = router;
