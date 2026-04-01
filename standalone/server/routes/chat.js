'use strict';
/**
 * POST /api/chat — SSE streaming chat endpoint (RAG pipeline).
 *
 * Request body:
 *   { message: string, sessionId: string, history?: [{role, content}] }
 *
 * Response: text/event-stream
 *   data: { type: "sources", sources: [...] }
 *   data: { type: "chunk", content: "..." }
 *   data: { type: "done", tokensUsed: N }
 *   data: { type: "error", message: "..." }
 */

const express = require('express');
const { query, queryOne } = require('../db');
const { runRagPipeline } = require('../knowledge/rag');

const router = express.Router();
const TOKEN_LIMIT = Number(process.env.TOKEN_LIMIT_PER_MINUTE) || 10000;
const RATE_WINDOW_MS = 60 * 1000;

// Helper: get total tokens used in the last minute for a session
async function getTokensUsed(sessionId) {
  const windowStart = new Date(Date.now() - RATE_WINDOW_MS);
  const [row] = await query(
    `SELECT COALESCE(SUM(tokens_generated), 0) AS total
     FROM chat_usage
     WHERE session_id = $1 AND window_start >= $2`,
    [sessionId, windowStart]
  );
  return Number(row?.total ?? 0);
}

router.post('/', async (req, res) => {
  const { message, sessionId, history = [] } = req.body;

  if (!message?.trim() || !sessionId) {
    return res.status(400).json({ error: 'message and sessionId are required' });
  }

  // ── Rate limiting ──────────────────────────────────────────────────────
  const tokensUsed = await getTokensUsed(sessionId);
  if (tokensUsed >= TOKEN_LIMIT) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.write(`data: ${JSON.stringify({ type: 'error', message: 'Rate limit reached. Please wait a moment before sending more messages.' })}\n\n`);
    return res.end();
  }

  // Check there are ready documents
  const docCount = await queryOne(
    "SELECT COUNT(*)::int AS count FROM knowledge_documents WHERE status = 'ready'",
    []
  );
  if (!docCount || docCount.count === 0) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.write(`data: ${JSON.stringify({ type: 'error', message: 'No documents have been processed yet. Please upload and process documents via the admin panel first.' })}\n\n`);
    return res.end();
  }

  // ── Load settings ──────────────────────────────────────────────────────
  const settingsRows = await query('SELECT key, value FROM settings', []);
  const settings = Object.fromEntries(settingsRows.map(r => [r.key, r.value]));

  // ── Set up SSE ─────────────────────────────────────────────────────────
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  // ── Run RAG pipeline ───────────────────────────────────────────────────
  const tokensGenerated = await runRagPipeline(res, {
    message: message.trim(),
    sessionId,
    history,
    systemPrompt: settings.systemPrompt ?? 'You are a helpful assistant.',
    chatTitle: settings.chatTitle ?? 'Knowledge Chat',
  });

  // Record usage
  if (tokensGenerated > 0) {
    try {
      await query(
        'INSERT INTO chat_usage (session_id, tokens_generated, window_start) VALUES ($1, $2, NOW())',
        [sessionId, tokensGenerated]
      );
    } catch (err) {
      console.error('[chat] Failed to record usage:', err.message);
    }
  }

  res.end();
});

module.exports = router;
