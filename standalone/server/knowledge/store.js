'use strict';
/**
 * pgvector operations — storing and searching knowledge chunk embeddings.
 */

const { query } = require('../db');
const { generateEmbeddings } = require('./embedder');

/**
 * Store chunks (with embeddings) into the database.
 * Deletes existing chunks for the document before inserting.
 *
 * @param {string} documentId
 * @param {Array<{ text: string, tokenCount: number, metadata: object }>} chunks
 * @returns {Promise<void>}
 */
async function storeChunks(documentId, chunks) {
  if (chunks.length === 0) return;

  // Generate all embeddings
  const texts = chunks.map(c => c.text);
  const embeddings = await generateEmbeddings(texts);

  // Delete existing chunks (handles re-processing)
  await query('DELETE FROM knowledge_chunks WHERE document_id = $1', [documentId]);

  // Insert each chunk with its embedding
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const embedding = embeddings[i];
    const embeddingStr = `[${embedding.join(',')}]`;
    const metadata = { ...chunk.metadata, tokenCount: chunk.tokenCount };

    await query(
      `INSERT INTO knowledge_chunks (document_id, content, chunk_index, metadata, embedding)
       VALUES ($1, $2, $3, $4::jsonb, $5::vector)`,
      [documentId, chunk.text, i, JSON.stringify(metadata), embeddingStr]
    );
  }
}

/**
 * Cosine similarity search — find the most relevant chunks for a query string.
 *
 * @param {string} queryText
 * @param {number} topK - Number of results to return
 * @returns {Promise<Array<{ content: string, score: number, metadata: object }>>}
 */
async function searchChunks(queryText, topK = 8) {
  const [embedding] = await generateEmbeddings([queryText]);
  const embeddingStr = `[${embedding.join(',')}]`;

  const rows = await query(
    `SELECT
       content,
       metadata,
       1 - (embedding <=> $1::vector) AS score
     FROM knowledge_chunks
     WHERE embedding IS NOT NULL
     ORDER BY embedding <=> $1::vector
     LIMIT $2`,
    [embeddingStr, topK]
  );

  return rows.map(r => ({
    content: r.content,
    score: Number(r.score),
    metadata: r.metadata ?? {},
  }));
}

module.exports = { storeChunks, searchChunks };
