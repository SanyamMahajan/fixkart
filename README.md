# FixKart MVP

AI-powered, chat-based B2B marketplace for industrial hardware. Vendors list products through chat, buyers search by text or photo and send RFQs, and admins approve and monitor the marketplace.

## Run it

Requires Node.js 20 or later. No database server is needed.

```bash
npm install
```

Copy `.env.example` to `.env` and add ONE AI key (`GEMINI_API_KEY` or `ANTHROPIC_API_KEY`), then:

```bash
npm run dev
```

Open http://localhost:3000. The first start creates sample data.

Confirm that real AI calls work (this makes two paid API calls):

```bash
npm run ai:check
```

## Sample logins (local use only)

All use the password `demo1234`. Change or remove them before any public deployment.

| Role | Email |
| --- | --- |
| Admin | admin@demo.test |
| Buyer | buyer@demo.test |
| Vendor (approved) | vendor@demo.test |

Sample vendors, products and prices are fictional. The sign-in page has one-click demo buttons for these accounts; remove them (`DEMO` in `client/src/Auth.tsx`) before a public launch.

## Public pages

Visitors who are not signed in see a landing page with a live search box. It calls `POST /api/public/search`, which uses the free rule-based parser only (never the paid AI) and is rate limited to 30 searches a minute per visitor. Product pages are also public.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the app in development mode |
| `npm run build`, then `npm start` | Build and run in production mode |
| `npm run eval` | Run the search accuracy test (stop the app first) |
| `npm run ai:check` | Test the Claude integration with real calls |
| `npm run typecheck` | Check TypeScript types |
| `npm run reset` | Delete local data so the next start reseeds it (stop the app first) |
| `npm run db:snapshot` | Rebuild `server/empty-db.tar.gz` (only needed after upgrading `@electric-sql/pglite`) |

## Hosting notes

- `npm run build` builds the website into `dist/` and compiles the server into `build/server.mjs`; `npm start` runs it with plain `node`.
- Creating a database from scratch briefly needs about 700 MB of memory. To fit 512 MB hosts such as Render Free/Starter, an empty data folder is filled from the pre-built snapshot `server/empty-db.tar.gz` instead. Measured peak on a fresh start: about 350 MB.
- Set `FIXKART_DATA_DIR` to a persistent disk path (for example `/var/data`) to keep data between restarts. Without a disk, data resets to the sample data on every restart.

## How the AI works

- `server/ai.ts` supports two providers behind one function: **Google Gemini** (`GEMINI_API_KEY`, default model `gemini-3.8-flash`) and **Anthropic Claude** (`ANTHROPIC_API_KEY`, default `claude-opus-5-5`). If both keys are set, `FIXKART_AI_PROVIDER` picks one; `FIXKART_AI_MODEL` overrides the model. `GOOGLE_API_KEY` is deliberately ignored.
- Without any key, typed text is handled by the rule-based parser in `server/specs.ts`, and the chat says photo and PDF reading is off. Excel and CSV catalogues still import.
- Every value is normalised by `server/specs.ts`, so "SS 304" and "SS304" compare as equal.
- Search (`server/search.ts`) applies specifications strictly. Exact matches must meet every requested specification, and close options are shown separately with each difference stated.
- If an AI call fails (bad key, rate limit, outage), the app falls back to the rules and shows a short notice.

## Layout

```
server/  Express API, database schema, chat logic, AI, search, sample data
client/  React frontend
data/    Local database and uploads (created at first start, not committed)
```

## Before production

- Move from embedded PGlite to managed PostgreSQL, and uploads to object storage.
- Replace the sample accounts, and put the app behind HTTPS.
- Add email verification and password reset, which are not built yet.
- Add image embeddings for visual similarity. Photo search currently reads attributes from the photo.
- Build the accuracy test set from real FixKart buyer queries and catalogues.
