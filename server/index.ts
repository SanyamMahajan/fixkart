import "dotenv/config";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import { audit, DATA_DIR, DOC_DIR, IMAGE_DIR, migrate, one, q } from "./db";
import { seed } from "./seed";
import { endSession, hashPassword, HttpError, loadUser, requireRole, startSession, verifyPassword } from "./security";
import { aiEnabled, aiModel, aiProvider } from "./ai";
import { handleChat, missingFields, productCard, saveListing } from "./chat";
import { CARD_SQL, searchProducts, similarProducts, toCard } from "./search";
import { normalizeSpecs, parseText, specLabel } from "./specs";

try {
  await migrate();
  await seed();
} catch (error) {
  console.error(`
Could not open the FixKart database in "${DATA_DIR}".

Most likely causes:
  1. Another copy of FixKart is already running. Only one copy can use the database at a time.
     Close the other terminal or app window that runs it, then start again.
  2. The data folder was damaged. It only holds sample data, so you can rebuild it:
     stop the app, run "npm run reset", then start again.
`);
  console.error("Details:", error instanceof Error ? error.message : error);
  process.exit(1);
}

const app = express();
app.disable("x-powered-by");
// Hosts such as Render put a proxy in front of the app. Trust its first hop so visitor IPs
// (used by the rate limits) and HTTPS detection (used for Secure cookies) are correct.
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.use(loadUser);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});

const userOf = (req: express.Request): any => (req as any).user;
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const numOrNull = (v: unknown) => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new HttpError(400, "Numbers must be zero or more");
  return n;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idParam = (req: express.Request) => {
  const id = String(req.params.id);
  if (!UUID.test(id)) throw new HttpError(404, "Not found");
  return id;
};

// Uploaded images are public by unguessable URL. Catalogues are never served.
app.use("/media", express.static(IMAGE_DIR, { index: false, maxAge: "7d", dotfiles: "deny" }));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, message: { error: "Too many attempts. Please try again later." } });
const aiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 40, keyGenerator: (req) => userOf(req)?.id ?? "anon", validate: false, message: { error: "Too many messages. Please wait a moment." } });

// --- Accounts ---------------------------------------------------------------
app.post("/api/auth/register", authLimiter, async (req, res) => {
  const email = str(req.body.email, 200).toLowerCase();
  const password = String(req.body.password ?? "");
  const name = str(req.body.name, 120);
  const role = req.body.role;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Enter a valid email address");
  if (password.length < 8) throw new HttpError(400, "Password must be at least 8 characters");
  if (!name) throw new HttpError(400, "Enter your name");
  if (role !== "buyer" && role !== "vendor") throw new HttpError(400, "Choose buyer or vendor");
  const company = str(req.body.company_name, 200);
  if (role === "vendor" && !company) throw new HttpError(400, "Enter your company name");
  if (await one("SELECT 1 FROM users WHERE email=$1", [email])) throw new HttpError(409, "An account with this email already exists");

  const user = await one("INSERT INTO users (email, password_hash, name, phone, role) VALUES ($1,$2,$3,$4,$5) RETURNING id, email, name, role", [email, hashPassword(password), name, str(req.body.phone, 30) || null, role]);
  if (role === "vendor") {
    await q("INSERT INTO vendor_profiles (user_id, company_name, gst_number, city, state) VALUES ($1,$2,$3,$4,$5)", [user.id, company, str(req.body.gst_number, 20) || null, str(req.body.city, 80) || null, str(req.body.state, 80) || null]);
  }
  await audit(user.id, "user.registered", `${role}: ${email}`);
  await startSession(req, res, user.id);
  res.status(201).json({ user });
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  const user = await one("SELECT * FROM users WHERE email=$1", [str(req.body.email, 200).toLowerCase()]);
  if (!user || !verifyPassword(String(req.body.password ?? ""), user.password_hash)) throw new HttpError(401, "Incorrect email or password");
  if (user.status !== "active") throw new HttpError(403, "This account has been suspended");
  await startSession(req, res, user.id);
  res.json({ user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

app.post("/api/auth/logout", async (req, res) => {
  await endSession(req, res);
  res.json({ ok: true });
});

app.get("/api/me", async (req, res) => {
  const user = userOf(req) ?? null;
  const vendor = user?.role === "vendor" ? await one("SELECT * FROM vendor_profiles WHERE user_id=$1", [user.id]) : null;
  res.json({ user, vendor, ai: { enabled: aiEnabled(), provider: aiProvider(), model: aiModel() } });
});

// --- Uploads ----------------------------------------------------------------
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 6 } });

function detectFile(file: Express.Multer.File) {
  const b = file.buffer;
  const name = file.originalname.toLowerCase();
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: "image", mime: "image/jpeg", ext: "jpg" };
  if (b.subarray(0, 4).toString("hex") === "89504e47") return { kind: "image", mime: "image/png", ext: "png" };
  if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return { kind: "image", mime: "image/webp", ext: "webp" };
  if (b.subarray(0, 5).toString() === "%PDF-") return { kind: "pdf", mime: "application/pdf", ext: "pdf" };
  if (name.endsWith(".xlsx") && b.subarray(0, 2).toString() === "PK") return { kind: "sheet", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ext: "xlsx" };
  if (name.endsWith(".csv") && !b.includes(0)) return { kind: "sheet", mime: "text/csv", ext: "csv" };
  return null;
}

app.post("/api/uploads", requireRole("buyer", "vendor"), aiLimiter, upload.array("files", 6), async (req, res) => {
  const saved: any[] = [];
  for (const file of (req.files as Express.Multer.File[]) ?? []) {
    const type = detectFile(file);
    if (!type) throw new HttpError(415, `${file.originalname}: use JPG, PNG, WEBP, PDF, XLSX or CSV`);
    if (type.kind === "image" && file.size > 5 * 1024 * 1024) throw new HttpError(413, `${file.originalname}: images must be under 5 MB`);
    if (type.kind !== "image" && userOf(req).role !== "vendor") throw new HttpError(403, "Only vendors can upload catalogues");
    const storedName = `${randomUUID()}.${type.ext}`;
    fs.writeFileSync(path.join(type.kind === "image" ? IMAGE_DIR : DOC_DIR, storedName), file.buffer);
    const row = await one(
      "INSERT INTO attachments (owner_id, kind, mime, stored_name, original_name, size_bytes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, kind, original_name",
      [userOf(req).id, type.kind, type.mime, storedName, file.originalname.slice(0, 200), file.size],
    );
    saved.push({ id: row.id, kind: row.kind, name: row.original_name, url: type.kind === "image" ? `/media/${storedName}` : null });
  }
  res.status(201).json({ files: saved });
});

// --- Chat -------------------------------------------------------------------
app.post("/api/chat", requireRole("buyer", "vendor"), aiLimiter, async (req, res) => {
  const text = str(req.body.text, 4000);
  const attachmentIds = Array.isArray(req.body.attachmentIds) ? req.body.attachmentIds.filter((x: unknown) => typeof x === "string" && UUID.test(x)).slice(0, 6) : [];
  const action = req.body.action && UUID.test(String(req.body.action.productId)) && ["submit", "discard"].includes(req.body.action.type) ? req.body.action : undefined;
  if (!text && !attachmentIds.length && !action) throw new HttpError(400, "Type a message or attach a file");
  const conversationId = req.body.conversationId && UUID.test(req.body.conversationId) ? req.body.conversationId : undefined;
  res.json(await handleChat(userOf(req), { conversationId, text, attachmentIds, action }));
});

app.get("/api/conversations", requireRole("buyer", "vendor"), async (req, res) => {
  res.json({ conversations: await q("SELECT id, title, updated_at FROM conversations WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 50", [userOf(req).id]) });
});

app.get("/api/conversations/:id", requireRole("buyer", "vendor"), async (req, res) => {
  const conv = await one("SELECT id, title, draft_product_id FROM conversations WHERE id=$1 AND user_id=$2", [idParam(req), userOf(req).id]);
  if (!conv) throw new HttpError(404, "Conversation not found");
  res.json({ conversation: conv, messages: await q("SELECT * FROM messages WHERE conversation_id=$1 ORDER BY created_at", [conv.id]) });
});

// --- Catalogue browsing -----------------------------------------------------
app.get("/api/categories", async (_req, res) => {
  res.json({
    categories: await q(`SELECT c.id, c.slug, c.name, count(p.id)::int AS product_count
      FROM categories c LEFT JOIN products p ON p.category_id = c.id AND p.status='published'
        AND EXISTS (SELECT 1 FROM vendor_profiles v WHERE v.user_id = p.vendor_id AND v.status='approved')
      WHERE c.active GROUP BY c.id ORDER BY c.sort_order, c.name`),
  });
});

app.get("/api/products", async (req, res) => {
  const params: any[] = [];
  const where = ["p.status='published'", "v.status='approved'"];
  if (req.query.category) { params.push(String(req.query.category)); where.push(`c.slug=$${params.length}`); }
  const text = str(req.query.q, 100);
  if (text) { params.push(`%${text}%`); where.push(`(p.name ILIKE $${params.length} OR p.spec_text ILIKE $${params.length})`); }
  const rows = await q(`${CARD_SQL} WHERE ${where.join(" AND ")} ORDER BY p.created_at DESC, p.name LIMIT 60`, params);
  res.json({ products: rows.map(toCard) });
});

app.get("/api/products/:id", async (req, res) => {
  const product = await productCard(idParam(req));
  const user = userOf(req);
  if (!product) throw new HttpError(404, "Product not found");
  const isPublic = product.status === "published" && product.vendor_status === "approved";
  if (!isPublic && user?.role !== "admin" && user?.id !== product.vendor_id) throw new HttpError(404, "Product not found");
  const images = await q("SELECT a.stored_name FROM product_images pi JOIN attachments a ON a.id=pi.attachment_id WHERE pi.product_id=$1 ORDER BY pi.position", [product.id]);
  const specs = Object.entries(product.specs ?? {}).map(([key, value]) => ({ key, label: specLabel(key), value }));
  res.json({ product: { ...product, specList: specs, images: images.map((i) => `/media/${i.stored_name}`) }, similar: await similarProducts(product.id) });
});

// --- Public landing page ----------------------------------------------------
// Visitors can try search without an account. This path uses the free rule-based
// parser only, never the paid AI, and is rate limited per visitor.
const publicLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, message: { error: "Too many searches. Please wait a moment." } });

app.post("/api/public/search", publicLimiter, async (req, res) => {
  const text = str(req.body?.text, 300);
  if (!text) throw new HttpError(400, "Type what you need");
  const parsed = parseText(text);
  const requirement = { productType: parsed.productType, categorySlug: parsed.categorySlug, specs: parsed.specs, quantity: parsed.quantity, unit: parsed.unit, terms: text };
  const results = await searchProducts(requirement, 8);
  const vendors = new Set(results.exact.map((p: any) => p.vendor_id)).size;
  res.json({ requirement, exact: results.exact, near: results.near, vendors });
});

app.get("/api/public/stats", async (_req, res) => {
  const row = await one(`SELECT
      (SELECT count(*)::int FROM products p JOIN vendor_profiles v ON v.user_id=p.vendor_id WHERE p.status='published' AND v.status='approved') AS products,
      (SELECT count(*)::int FROM vendor_profiles WHERE status='approved') AS vendors,
      (SELECT count(*)::int FROM categories WHERE active) AS categories`);
  res.json(row);
});

// --- Vendor -----------------------------------------------------------------
app.get("/api/vendor/products", requireRole("vendor"), async (req, res) => {
  const rows = (await q(`${CARD_SQL} WHERE p.vendor_id=$1 AND p.status <> 'archived' ORDER BY p.updated_at DESC`, [userOf(req).id])).map(toCard);
  res.json({ products: rows.map((p) => ({ ...p, missing: missingFields(p) })) });
});

async function ownProduct(req: express.Request) {
  const product = await productCard(idParam(req));
  if (!product || product.vendor_id !== userOf(req).id) throw new HttpError(404, "Product not found");
  return product;
}

app.patch("/api/vendor/products/:id", requireRole("vendor"), async (req, res) => {
  const p = await ownProduct(req);
  const name = str(req.body.name, 200) || p.name;
  const description = req.body.description !== undefined ? str(req.body.description, 3000) : p.description;
  const price = req.body.price !== undefined ? numOrNull(req.body.price) : p.price;
  const stock = req.body.stock !== undefined ? numOrNull(req.body.stock) : p.stock;
  const moq = req.body.moq !== undefined ? numOrNull(req.body.moq) : p.moq;
  const specs = req.body.specs && typeof req.body.specs === "object" ? normalizeSpecs(req.body.specs) : p.specs;
  const contentChanged = name !== p.name || description !== p.description || JSON.stringify(specs) !== JSON.stringify(p.specs);
  // Price and stock can change freely. A content change on a live listing is reviewed again.
  const status = p.status === "published" && contentChanged ? "pending" : p.status;
  await q("UPDATE products SET name=$1, description=$2, price=$3, stock=$4, moq=$5, specs=$6::jsonb, spec_text=$7, status=$8, updated_at=now() WHERE id=$9", [name, description, price, stock, moq, JSON.stringify(specs), Object.values(specs).join(" "), status, p.id]);
  const product = await productCard(p.id);
  res.json({ product, missing: missingFields(product) });
});

app.post("/api/vendor/products/:id/submit", requireRole("vendor"), async (req, res) => {
  const p = await ownProduct(req);
  if (!["draft", "rejected"].includes(p.status)) throw new HttpError(409, "This listing has already been submitted");
  const missing = missingFields(p);
  if (missing.length) throw new HttpError(422, `Still needed: ${missing.join(" ")}`);
  await q("UPDATE products SET status='pending', review_note=NULL, updated_at=now() WHERE id=$1", [p.id]);
  await audit(userOf(req).id, "product.submitted", p.name);
  res.json({ product: await productCard(p.id) });
});

app.post("/api/vendor/products/submit-complete", requireRole("vendor"), async (req, res) => {
  const drafts = (await q(`${CARD_SQL} WHERE p.vendor_id=$1 AND p.status='draft'`, [userOf(req).id])).map(toCard);
  const ready = drafts.filter((p) => missingFields(p).length === 0);
  for (const p of ready) await q("UPDATE products SET status='pending', updated_at=now() WHERE id=$1", [p.id]);
  if (ready.length) await audit(userOf(req).id, "product.bulk_submitted", `${ready.length} listings`);
  res.json({ submitted: ready.length, remaining: drafts.length - ready.length });
});

app.delete("/api/vendor/products/:id", requireRole("vendor"), async (req, res) => {
  const p = await ownProduct(req);
  await q("UPDATE products SET status='archived', updated_at=now() WHERE id=$1", [p.id]);
  res.json({ ok: true });
});

app.get("/api/vendor/profile", requireRole("vendor"), async (req, res) => {
  res.json({ profile: await one("SELECT * FROM vendor_profiles WHERE user_id=$1", [userOf(req).id]) });
});

app.put("/api/vendor/profile", requireRole("vendor"), async (req, res) => {
  const company = str(req.body.company_name, 200);
  if (!company) throw new HttpError(400, "Enter your company name");
  res.json({
    profile: await one("UPDATE vendor_profiles SET company_name=$1, gst_number=$2, city=$3, state=$4, address=$5, about=$6 WHERE user_id=$7 RETURNING *",
      [company, str(req.body.gst_number, 20) || null, str(req.body.city, 80) || null, str(req.body.state, 80) || null, str(req.body.address, 300) || null, str(req.body.about, 1000) || null, userOf(req).id]),
  });
});

// --- RFQs and quotations ----------------------------------------------------
const RFQ_SQL = `
  SELECT r.*, b.name AS buyer_name, b.email AS buyer_email, vp.company_name AS vendor_name,
    (SELECT count(*)::int FROM quotations qu WHERE qu.rfq_id = r.id) AS quote_count,
    lq.unit_price AS quote_price, lq.lead_time_days AS quote_lead, lq.valid_until AS quote_valid, vp.city AS vendor_city
  FROM rfqs r JOIN users b ON b.id = r.buyer_id JOIN vendor_profiles vp ON vp.user_id = r.vendor_id
  LEFT JOIN LATERAL (SELECT unit_price, lead_time_days, valid_until FROM quotations qu WHERE qu.rfq_id = r.id ORDER BY qu.created_at DESC LIMIT 1) lq ON true`;

// Vendor dashboard: listings, enquiries and quotation results for the signed-in vendor.
app.get("/api/vendor/stats", requireRole("vendor"), async (req, res) => {
  const id = userOf(req).id;
  const listings = await q("SELECT status, count(*)::int AS n FROM products WHERE vendor_id=$1 AND status <> 'archived' GROUP BY status", [id]);
  const rfqs = await q("SELECT status, count(*)::int AS n FROM rfqs WHERE vendor_id=$1 GROUP BY status", [id]);
  const value = await one("SELECT coalesce(sum(qu.unit_price * r.quantity), 0)::float AS quoted, coalesce(sum(qu.unit_price * r.quantity) FILTER (WHERE r.status='accepted'), 0)::float AS won FROM rfqs r JOIN LATERAL (SELECT unit_price FROM quotations x WHERE x.rfq_id=r.id ORDER BY x.created_at DESC LIMIT 1) qu ON true WHERE r.vendor_id=$1", [id]);
  const top = await q("SELECT p.id, p.name, count(r.id)::int AS enquiries FROM products p JOIN rfqs r ON r.product_id=p.id WHERE p.vendor_id=$1 GROUP BY p.id, p.name ORDER BY enquiries DESC, p.name LIMIT 5", [id]);
  const recent = await q(`${RFQ_SQL} WHERE r.vendor_id=$1 ORDER BY r.created_at DESC LIMIT 5`, [id]);
  res.json({ listings, rfqs, value, top, recent });
});

app.post("/api/rfqs", requireRole("buyer"), async (req, res) => {
  const ids: string[] = Array.isArray(req.body.productIds) ? req.body.productIds.filter((x: unknown) => typeof x === "string" && UUID.test(x)).slice(0, 10) : [];
  const quantity = Number(req.body.quantity);
  if (!ids.length) throw new HttpError(400, "Choose at least one product");
  if (!Number.isFinite(quantity) || quantity <= 0) throw new HttpError(400, "Enter a quantity above zero");
  const neededBy = str(req.body.needed_by, 10);
  if (neededBy && !/^\d{4}-\d{2}-\d{2}$/.test(neededBy)) throw new HttpError(400, "Enter a valid date");
  const created: any[] = [];
  const batchId = randomUUID();
  for (const id of ids) {
    const p = await productCard(id);
    if (!p || p.status !== "published" || p.vendor_status !== "approved") continue;
    created.push(await one(
      `INSERT INTO rfqs (buyer_id, vendor_id, product_id, product_name, quantity, unit, requirements, delivery_location, needed_by, batch_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [userOf(req).id, p.vendor_id, p.id, p.name, quantity, str(req.body.unit, 20) || p.price_unit, str(req.body.requirements, 2000) || null, str(req.body.delivery_location, 200) || null, neededBy || null, batchId],
    ));
  }
  if (!created.length) throw new HttpError(400, "Those products are no longer available");
  await audit(userOf(req).id, "rfq.created", `${created.length} RFQ(s), ${created[0].product_name}`);
  res.status(201).json({ rfqs: created });
});

app.get("/api/rfqs", requireRole("buyer", "vendor"), async (req, res) => {
  const user = userOf(req);
  const column = user.role === "buyer" ? "r.buyer_id" : "r.vendor_id";
  res.json({ rfqs: await q(`${RFQ_SQL} WHERE ${column}=$1 ORDER BY r.created_at DESC LIMIT 200`, [user.id]) });
});

async function rfqFor(req: express.Request) {
  const rfq = await one(`${RFQ_SQL} WHERE r.id=$1`, [idParam(req)]);
  const user = userOf(req);
  if (!rfq || (user.role !== "admin" && rfq.buyer_id !== user.id && rfq.vendor_id !== user.id)) throw new HttpError(404, "RFQ not found");
  return rfq;
}

app.get("/api/rfqs/:id", requireRole(), async (req, res) => {
  const rfq = await rfqFor(req);
  const quotations = await q("SELECT * FROM quotations WHERE rfq_id=$1 ORDER BY created_at DESC", [rfq.id]);
  const messages = await q("SELECT m.id, m.body, m.created_at, m.sender_id, u.name AS sender_name, u.role AS sender_role FROM rfq_messages m JOIN users u ON u.id=m.sender_id WHERE m.rfq_id=$1 ORDER BY m.created_at", [rfq.id]);
  res.json({ rfq, quotations: quotations.map((x) => ({ ...x, unit_price: Number(x.unit_price), total: Number(x.unit_price) * Number(rfq.quantity) })), messages });
});

app.post("/api/rfqs/:id/quotations", requireRole("vendor"), async (req, res) => {
  const rfq = await rfqFor(req);
  if (rfq.vendor_id !== userOf(req).id) throw new HttpError(403, "This RFQ was sent to another vendor");
  if (rfq.status === "closed" || rfq.status === "accepted") throw new HttpError(409, "This RFQ is no longer open");
  const unitPrice = Number(req.body.unit_price);
  const leadTime = Number(req.body.lead_time_days);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new HttpError(400, "Enter a unit price above zero");
  if (!Number.isInteger(leadTime) || leadTime < 0) throw new HttpError(400, "Enter the lead time in whole days");
  const validUntil = str(req.body.valid_until, 10);
  if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) throw new HttpError(400, "Enter a valid date");
  const quotation = await one("INSERT INTO quotations (rfq_id, vendor_id, unit_price, lead_time_days, valid_until, terms) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *", [rfq.id, userOf(req).id, unitPrice, leadTime, validUntil || null, str(req.body.terms, 2000) || null]);
  await q("UPDATE rfqs SET status='quoted' WHERE id=$1", [rfq.id]);
  await audit(userOf(req).id, "quotation.submitted", `${rfq.product_name} at ${unitPrice}`);
  res.status(201).json({ quotation });
});

app.post("/api/rfqs/:id/messages", requireRole("buyer", "vendor"), async (req, res) => {
  const rfq = await rfqFor(req);
  const body = str(req.body.body, 2000);
  if (!body) throw new HttpError(400, "Write a message");
  res.status(201).json({ message: await one("INSERT INTO rfq_messages (rfq_id, sender_id, body) VALUES ($1,$2,$3) RETURNING *", [rfq.id, userOf(req).id, body]) });
});

app.post("/api/rfqs/:id/accept", requireRole("buyer"), async (req, res) => {
  const rfq = await rfqFor(req);
  if (rfq.buyer_id !== userOf(req).id) throw new HttpError(403, "Not your RFQ");
  if (rfq.status !== "quoted") throw new HttpError(409, "Only a quoted RFQ can be accepted");
  await q("UPDATE rfqs SET status='accepted' WHERE id=$1", [rfq.id]);
  await audit(userOf(req).id, "rfq.accepted", rfq.product_name);
  res.json({ ok: true });
});

// --- Admin ------------------------------------------------------------------
const admin = express.Router();
admin.use(requireRole("admin"));

admin.get("/stats", async (_req, res) => {
  const count = async (sql: string) => Number((await one(`SELECT count(*) AS n FROM ${sql}`))?.n ?? 0);
  res.json({
    buyers: await count("users WHERE role='buyer'"),
    vendors: await count("vendor_profiles WHERE status='approved'"),
    pendingVendors: await count("vendor_profiles WHERE status='pending'"),
    published: await count("products WHERE status='published'"),
    pendingProducts: await count("products WHERE status='pending'"),
    rfqs: await count("rfqs"),
    openRfqs: await count("rfqs WHERE status='open'"),
    quotations: await count("quotations"),
  });
});

admin.get("/insights", async (_req, res) => {
  res.json({
    rfqStatus: await q("SELECT status, count(*)::int AS n FROM rfqs GROUP BY status"),
    vendors: await q(`SELECT v.company_name AS name, v.city,
        (SELECT count(*)::int FROM products p WHERE p.vendor_id=v.user_id AND p.status='published') AS products,
        (SELECT count(*)::int FROM rfqs r WHERE r.vendor_id=v.user_id) AS rfqs,
        (SELECT count(*)::int FROM rfqs r WHERE r.vendor_id=v.user_id AND EXISTS (SELECT 1 FROM quotations qu WHERE qu.rfq_id=r.id)) AS quotes
      FROM vendor_profiles v WHERE v.status='approved' ORDER BY products DESC, name`),
    quotedValue: Number((await one("SELECT coalesce(sum(qu.unit_price * r.quantity),0)::float AS v FROM quotations qu JOIN rfqs r ON r.id=qu.rfq_id"))?.v ?? 0),
  });
});

admin.get("/activity", async (_req, res) => {
  res.json({ events: await q("SELECT e.*, u.name AS actor_name FROM audit_events e LEFT JOIN users u ON u.id=e.actor_id ORDER BY e.created_at DESC LIMIT 100") });
});

admin.get("/users", async (_req, res) => {
  res.json({ users: await q(`SELECT u.id, u.email, u.name, u.role, u.status, u.created_at, v.company_name, v.status AS vendor_status,
    (SELECT count(*)::int FROM products p WHERE p.vendor_id=u.id) AS products
    FROM users u LEFT JOIN vendor_profiles v ON v.user_id=u.id ORDER BY u.created_at DESC LIMIT 500`) });
});

admin.patch("/users/:id", async (req, res) => {
  const id = idParam(req);
  if (!["active", "suspended"].includes(req.body.status)) throw new HttpError(400, "Invalid status");
  if (id === userOf(req).id) throw new HttpError(400, "You cannot suspend your own account");
  const user = await one("UPDATE users SET status=$1 WHERE id=$2 RETURNING email", [req.body.status, id]);
  if (!user) throw new HttpError(404, "User not found");
  if (req.body.status === "suspended") await q("DELETE FROM sessions WHERE user_id=$1", [id]);
  await audit(userOf(req).id, `user.${req.body.status}`, user.email);
  res.json({ ok: true });
});

admin.patch("/vendors/:id", async (req, res) => {
  if (!["approved", "rejected", "suspended", "pending"].includes(req.body.status)) throw new HttpError(400, "Invalid status");
  const v = await one("UPDATE vendor_profiles SET status=$1 WHERE user_id=$2 RETURNING company_name", [req.body.status, idParam(req)]);
  if (!v) throw new HttpError(404, "Vendor not found");
  await audit(userOf(req).id, `vendor.${req.body.status}`, v.company_name);
  res.json({ ok: true });
});

admin.get("/products", async (req, res) => {
  const status = str(req.query.status, 20);
  const rows = status ? await q(`${CARD_SQL} WHERE p.status=$1 ORDER BY p.updated_at DESC LIMIT 300`, [status]) : await q(`${CARD_SQL} WHERE p.status <> 'draft' ORDER BY p.updated_at DESC LIMIT 300`);
  res.json({ products: rows.map(toCard) });
});

admin.post("/products", async (req, res) => {
  const vendorId = String(req.body.vendor_id ?? "");
  if (!UUID.test(vendorId) || !(await one("SELECT 1 FROM vendor_profiles WHERE user_id=$1", [vendorId]))) throw new HttpError(400, "Choose a vendor");
  const name = str(req.body.name, 200);
  if (!name) throw new HttpError(400, "Enter a product name");
  const parsed = parseText(`${name} ${str(req.body.specs, 1000)}`);
  const id = await saveListing(vendorId, null, {
    name, product_type: parsed.productType, category_slug: str(req.body.category_slug, 60) || parsed.categorySlug, brand: null, description: str(req.body.description, 3000) || null,
    specs: parsed.specs, price: numOrNull(req.body.price), price_unit: str(req.body.price_unit, 20) || null, stock: numOrNull(req.body.stock), moq: numOrNull(req.body.moq),
  }, "admin");
  await q("UPDATE products SET status='pending' WHERE id=$1", [id]);
  await audit(userOf(req).id, "product.created_by_admin", name);
  res.status(201).json({ product: await productCard(id) });
});

admin.patch("/products/:id", async (req, res) => {
  const id = idParam(req);
  const p = await productCard(id);
  if (!p) throw new HttpError(404, "Product not found");
  if (req.body.action === "approve") {
    if (p.vendor_status !== "approved") throw new HttpError(409, `Approve the vendor "${p.vendor_name}" first`);
    await q("UPDATE products SET status='published', review_note=NULL, updated_at=now() WHERE id=$1", [id]);
  } else if (req.body.action === "reject") {
    await q("UPDATE products SET status='rejected', review_note=$1, updated_at=now() WHERE id=$2", [str(req.body.note, 500) || "Rejected by admin", id]);
  } else if (req.body.action === "unpublish") {
    await q("UPDATE products SET status='pending', updated_at=now() WHERE id=$1", [id]);
  } else throw new HttpError(400, "Invalid action");
  await audit(userOf(req).id, `product.${req.body.action}`, p.name);
  res.json({ ok: true });
});

admin.get("/categories", async (_req, res) => {
  res.json({ categories: await q("SELECT c.*, (SELECT count(*)::int FROM products p WHERE p.category_id=c.id) AS product_count FROM categories c ORDER BY c.sort_order, c.name") });
});

admin.post("/categories", async (req, res) => {
  const name = str(req.body.name, 120);
  if (!name) throw new HttpError(400, "Enter a category name");
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (await one("SELECT 1 FROM categories WHERE slug=$1", [slug])) throw new HttpError(409, "This category already exists");
  const category = await one("INSERT INTO categories (slug, name, sort_order) VALUES ($1,$2,(SELECT COALESCE(max(sort_order),0)+10 FROM categories)) RETURNING *", [slug, name]);
  await audit(userOf(req).id, "category.created", name);
  res.status(201).json({ category });
});

admin.patch("/categories/:id", async (req, res) => {
  const id = idParam(req);
  const name = str(req.body.name, 120);
  const category = await one("UPDATE categories SET name=COALESCE(NULLIF($1,''), name), active=COALESCE($2, active) WHERE id=$3 RETURNING *", [name, typeof req.body.active === "boolean" ? req.body.active : null, id]);
  if (!category) throw new HttpError(404, "Category not found");
  await audit(userOf(req).id, "category.updated", category.name);
  res.json({ category });
});

admin.get("/rfqs", async (_req, res) => {
  res.json({ rfqs: await q(`${RFQ_SQL} ORDER BY r.created_at DESC LIMIT 300`) });
});

app.use("/api/admin", admin);

app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof multer.MulterError) return res.status(413).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Files must be under 25 MB" : err.message });
  const status = err.status && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? "Something went wrong. Please try again." : err.message });
});

// --- Frontend ---------------------------------------------------------------
if (process.env.NODE_ENV === "production") {
  const dist = path.resolve("dist");
  app.use(express.static(dist));
  app.get("/{*path}", (_req, res) => res.sendFile(path.join(dist, "index.html")));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
}

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`FixKart running at http://localhost:${port}`);
  console.log(aiEnabled() ? `AI: ${aiProvider()} (${aiModel()})` : "AI: OFF. Add GEMINI_API_KEY or ANTHROPIC_API_KEY to .env for photo reading and full understanding.");
});
