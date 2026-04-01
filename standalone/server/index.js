'use strict';
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// ── Middleware ─────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false }));

// ── Static: admin UI and chat widget ──────────────────────────────────────
app.use('/admin', express.static(path.join(__dirname, '..', 'admin')));
app.use('/chat',  express.static(path.join(__dirname, '..', 'public')));

// Serve index.html for /admin and /chat directory requests
app.get('/admin',  (_req, res) => res.sendFile(path.join(__dirname, '..', 'admin', 'index.html')));
app.get('/chat',   (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'widget.html')));

// ── API routes ────────────────────────────────────────────────────────────
app.use('/api/upload',    require('./routes/upload'));
app.use('/api/documents', require('./routes/documents'));
app.use('/api/jobs',      require('./routes/jobs'));
app.use('/api/settings',  require('./routes/settings'));
app.use('/api/chat',      require('./routes/chat'));

// Health check
app.get('/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

// 404
app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled error:', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`[server] Knowledge Chat listening on http://localhost:${PORT}`);
  console.log(`[server]   Admin:  http://localhost:${PORT}/admin`);
  console.log(`[server]   Widget: http://localhost:${PORT}/chat`);
});
