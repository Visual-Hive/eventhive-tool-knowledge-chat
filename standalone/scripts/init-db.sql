-- Knowledge Chat — Standalone Database Schema
-- Runs automatically on first start via Docker Compose.

CREATE EXTENSION IF NOT EXISTS vector;

-- Documents: tracks uploaded files and their processing status
CREATE TABLE knowledge_documents (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  filename    TEXT NOT NULL,                         -- storage filename (on disk)
  original_filename TEXT NOT NULL,                   -- user's original filename
  file_type   TEXT NOT NULL,                         -- pdf | docx | xlsx | csv | json
  file_size   INTEGER NOT NULL,                      -- bytes
  storage_path TEXT NOT NULL,                        -- path on /data/uploads/
  tags        JSONB DEFAULT '[]'::jsonb,             -- user-defined tags (string[])
  description TEXT,                                  -- user description
  chunk_count INTEGER DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'pending',       -- pending | processing | ready | error
  error_message TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Chunks: extracted text with vector embeddings (1024-dim BGE-M3)
CREATE TABLE knowledge_chunks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  content     TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  metadata    JSONB DEFAULT '{}'::jsonb,             -- page, sheet, section, filename, etc.
  embedding   vector(1024),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Processing jobs: async queue for document processing
CREATE TABLE processing_jobs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id      UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  status           TEXT NOT NULL DEFAULT 'queued',   -- queued | processing | completed | failed
  progress         INTEGER DEFAULT 0,                -- 0-100
  progress_message TEXT,
  error_message    TEXT,
  attempts         INTEGER DEFAULT 0,
  max_attempts     INTEGER DEFAULT 3,
  locked_at        TIMESTAMPTZ,
  locked_by        TEXT,
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW(),
  completed_at     TIMESTAMPTZ
);

-- Chat usage: token tracking for rate limiting
CREATE TABLE chat_usage (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id       TEXT NOT NULL,
  tokens_generated INTEGER NOT NULL DEFAULT 0,
  window_start     TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- Settings: key-value store for chatbot configuration
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert sensible defaults
INSERT INTO settings (key, value) VALUES
  ('chatTitle',     '"Knowledge Chat"'),
  ('welcomeMessage', '"Hi there! Ask me anything about the documents in this knowledge base."'),
  ('systemPrompt',   '"You are a helpful assistant. Answer questions clearly and concisely based only on the provided knowledge base documents."'),
  ('primaryColor',   '"#6366f1"'),
  ('poweredByLabel', '"Powered by EventHive"');

-- Indexes
CREATE INDEX idx_chunks_document ON knowledge_chunks(document_id);
CREATE INDEX idx_chunks_embedding ON knowledge_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 10);
CREATE INDEX idx_jobs_poll ON processing_jobs(status, created_at) WHERE status = 'queued';
CREATE INDEX idx_chat_usage_window ON chat_usage(window_start);
