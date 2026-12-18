# DocuMind AI – Intelligent Document Knowledge Assistant

DocuMind AI is a full-stack, multi-tenant document intelligence and Retrieval-Augmented Generation (RAG) knowledge platform built with **Spring Boot 3 (Java 21)**, **React + TypeScript + Tailwind CSS**, **PostgreSQL + pgvector**, and the **Google Gemini API**.

Users can upload PDF, DOCX, and TXT documents, extract and index their contents with vector embeddings, ask natural-language questions grounded strictly in uploaded files with exact page citations, generate 7 types of AI summaries, compare documents side-by-side, and run semantic search across their private library.

## Live Demo

- **Web App (Frontend):** https://frontend-production-0e385720.up.railway.app
- **Live Voice Assistant:** https://frontend-production-0e385720.up.railway.app/voice
- **Backend API & Swagger Docs:** https://backend-production-a32f053e.up.railway.app/swagger-ui.html
- **Backend Health Check:** https://backend-production-a32f053e.up.railway.app/actuator/health

---

## Features

- **Authentication & Multi-Tenant Isolation**
  - User registration, login, JWT access & refresh token rotation, BCrypt (`strength=12`) password hashing, and SHA-256 token-based forgot/reset password flow.
  - Strict ownership enforcement on every document, chunk, embedding, and conversation.
- **Document Management & Processing Pipeline**
  - Multi-file drag-and-drop upload for **PDF**, **DOCX**, and **TXT** (up to 25 MB/file).
  - Security validation: extension check, Apache Tika MIME/magic-byte verification, empty-file check, SHA-256 duplicate detection, and per-user storage quota enforcement.
  - Asynchronous pipeline (`UPLOADED` → `PROCESSING` → `COMPLETED` / `FAILED` with retry support):
    - **Apache PDFBox 3.0.4**: Page-by-page extraction preserving exact page numbers.
    - **Apache POI 5.4.0**: Paragraph, heading, and table extraction for DOCX.
    - **UTF-8 / Apache Tika**: Safe text extraction and logical pagination for TXT.
    - Overlap-aware text chunking + `gemini-embedding-001` (`768` dimensions) stored in PostgreSQL `pgvector` with an HNSW cosine similarity index.
- **AI Assistant, Summarization, Comparison & Semantic Search**
  - **RAG Chat Workspace** (`gemini-3.5-flash-lite` or Groq `openai/gpt-oss-20b`): Embeds user questions, retrieves top matching chunks from `pgvector`, enforces prompt-injection containment (`<untrusted_document_context>`), cites document titles + page numbers, and declines to hallucinate when evidence is absent.
  - **7 AI Summary Modes**: Short Summary, Detailed Summary, Key Points, Important Dates, Names & Entities, Action Items, and Risk Factors & Clauses.
  - **Document Comparison**: Side-by-side AI comparison between two processed documents with optional focus topic.
  - **Semantic Search**: Natural-language search returning ranked snippets, similarity scores, and page references.
  - **Per-User Rate Limiting**: In-memory token bucket rate limiter (`AI_RATE_LIMIT_PER_MINUTE`) protecting expensive AI endpoints.
- **Live Voice Conversation**
  - Dedicated `/voice` workspace using the browser Web Speech API and SpeechSynthesis API.
  - Continuous microphone recognition, live transcript, language selection, speech speed, mute control, interruption handling, and automatic answer playback.
  - Recognized speech is sent to the existing authenticated Groq/Gemini chat API, preserving conversation context and document citations.
  - Chrome or Edge is recommended; speech recognition availability and installed voices vary by operating system and browser.
- **Modern Enterprise SaaS UI**
  - Responsive Linear/Notion/ChatGPT-inspired dashboard, 3-panel AI chat workspace, document previewer, chat history management, toast notifications, loading skeletons, and light/dark/system themes.

---

## Architecture

```text
React 18 + TypeScript + Vite (Tailwind CSS)
   │  HTTPS / REST + Bearer JWT (Auto-refresh interceptor)
   ▼
Spring Boot 3.4 (Java 21)
   ├── SecurityConfig + JwtAuthenticationFilter + RateLimiterService
   ├── AuthController & UserProfileController
   ├── DocumentController -> Validation -> Storage -> Async Extraction (PDFBox/POI/Tika) -> Chunking
   ├── AiController -> RagService -> PromptInjectionGuard -> GoogleGenAiGateway (Gemini 4 + Embeddings)
   ├── ConversationController & DashboardController
   └── Flyway Migrations (V1__init_schema.sql)
   │
   ├──► PostgreSQL 16 + pgvector (HNSW vector_cosine_ops index)
   └──► Google Gemini / Groq API (Gemini embeddings with configurable chat provider)
```

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS 3, React Router 7, Axios, Lucide Icons, Vitest, React Testing Library |
| **Backend** | Java 21, Spring Boot 3.4.7, Spring Security, Spring Data JPA, Hibernate 6, Flyway, JJWT 0.12.6, Springdoc OpenAPI |
| **AI & Docs** | Google GenAI Java SDK (`com.google.genai:google-genai:2.6.0`), Gemini `gemini-3.5-flash-lite` / Groq `openai/gpt-oss-20b`, `gemini-embedding-001`, Apache PDFBox 3.0.4, Apache POI 5.4.0, Apache Tika 3.1.0 |
| **Database** | PostgreSQL 16 + `pgvector` (HNSW cosine index) |
| **Testing** | JUnit 5, Mockito, Spring Boot Test, MockMvc, H2 (PostgreSQL mode), Vitest, React Testing Library |
| **Deployment** | Docker, Docker Compose, Nginx, Render (`render.yaml`), Vercel (`vercel.json`) |

---

## Screenshots

> Add screenshots of your running deployment here after starting the application:
> - **Dashboard**: Knowledge metrics, storage usage bar, recent documents & conversations
> - **AI Chat Workspace**: 3-panel layout with document scope selector, grounded chat stream, and live source citations panel
> - **Document Library & Preview**: Processing status badges, page-by-page chunk viewer, and 7-mode AI Summarizer
> - **Semantic Search**: Natural-language query results with percentage relevance and page citations

---

## Installation & Local Setup

### Prerequisites
- Java 21+ (`JDK 21` or newer) and Maven 3.9+
- Node.js 20+ and npm 10+
- Docker & Docker Compose (for PostgreSQL 16 + `pgvector`, or a local PostgreSQL 16 instance with `pgvector` installed)
- A **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/app/apikey)

### 1. Configure Environment Variables
```bash
cp .env.example .env
```
Edit `.env` and set at minimum:
- `GOOGLE_API_KEY=<your-gemini-api-key>`
- `JWT_SECRET=<at-least-32-character-random-secret>`
- `POSTGRES_PASSWORD=<strong-db-password>`

### 2. Run with Docker Compose (Recommended)
```bash
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8080`
- Swagger UI: `http://localhost:8080/swagger-ui.html`

### 3. Run Locally for Development
1. Start PostgreSQL with `pgvector`:
   ```bash
   docker compose up -d postgres
   ```
2. Start Backend:
   ```bash
   cd backend
   mvn spring-boot:run
   ```
   Flyway automatically executes `src/main/resources/db/migration/V1__init_schema.sql` on startup.
3. Start Frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Access the UI at `http://localhost:5173` (proxied to `http://localhost:8080/api`).

---

## Environment Configuration Reference

| Variable | Description | Default |
| --- | --- | --- |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | PostgreSQL database credentials | `documind` |
| `SPRING_DATASOURCE_URL` | JDBC connection URL | `jdbc:postgresql://localhost:5432/documind` |
| `JWT_SECRET` | HMAC-SHA256 signing key (min 32 bytes) | dev placeholder |
| `JWT_ACCESS_EXPIRATION_MS` | Access token TTL in ms | `900000` (15m) |
| `JWT_REFRESH_EXPIRATION_MS` | Refresh token TTL in ms | `604800000` (7d) |
| `GOOGLE_API_KEY` | Google Gemini API key | *(required for AI)* |
| `GEMINI_CHAT_MODEL` | Gemini chat/reasoning model | `gemini-3.5-flash-lite` |
| `GEMINI_EMBEDDING_MODEL` | Gemini embedding model | `gemini-embedding-001` |
| `GEMINI_EMBEDDING_DIMENSIONS` | Vector dimensions (`vector(768)`) | `768` |
| `DOCUMENT_STORAGE_PATH` | Directory for uploaded files | `./storage/documents` |
| `AI_RATE_LIMIT_PER_MINUTE` | Per-user AI endpoint requests/min | `30` |
| `APP_CORS_ALLOWED_ORIGINS` | Allowed frontend origins | `http://localhost:5173,http://localhost:3000` |
| `VITE_API_BASE_URL` | Frontend API base URL | `http://localhost:8080/api` |
| `AI_PROVIDER` | Chat provider (`gemini` or `groq`) | `gemini` |
| `AI_REQUEST_TIMEOUT_SECONDS` | Provider request timeout | `45` |
| `GROQ_API_KEY` | Optional Groq developer API key | *(required only for Groq)* |
| `GROQ_CHAT_MODEL` | Groq chat model | `openai/gpt-oss-20b` |
| `GROQ_BASE_URL` | Groq OpenAI-compatible API base URL | `https://api.groq.com/openai/v1` |

---

## API Documentation

Interactive OpenAPI / Swagger UI is available at `/swagger-ui.html` (OpenAPI spec at `/v3/api-docs`).

- **Authentication**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/refresh`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`
- **Documents**: `POST /api/documents/upload`, `GET /api/documents`, `GET /api/documents/{id}`, `GET /api/documents/{id}/preview`, `PATCH /api/documents/{id}`, `DELETE /api/documents/{id}`, `GET /api/documents/{id}/status`, `POST /api/documents/{id}/retry`, `GET /api/documents/{id}/download`
- **AI Intelligence**: `POST /api/ai/chat`, `POST /api/ai/summarize/{documentId}`, `POST /api/ai/compare`, `POST /api/ai/search`
- **Conversations**: `GET /api/conversations`, `POST /api/conversations`, `GET /api/conversations/{id}`, `PATCH /api/conversations/{id}`, `DELETE /api/conversations/{id}`
- **Dashboard & Profile**: `GET /api/dashboard/summary`, `GET /api/users/profile`, `PATCH /api/users/profile`, `PATCH /api/users/change-password`

---

## Automated Tests

### Backend (JUnit 5 + Mockito + Spring Boot Test + MockMvc)
```bash
cd backend
mvn test
```
Covers registration/login/JWT/refresh/password-reset, PDF/DOCX/TXT extraction, upload validation & user isolation, RAG retrieval with citations, out-of-scope fallback, semantic search, summarization, comparison, and Gemini failure handling.

### Frontend (Vitest + React Testing Library)
```bash
cd frontend
npm test
npm run build
```
Covers login, registration, dashboard metrics rendering, multi-file upload UI, and AI chat interaction with source citations.

---

## Production Deployment

### Backend + PostgreSQL (Render)
1. Provision a PostgreSQL 16 database with the `pgvector` extension enabled (`CREATE EXTENSION IF NOT EXISTS vector;`) on Render, Neon, or Supabase.
2. Deploy the backend using the included [render.yaml](render.yaml) blueprint and [backend/Dockerfile](backend/Dockerfile).
3. Configure `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`, `GOOGLE_API_KEY`, `JWT_SECRET`, and `APP_CORS_ALLOWED_ORIGINS`.

### Frontend (Vercel)
1. Import `frontend/` into Vercel (`frontend/vercel.json` handles SPA routing).
2. Set `VITE_API_BASE_URL=https://<your-render-backend-domain>/api`.
3. Build command: `npm run build`, Output directory: `dist`.

---

## Future Enhancements
- S3 / Cloudflare R2 object storage adapter for horizontally scaled backend replicas
- Server-Sent Events (SSE) token-by-token streaming for AI chat responses
- OCR fallback (Tesseract / Gemini multimodal PDF understanding) for scanned image-only PDFs
- Team workspaces and role-based shared knowledge collections

---

## Free AI Provider Status

Gemini is the default provider. Google publishes a free API tier for eligible Gemini API accounts, with model-specific RPM, TPM, and daily limits that can change. Monitor usage and restrictions in Google AI Studio.

Groq is optional for chat generation and may provide a developer/free allowance, but limits and model availability vary by account and region. It is not a guarantee of permanently free usage.

Hugging Face Inference Providers are not enabled by default because their documented serverless path is pay-as-you-go after available credits, and free users may need purchased credits.

To select Gemini:

```env
AI_PROVIDER=gemini
GOOGLE_API_KEY=your_real_gemini_key
GEMINI_CHAT_MODEL=gemini-3.5-flash-lite
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_EMBEDDING_DIMENSIONS=768
AI_REQUEST_TIMEOUT_SECONDS=45
```

To use Groq for chat while retaining Gemini for embeddings:

```env
AI_PROVIDER=groq
GROQ_API_KEY=your_real_groq_key
GROQ_CHAT_MODEL=openai/gpt-oss-20b
GROQ_BASE_URL=https://api.groq.com/openai/v1
GOOGLE_API_KEY=your_real_gemini_key
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_EMBEDDING_DIMENSIONS=768
```

Never commit provider keys. Do not place keys in `VITE_*` variables or frontend source. Provider requests are made only by Spring Boot.
