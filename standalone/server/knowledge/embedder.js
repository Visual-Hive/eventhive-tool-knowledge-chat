'use strict';
/**
 * Embedding generation via DeepInfra BAAI/bge-m3 (1024 dimensions).
 * Uses the OpenAI-compatible API endpoint.
 */

const OpenAI = require('openai');

const EMBEDDING_MODEL = 'BAAI/bge-m3';
const BATCH_SIZE = 20;

function getClient() {
  if (!process.env.DEEPINFRA_API_KEY) {
    throw new Error('DEEPINFRA_API_KEY environment variable is required');
  }
  return new OpenAI({
    apiKey: process.env.DEEPINFRA_API_KEY,
    baseURL: 'https://api.deepinfra.com/v1/openai',
  });
}

/**
 * Generate embeddings for an array of strings.
 * Batches requests to stay within API limits.
 *
 * @param {string[]} texts
 * @returns {Promise<number[][]>} One float array per input text
 */
async function generateEmbeddings(texts) {
  if (texts.length === 0) return [];

  const client = getClient();
  const allEmbeddings = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    const response = await client.embeddings.create({
      model: EMBEDDING_MODEL,
      input: batch,
    });
    // Sort by index to guarantee order matches input
    const sorted = response.data.slice().sort((a, b) => a.index - b.index);
    allEmbeddings.push(...sorted.map(item => item.embedding));
  }

  return allEmbeddings;
}

module.exports = { generateEmbeddings };
