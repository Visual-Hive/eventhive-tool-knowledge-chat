'use strict';
/**
 * Text chunking — splits extracted sections into overlapping chunks
 * suitable for embedding (target ~300 tokens / ~1200 chars each).
 */

const MAX_CHUNK_CHARS = 1500;
const OVERLAP_CHARS = 150;

/**
 * Split a section into overlapping chunks.
 *
 * @param {{ text: string, metadata: object }} section
 * @returns {Array<{ text: string, tokenCount: number, metadata: object }>}
 */
function chunkSection(section) {
  const { text, metadata } = section;
  if (!text || text.length === 0) return [];

  // Short enough to be a single chunk
  if (text.length <= MAX_CHUNK_CHARS) {
    return [{ text, tokenCount: estimateTokens(text), metadata }];
  }

  // Split on sentence boundaries
  const sentences = text.match(/[^.!?\n]+[.!?\n]*/g) ?? [text];
  const chunks = [];
  let current = '';
  let i = 0;

  while (i < sentences.length) {
    const sentence = sentences[i].trim();
    if (!sentence) { i++; continue; }

    if (current.length + sentence.length + 1 > MAX_CHUNK_CHARS && current.length > 0) {
      chunks.push({ text: current.trim(), tokenCount: estimateTokens(current), metadata });
      // Start next chunk with overlap from end of current
      const overlapStart = Math.max(0, current.length - OVERLAP_CHARS);
      current = current.slice(overlapStart).trimStart() + ' ' + sentence;
    } else {
      current = current ? current + ' ' + sentence : sentence;
    }
    i++;
  }

  if (current.trim().length > 0) {
    chunks.push({ text: current.trim(), tokenCount: estimateTokens(current), metadata });
  }

  return chunks;
}

function estimateTokens(text) {
  // Rough approximation: 1 token ≈ 4 chars
  return Math.ceil(text.length / 4);
}

module.exports = { chunkSection };
