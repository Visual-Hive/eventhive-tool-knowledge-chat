# 🧠 Knowledge Chat — Standalone (OSS)

> **Chat with your own documents.** Self-hosted, open-source RAG chatbot.  
> Upload PDFs, Word docs, spreadsheets, CSVs, or JSON and let your team ask questions in plain English.

This is the standalone, self-hosted version of the Knowledge Chat tool from [EventHive](https://eventhive.co). It runs entirely on your own infrastructure — no EventHive account required.

---

## ✨ Features

- **Upload** PDF, DOCX, XLSX, CSV, JSON documents (up to 50 MB each)
- **Semantic search** via pgvector + BAAI/bge-m3 embeddings (1024-dim)
- **Streaming chat** — answers appear word-by-word via SSE
- **Source citations** — see exactly which document each answer came from
- **Admin panel** at `/admin` — upload docs, manage settings, copy embed code
- **Embeddable widget** — paste one `<iframe>` line into any web page
- **Customisable** — set title, welcome message, AI persona, primary colour
- **No external database hosting** — everything runs in your own Docker Compose stack

---

## 🚀 Quick Start

### 1. Get API keys (both are free tier)

| Service | Purpose | Get key |
|---------|---------|---------|
| [Groq](https://console.groq.com/) | Text generation (Llama 3.3 70B) | Free |
| [DeepInfra](https://deepinfra.com/) | Embeddings (BAAI/bge-m3) | Free |

### 2. Configure

```bash
cp .env.example .env
# Edit .env and add your GROQ_API_KEY and DEEPINFRA_API_KEY
```

### 3. Start

```bash
docker compose up
```

That's it. On first start Docker will:
- Pull the pgvector/pgvector image
- Create the database and install the vector extension
- Build and start the API + worker

Open **http://localhost:3000/admin** to upload documents and configure the chatbot.

---

## 📋 Services

| Service | URL | Description |
|---------|-----|-------------|
| Admin panel | `http://localhost:3000/admin` | Upload docs, manage settings |
| Chat widget | `http://localhost:3000/chat` | Embeddable chat interface |
| API | `http://localhost:3000/api` | REST + SSE endpoints |
| Health | `http://localhost:3000/health` | Liveness check |

---

## 🏗 Architecture

```
docker compose up
├── postgres (pgvector/pgvector:pg16)
│   └── Stores documents, chunks (vector), jobs, settings
├── api (Node.js / Express)
│   ├── POST /api/upload      → receive file, queue job
│   ├── GET  /api/documents   → list with job status
│   ├── GET  /api/jobs/:id    → poll job progress
│   ├── POST /api/chat        → SSE streaming RAG
│   ├── GET  /api/settings    → load chatbot config
│   └── POST /api/settings    → save chatbot config
└── worker (Node.js)
    └── Polls for queued jobs → extract → chunk → embed → store
```

### Processing pipeline

```
Upload file
   ↓
Queue job (processing_jobs table)
   ↓ (worker picks up)
Extract text    — pdf-parse / mammoth / xlsx
   ↓
Chunk text      — sentence-aware, 1500 char, 150 char overlap
   ↓
Generate embeddings — DeepInfra BAAI/bge-m3 (1024-dim), batches of 20
   ↓
Store in pgvector   — cosine similarity index (IVFFlat, 10 lists)
   ↓
Mark document ready
```

### Chat pipeline

```
User message
   ↓
Embed query         — BAAI/bge-m3
   ↓
Search pgvector     — top 6 chunks by cosine similarity
   ↓
Build prompt        — system prompt + context block + history
   ↓
Stream completion   — Groq Llama 3.3 70B, SSE
   ↓
Send sources + record usage
```

---

## ⚙️ Configuration

All settings are in `.env`:

| Variable | Default | Description |
|----------|---------|-------------|
| `GROQ_API_KEY` | *(required)* | Groq API key |
| `DEEPINFRA_API_KEY` | *(required)* | DeepInfra API key |
| `PORT` | `3000` | HTTP port |
| `DB_PASSWORD` | `changeme` | Postgres password |
| `GROQ_GENERATION_MODEL` | `llama-3.3-70b-versatile` | Groq model for answers |
| `TOKEN_LIMIT_PER_MINUTE` | `10000` | Rate limit per session |

Chatbot persona, title, welcome message, and colour are editable live in the admin panel at `/admin → Settings`.

---

## 🔌 Embedding the chat widget

From the admin panel, copy the embed code snippet or use:

```html
<iframe
  src="http://your-server:3000/chat"
  width="100%"
  height="600"
  frameborder="0"
  allow="clipboard-write">
</iframe>
```

---

## 📂 Supported file types

| Type | Extension | Notes |
|------|-----------|-------|
| PDF | `.pdf` | Text extracted page-by-page |
| Word | `.docx` | Section-aware extraction |
| Excel | `.xlsx` | All sheets, 50 rows per chunk |
| CSV | `.csv` | Header-aware, 50 rows per chunk |
| JSON | `.json` | Arrays batched at 20 items |

---

## 🏭 Production deployment

For a production deployment behind a reverse proxy (e.g. Caddy or nginx):

1. Set `DB_PASSWORD` to a strong random string
2. Mount a persistent volume for uploads (already configured in `docker-compose.yml`)
3. Put the API behind HTTPS — update your iframe `src` to `https://`
4. Optionally set `TOKEN_LIMIT_PER_MINUTE` higher or lower for your use case

**Caddy example:**
```
your-domain.com {
  reverse_proxy localhost:3000
}
```

---

## 🌐 Relationship to EventHive

This standalone version uses the same RAG pipeline as the hosted Knowledge Chat tool on [EventHive](https://eventhive.co).

The EventHive-hosted version adds:
- Multi-user auth and per-member knowledge bases
- Erleah AI assistant integration
- Event workspace scoping
- Usage analytics

If you want all of that without running your own server, [create a free EventHive account](https://eventhive.co).

---

## 📄 License

MIT — use it, fork it, ship it.
