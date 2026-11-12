# FixKart MVP

AI-powered, chat-based B2B marketplace for industrial hardware. Vendors list products through chat, buyers search by text or photo and send RFQs, and admins approve and monitor the marketplace.

## Run it

Requires Node.js 20 or later. No database server is needed.

```bash
npm install
```

Copy `.env.example` to `.env` and add your Anthropic API key, then:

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

- Without a key, typed text is handled by a rule-based specification parser, and the app says so on screen. Photos and PDFs need the key.
- With a key, `server/ai.ts` calls Claude (`claude-opus-5-5` by default, set by `FIXKART_AI_MODEL`) for listing extraction, descriptions, categorisation, catalogue reading, buyer understanding and photo reading.
- Every value is normalised by `server/specs.ts`, so "SS 304" and "SS304" compare as equal.
- Search (`server/search.ts`) applies specifications strictly. Exact matches must meet every requested specification, and close options are shown separately with each difference stated.
- Server-side refusal fallback is enabled on Claude requests, using the `server-side-fallback-2026-07-01` beta. If an AI call fails, the app falls back to rules and shows a notice.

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
