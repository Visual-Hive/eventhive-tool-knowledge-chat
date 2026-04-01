'use strict';
/**
 * Text extraction from PDF, DOCX, XLSX, CSV, and JSON files.
 * Each extractor returns an array of { text, metadata } section objects.
 */

const fs = require('fs');

// ── DOMMatrix polyfill for pdf-parse / pdfjs-dist ────────────────────────────
if (typeof globalThis.DOMMatrix === 'undefined') {
  globalThis.DOMMatrix = class DOMMatrix {
    constructor(_init) {
      this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;
      if (Array.isArray(_init) && _init.length >= 6) {
        [this.a, this.b, this.c, this.d, this.e, this.f] = _init;
      } else if (_init && typeof _init === 'object') {
        this.a = _init.a ?? 1; this.b = _init.b ?? 0; this.c = _init.c ?? 0;
        this.d = _init.d ?? 1; this.e = _init.e ?? 0; this.f = _init.f ?? 0;
      }
    }
    static fromMatrix(other) { return new globalThis.DOMMatrix(other); }
    static fromFloat32Array(a) { return new globalThis.DOMMatrix(Array.from(a)); }
    static fromFloat64Array(a) { return new globalThis.DOMMatrix(Array.from(a)); }
    multiply() { return this; }
    translate() { return this; }
    scale() { return this; }
    rotate() { return this; }
    inverse() { return this; }
    invertSelf() { return this; }
    multiplySelf() { return this; }
    translateSelf() { return this; }
    transformPoint(p) { return { x: p.x ?? 0, y: p.y ?? 0, z: 0, w: 1 }; }
  };
}

/**
 * Extract all text sections from a file on disk.
 *
 * @param {string} filePath - Absolute path to the file
 * @param {string} fileType - One of: pdf | docx | xlsx | csv | json
 * @param {string} originalFilename - Original user-facing filename
 * @param {string[]} tags - User tags
 * @param {string|null} description - User description
 * @returns {Promise<Array<{text: string, metadata: object}>>}
 */
async function extractFile(filePath, fileType, originalFilename, tags = [], description = null) {
  const buffer = fs.readFileSync(filePath);
  const baseMeta = { filename: originalFilename, fileType, tags, description };

  switch (fileType) {
    case 'pdf':  return extractPdf(buffer, baseMeta);
    case 'docx': return extractDocx(buffer, baseMeta);
    case 'xlsx': return extractXlsx(buffer, baseMeta);
    case 'csv':  return extractCsv(buffer, baseMeta);
    case 'json': return extractJson(buffer, baseMeta);
    default:     throw new Error(`Unsupported file type: ${fileType}`);
  }
}

async function extractPdf(buffer, meta) {
  const pdfParse = require('pdf-parse');
  const data = await pdfParse(buffer);
  const pages = data.text.split(/\f/).filter(p => p.trim().length > 0);
  if (pages.length === 0) {
    return [{ text: data.text.trim(), metadata: { ...meta, page: 1 } }];
  }
  return pages.map((pageText, i) => ({
    text: pageText.trim(),
    metadata: { ...meta, page: i + 1 }
  }));
}

async function extractDocx(buffer, meta) {
  const mammoth = require('mammoth');
  const result = await mammoth.extractRawText({ buffer });
  const sections = result.value
    .split(/\n{3,}/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
  if (sections.length === 0) {
    return [{ text: result.value.trim(), metadata: meta }];
  }
  return sections.map((text, i) => ({ text, metadata: { ...meta, section: `Section ${i + 1}` } }));
}

async function extractXlsx(buffer, meta) {
  const XLSX = require('xlsx');
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sections = [];
  const BATCH = 50;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    if (rows.length === 0) continue;
    for (let i = 0; i < rows.length; i += BATCH) {
      const batch = rows.slice(i, i + BATCH);
      const text = batch.map(row =>
        Object.entries(row).map(([k, v]) => `${k}: ${v}`).join(' | ')
      ).join('\n');
      sections.push({ text, metadata: { ...meta, sheet: sheetName, section: `Rows ${i + 1}–${i + batch.length}` } });
    }
  }
  return sections;
}

function extractCsv(buffer, meta) {
  const text = buffer.toString('utf-8');
  const lines = text.split('\n').filter(l => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = lines[0];
  const BATCH = 50;
  const sections = [];
  for (let i = 1; i < lines.length; i += BATCH) {
    const batch = lines.slice(i, i + BATCH);
    sections.push({
      text: `Headers: ${headers}\n${batch.join('\n')}`,
      metadata: { ...meta, section: `Rows ${i}–${i + batch.length - 1}` }
    });
  }
  return sections.length > 0 ? sections : [{ text: text.trim(), metadata: meta }];
}

function extractJson(buffer, meta) {
  const raw = buffer.toString('utf-8');
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return [{ text: raw.trim(), metadata: meta }]; }
  if (Array.isArray(parsed) && parsed.length > 0) {
    const BATCH = 20;
    const sections = [];
    for (let i = 0; i < parsed.length; i += BATCH) {
      const batch = parsed.slice(i, i + BATCH);
      sections.push({ text: JSON.stringify(batch, null, 2), metadata: { ...meta, section: `Items ${i + 1}–${i + batch.length}` } });
    }
    return sections;
  }
  return [{ text: JSON.stringify(parsed, null, 2), metadata: meta }];
}

module.exports = { extractFile };
