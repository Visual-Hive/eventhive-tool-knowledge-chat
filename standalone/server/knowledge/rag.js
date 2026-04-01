'use strict';
/**
 * RAG pipeline — query search and answer generation via Groq.
 *
 * Single-pass pipeline:
 *   1. Search pgvector for relevant chunks
 *   2. Build prompt with retrieved context
 *   3. Stream completion from Groq
 *
 * This is intentionally simple — no query rewriting, no re-ranking.
 * Complex agent pipelines are an Erleah premium feature.
 */

const OpenAI = require('openai');
const { searchChunks } = require('./store');

const GENERATION_MODEL = process.env.GROQ_GENERATION_MODEL || 'llama-3.3-70b-versatile';
const TOP_K = 6;
const MAX_HISTORY_TURNS = 6;

function getGroqClient() {
  if (!process.env.GROQ_API_KEY) {
    throw new Error('GROQ_API_KEY environment variable is required');
  }
  return new OpenAI({
    apiKey: process.env.GROQ_API_KEY,
    baseURL: 'https://api.groq.com/openai/v1',
  });
}

/**
 * Run the RAG pipeline and stream an SSE response to the Express res object.
 *
 * @param {object} req - Express request
 * @param {object} res - Express response (SSE headers already set by caller)
 * @param {object} options
 * @param {string} options.message - User's message
 * @param {string} options.sessionId - Session identifier for rate limiting
 * @param {Array<{role:string,content:string}>} options.history - Conversation history
 * @param {string} options.systemPrompt - Persona instructions from settings
 * @param {string} options.chatTitle - Knowledge base name
 */
async function runRagPipeline(res, { message, sessionId, history = [], systemPrompt, chatTitle }) {
  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    // ── Step 1: Retrieve relevant chunks ──────────────────────────────────
    const chunks = await searchChunks(message, TOP_K);

    // Send sources immediately
    send({ type: 'sources', sources: chunks });

    if (chunks.length === 0) {
      send({ type: 'chunk', content: "I couldn't find relevant information in the knowledge base for that question. Could you rephrase or ask about a different topic?" });
      send({ type: 'done', tokensUsed: 0 });
      return 0;
    }

    // ── Step 2: Build prompt ──────────────────────────────────────────────
    const contextBlock = chunks
      .map((c, i) => `[Source ${i + 1}${c.metadata.filename ? ` — ${c.metadata.filename}` : ''}]\n${c.content}`)
      .join('\n\n---\n\n');

    const fullSystemPrompt = `${systemPrompt || 'You are a helpful assistant.'}

You are answering questions based on the following knowledge base: "${chatTitle || 'Knowledge Base'}".
Use ONLY the information provided in the context below. If the answer is not in the context, say so clearly.
Do not fabricate information that is not in the context.

CONTEXT:
${contextBlock}`;

    const trimmedHistory = history.slice(-(MAX_HISTORY_TURNS * 2));
    const messages = [
      { role: 'system', content: fullSystemPrompt },
      ...trimmedHistory,
      { role: 'user', content: message },
    ];

    // ── Step 3: Stream completion ─────────────────────────────────────────
    const client = getGroqClient();
    const completion = await client.chat.completions.create({
      model: GENERATION_MODEL,
      messages,
      stream: true,
      max_tokens: 1024,
      temperature: 0.3,
    });

    let totalTokens = 0;

    for await (const chunk of completion) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        send({ type: 'chunk', content: delta });
        totalTokens += Math.ceil(delta.length / 4);
      }
    }

    send({ type: 'done', tokensUsed: totalTokens });
    return totalTokens;

  } catch (err) {
    console.error('[rag] Pipeline error:', err.message);
    send({ type: 'error', message: 'Something went wrong generating the response. Please try again.' });
    return 0;
  }
}

module.exports = { runRagPipeline };
