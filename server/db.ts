import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import fs from "node:fs";
import path from "node:path";

// PGlite is PostgreSQL running in-process, so the MVP needs no database server.
// The SQL below is standard PostgreSQL and moves to a managed instance unchanged.
// FIXKART_DATA_DIR points the database and uploads at a persistent disk when hosted (e.g. /var/data on Render).
export const DATA_DIR = path.resolve(process.env.FIXKART_DATA_DIR || "data");
export const IMAGE_DIR = path.join(DATA_DIR, "images");
export const DOC_DIR = path.join(DATA_DIR, "documents");
for (const dir of [DATA_DIR, IMAGE_DIR, DOC_DIR]) fs.mkdirSync(dir, { recursive: true });

// PostgreSQL needs these folders even when they are empty. Copying, zipping or syncing the
// project can drop empty folders, so recreate them before the database opens.
const PG_DIR = path.join(DATA_DIR, "pg");
if (fs.existsSync(path.join(PG_DIR, "PG_VERSION"))) {
  for (const d of ["pg_commit_ts", "pg_dynshmem", "pg_notify", "pg_replslot", "pg_serial", "pg_snapshots", "pg_stat", "pg_stat_tmp", "pg_tblspc", "pg_twophase", "pg_logical/snapshots", "pg_logical/mappings", "pg_wal/archive_status", "pg_wal/summaries"]) {
    fs.mkdirSync(path.join(PG_DIR, d), { recursive: true });
  }
}

// Creating a database from scratch briefly needs ~700 MB, more than a 512 MB host (Render
// Free/Starter) allows. When the data folder is empty, unpack a pre-built empty database
// instead (server/empty-db.tar.gz, made by `npm run db:snapshot`), which needs ~200 MB.
const SNAPSHOT = path.resolve("server", "empty-db.tar.gz");
const fresh = !fs.existsSync(path.join(PG_DIR, "PG_VERSION"));
export const db = new PGlite(PG_DIR, {
  extensions: { pg_trgm },
  // PostgreSQL's memory defaults suit dedicated servers; this catalogue is tiny.
  postgresqlconf: ["shared_buffers = 16MB", "work_mem = 2MB", "maintenance_work_mem = 16MB", "temp_buffers = 4MB", "wal_buffers = 1MB", "effective_cache_size = 64MB"],
  ...(fresh && fs.existsSync(SNAPSHOT) ? { loadDataDir: new Blob([fs.readFileSync(SNAPSHOT)]) } : {}),
});

export async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
export async function one<T = any>(sql: string, params: any[] = []): Promise<T | null> {
  return (await q<T>(sql, params))[0] ?? null;
}

const SCHEMA = `
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  name text NOT NULL,
  phone text,
  role text NOT NULL CHECK (role IN ('buyer','vendor','admin')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS vendor_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company_name text NOT NULL,
  gst_number text,
  city text,
  state text,
  address text,
  about text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 100,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  product_type text,
  brand text,
  description text,
  specs jsonb NOT NULL DEFAULT '{}',
  spec_text text NOT NULL DEFAULT '',
  price numeric(14,2),
  price_unit text NOT NULL DEFAULT 'piece',
  stock numeric(14,2),
  moq numeric(14,2),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','published','rejected','archived')),
  review_note text,
  ai_source text,
  search_tsv tsvector GENERATED ALWAYS AS (
    to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(product_type,'') || ' ' || coalesce(brand,'') || ' ' || spec_text || ' ' || coalesce(description,''))
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_status_idx ON products(status);
CREATE INDEX IF NOT EXISTS products_vendor_idx ON products(vendor_id);
CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id);
CREATE INDEX IF NOT EXISTS products_type_idx ON products(product_type);
CREATE INDEX IF NOT EXISTS products_specs_idx ON products USING gin(specs);
CREATE INDEX IF NOT EXISTS products_tsv_idx ON products USING gin(search_tsv);
CREATE INDEX IF NOT EXISTS products_name_trgm_idx ON products USING gin(name gin_trgm_ops);

CREATE TABLE IF NOT EXISTS attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('image','pdf','sheet')),
  mime text NOT NULL,
  stored_name text NOT NULL,
  original_name text NOT NULL,
  size_bytes int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_images (
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  attachment_id uuid NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
  position int NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, attachment_id)
);

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New chat',
  draft_product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  context jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_user_idx ON conversations(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  body text NOT NULL DEFAULT '',
  attachments jsonb NOT NULL DEFAULT '[]',
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS messages_conv_idx ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS rfqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vendor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  quantity numeric(14,2) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'piece',
  requirements text,
  delivery_location text,
  needed_by date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','quoted','accepted','closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rfqs_buyer_idx ON rfqs(buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rfqs_vendor_idx ON rfqs(vendor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rfq_id uuid NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
  vendor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  lead_time_days int NOT NULL CHECK (lead_time_days >= 0),
  valid_until date,
  terms text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quotations_rfq_idx ON quotations(rfq_id, created_at DESC);

CREATE TABLE IF NOT EXISTS rfq_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rfq_id uuid NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  detail text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
`;

export async function migrate() {
  await db.exec(SCHEMA);
  // RFQs sent together in one request share a batch id, so the buyer can compare their quotations.
  await db.exec("ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS batch_id uuid; CREATE INDEX IF NOT EXISTS rfqs_batch_idx ON rfqs(batch_id);");
}

export async function audit(actorId: string | null, action: string, detail?: string) {
  await q("INSERT INTO audit_events (actor_id, action, detail) VALUES ($1,$2,$3)", [actorId, action, detail ?? null]);
}
