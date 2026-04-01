'use strict';
/**
 * Document processing pipeline:
 * extract text → chunk → embed → store in pgvector.
 * Updates processing_jobs and knowledge_documents tables throughout.
 */

const { query, queryOne } = require('../db');
const { extractFile } = require('./extractors');
const { chunkSection } = require('./chunker');
const { storeChunks } = require('./store');

/**
 * Process a document and store all chunks with embeddings.
 *
 * @param {string} documentId
 * @param {string} jobId
 */
async function processDocument(documentId, jobId) {
  const updateJob = async (status, progress, message, errorMessage = null) => {
    await query(
      `UPDATE processing_jobs
       SET status = $1, progress = $2, progress_message = $3, error_message = $4,
           updated_at = NOW(), completed_at = CASE WHEN $1 IN ('completed','failed') THEN NOW() ELSE NULL END
       WHERE id = $5`,
      [status, progress, message, errorMessage, jobId]
    );
  };

  try {
    await updateJob('processing', 5, 'Loading document…');
    await query(
      "UPDATE knowledge_documents SET status = 'processing', updated_at = NOW() WHERE id = $1",
      [documentId]
    );

    const doc = await queryOne('SELECT * FROM knowledge_documents WHERE id = $1', [documentId]);
    if (!doc) throw new Error(`Document ${documentId} not found`);

    // ── Step 1: Extract text ───────────────────────────────────────────────
    await updateJob('processing', 15, 'Extracting text…');
    const sections = await extractFile(
      doc.storage_path,
      doc.file_type,
      doc.original_filename,
      doc.tags ?? [],
      doc.description
    );

    if (sections.length === 0) {
      throw new Error('No text could be extracted from this document');
    }

    // ── Step 2: Chunk ─────────────────────────────────────────────────────
    await updateJob('processing', 35, `Chunking text (${sections.length} sections)…`);
    const allChunks = sections.flatMap(section => chunkSection(section));

    if (allChunks.length === 0) {
      throw new Error('Document produced no embeddable chunks');
    }

    // ── Step 3: Embed + Store ─────────────────────────────────────────────
    await updateJob('processing', 50, `Generating embeddings (${allChunks.length} chunks)…`);
    await storeChunks(documentId, allChunks);

    // ── Step 4: Mark complete ─────────────────────────────────────────────
    await query(
      "UPDATE knowledge_documents SET status = 'ready', chunk_count = $1, updated_at = NOW() WHERE id = $2",
      [allChunks.length, documentId]
    );
    await updateJob('completed', 100, `Processed ${allChunks.length} chunks`);

    console.log(`[processor] Document ${documentId} processed: ${allChunks.length} chunks`);

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[processor] Failed to process document ${documentId}:`, msg);

    await query(
      "UPDATE knowledge_documents SET status = 'error', updated_at = NOW() WHERE id = $1",
      [documentId]
    );
    await updateJob('failed', 0, 'Processing failed', msg);
    throw err;
  }
}

module.exports = { processDocument };
