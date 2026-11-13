import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { q, one, audit, IMAGE_DIR, DOC_DIR } from "./db";
import { aiBuyerTurn, aiCatalogue, aiEnabled, aiProvider, aiVendorTurn, describeAIError, ImagePart, ListingAI } from "./ai";
import { buildDescription, buildName, criticalMissing, normalizeSpecs, parseText, Specs } from "./specs";
import { CARD_SQL, Requirement, searchProducts, toCard } from "./search";

export interface ChatInput {
  conversationId?: string;
  text: string;
  attachmentIds: string[];
  action?: { type: "submit" | "discard"; productId: string };
}
interface User { id: string; role: string; name: string }
interface Reply { body: string; payload?: any }

// Limit on rows sent through a single catalogue pass. Vendors are told when it applies.
const MAX_CATALOGUE_ROWS = 200;

const categories = () => q<{ id: string; slug: string; name: string }>("SELECT id, slug, name FROM categories WHERE active ORDER BY sort_order");

async function loadAttachments(userId: string, ids: string[]) {
  if (!ids.length) return [];
  return q("SELECT * FROM attachments WHERE id = ANY($1::uuid[]) AND owner_id = $2", [ids, userId]);
}

const toImageParts = (atts: any[]): ImagePart[] =>
  atts.filter((a) => a.kind === "image").map((a) => ({
    mime: a.mime,
    base64: fs.readFileSync(path.join(IMAGE_DIR, a.stored_name)).toString("base64"),
  }));

const specText = (specs: Specs) =>
  Object.values(specs).join(" ") + (specs.thread_size && specs.length_mm ? ` ${specs.thread_size}x${specs.length_mm}` : "");

export async function productCard(id: string) {
  const row = await one(`${CARD_SQL} WHERE p.id = $1`, [id]);
  return row ? toCard(row) : null;
}

export function missingFields(p: any): string[] {
  const out = criticalMissing(p.product_type, p.specs ?? {}).map((m) => m.question);
  if (p.price == null) out.push("What is the price per unit in rupees?");
  if (p.stock == null) out.push("How much stock is available?");
  if (p.moq == null) out.push("What is the minimum order quantity?");
  if (!p.category_slug) out.push("Which category does this belong to?");
  return out;
}

export async function saveListing(vendorId: string, existingId: string | null, l: ListingAI, source: string) {
  const cats = await categories();
  const categoryId = cats.find((c) => c.slug === l.category_slug)?.id ?? null;
  const specs = normalizeSpecs(l.specs ?? {});
  const name = l.name?.trim() || buildName(l.product_type, specs);
  const description = l.description?.trim() || buildDescription(name, l.product_type, specs);
  const values = [name, l.product_type, categoryId, l.brand, description, JSON.stringify(specs), specText(specs), l.price, l.price_unit || "piece", l.stock, l.moq, source];
  if (existingId) {
    await q(
      `UPDATE products SET name=$1, product_type=$2, category_id=COALESCE($3, category_id), brand=$4, description=$5, specs=$6::jsonb,
         spec_text=$7, price=$8, price_unit=$9, stock=$10, moq=$11, ai_source=$12, updated_at=now() WHERE id=$13 AND vendor_id=$14`,
      [...values, existingId, vendorId],
    );
    return existingId;
  }
  const row = await one<{ id: string }>(
    `INSERT INTO products (name, product_type, category_id, brand, description, specs, spec_text, price, price_unit, stock, moq, ai_source, vendor_id, status)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,'draft') RETURNING id`,
    [...values, vendorId],
  );
  return row!.id;
}

async function attachImages(productId: string, atts: any[]) {
  let position = Number((await one("SELECT count(*) AS n FROM product_images WHERE product_id = $1", [productId]))?.n ?? 0);
  for (const a of atts.filter((x) => x.kind === "image")) {
    await q("INSERT INTO product_images (product_id, attachment_id, position) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [productId, a.id, position++]);
  }
}

const draftAsListing = (p: any): ListingAI | null =>
  p && {
    name: p.name, product_type: p.product_type, category_slug: p.category_slug, brand: p.brand, description: p.description,
    specs: p.specs, price: p.price, price_unit: p.price_unit, stock: p.stock, moq: p.moq,
  };

// Used when AI is unavailable: applies whatever the parser recognises to the draft.
function ruleVendorTurn(text: string, draft: ListingAI | null, customName: boolean) {
  const parsed = parseText(text);
  const specs = { ...(draft?.specs ?? {}), ...parsed.specs };
  const nameCmd = text.match(/(?:^|\b)(?:name\s*[:=]|rename(?:\s+it)?\s+to|call it)\s*(.+)$/i);
  const stock = parsed.stock ?? (parsed.moq == null && parsed.quantity != null ? parsed.quantity : parsed.quantity != null && parsed.quantity !== parsed.moq ? parsed.quantity : null);
  const type = parsed.productType ?? draft?.product_type ?? null;
  const changed = Boolean(parsed.productType) || Object.keys(parsed.specs).length > 0;
  const listing: ListingAI = {
    name: nameCmd ? nameCmd[1].trim() : changed && !customName ? buildName(type, specs) : draft?.name ?? null,
    product_type: type,
    category_slug: parsed.categorySlug ?? draft?.category_slug ?? null,
    brand: draft?.brand ?? null,
    description: changed ? null : draft?.description ?? null,
    specs,
    price: parsed.price ?? draft?.price ?? null,
    price_unit: parsed.unit ?? draft?.price_unit ?? null,
    stock: stock ?? draft?.stock ?? null,
    moq: parsed.moq ?? draft?.moq ?? null,
  };
  const understood = changed || parsed.price != null || parsed.moq != null || stock != null || Boolean(nameCmd);
  return { listing, understood, customName: customName || Boolean(nameCmd) };
}

async function submitDraft(user: User, conv: any, productId: string): Promise<Reply> {
  const product = await productCard(productId);
  if (!product || product.vendor_id !== user.id) return { body: "I could not find that draft." };
  if (product.status !== "draft" && product.status !== "rejected") {
    return { body: `This listing is already ${product.status === "pending" ? "waiting for approval" : product.status}.`, payload: { type: "draft", product, missing: [] } };
  }
  const missing = missingFields(product);
  if (missing.length) return { body: `Almost there. Before this can be submitted: ${missing.join(" ")}`, payload: { type: "draft", product, missing } };
  await q("UPDATE products SET status='pending', review_note=NULL, updated_at=now() WHERE id=$1", [productId]);
  await q("UPDATE conversations SET draft_product_id=NULL, context=context - 'customName' WHERE id=$1", [conv.id]);
  await audit(user.id, "product.submitted", product.name);
  const updated = await productCard(productId);
  const vendorNote = updated.vendor_status === "approved" ? "" : " Your business profile also needs admin approval before listings can go live.";
  return { body: `Submitted "${updated.name}" for FixKart approval. It goes live as soon as an admin approves it.${vendorNote} Send another photo or description to add your next product.`, payload: { type: "draft", product: updated, missing: [] } };
}

async function discardDraft(user: User, conv: any, productId: string): Promise<Reply> {
  await q("UPDATE conversations SET draft_product_id=NULL, context=context - 'customName' WHERE id=$1", [conv.id]);
  await q("DELETE FROM products WHERE id=$1 AND vendor_id=$2 AND status='draft'", [productId, user.id]);
  return { body: "Draft discarded. Send a photo or description whenever you are ready to list another product." };
}

const VENDOR_HELP = 'Send a product photo with a short note, such as "SS304 Hex Bolt, M10 x 50 mm, full thread, 5,000 pieces", and I will build the listing. You can also upload a PDF or Excel catalogue.';

async function vendorChat(user: User, conv: any, text: string, atts: any[]): Promise<Reply> {
  const docs = atts.filter((a) => a.kind !== "image");
  if (docs.length) return catalogueReply(user, docs);

  const draftId: string | null = conv.draft_product_id;
  const draft = draftId ? await productCard(draftId) : null;

  // Short commands are handled directly, so they stay fast and predictable.
  if (draft && atts.length === 0 && text.length < 40) {
    if (/^\s*(approve|publish|submit|looks good|confirm|go live|ok(?:ay)?,? (?:publish|submit))\b/i.test(text)) return submitDraft(user, conv, draft.id);
    if (/^\s*(discard|cancel|delete|remove)\b/i.test(text)) return discardDraft(user, conv, draft.id);
  }

  const images = toImageParts(atts);
  let listing: ListingAI | null = null;
  let aiReply = "";
  let source = "rules";
  let notice: string | undefined;
  let customName = Boolean(conv.context?.customName);

  if (aiEnabled()) {
    try {
      const turn = await aiVendorTurn({ draft: draftAsListing(draft) as any, text, images, categories: await categories() });
      if (turn.intent === "submit_listing" && draft) return submitDraft(user, conv, draft.id);
      if (turn.intent === "discard_listing" && draft) return discardDraft(user, conv, draft.id);
      if (turn.intent === "other") return { body: turn.reply || VENDOR_HELP, payload: { ai: aiProvider() ?? "ai" } };
      listing = turn.listing;
      aiReply = turn.reply;
      source = aiProvider() ?? "ai";
    } catch (error) {
      notice = describeAIError(error);
      console.error("[ai] vendor turn failed:", error);
    }
  }

  if (!listing) {
    const rule = ruleVendorTurn(text, draftAsListing(draft), customName);
    if (!rule.understood && !images.length) {
      return { body: draft ? `I did not catch a change there. Try "price 14.50", "MOQ 500", "stock 8000" or "length 60 mm".` : VENDOR_HELP, payload: { ai: "rules", notice } };
    }
    listing = rule.listing;
    customName = rule.customName;
    if (images.length && !rule.understood && !draft) {
      if (!aiEnabled() || notice) aiReply = "Photo saved. Reading photos needs AI, so please type the product name and specifications.";
    }
    if (!listing.name) listing.name = "Untitled product";
  }

  const id = await saveListing(user.id, draftId, listing, source);
  await attachImages(id, atts);
  await q("UPDATE conversations SET draft_product_id=$1, context = context || $2::jsonb WHERE id=$3", [id, JSON.stringify({ customName }), conv.id]);
  const product = await productCard(id);
  const missing = missingFields(product);
  const lead = aiReply || (draft ? "Updated the draft." : "Here is the draft listing.");
  const ask = missing.length ? ` ${missing.join(" ")}` : " Everything needed is here. Approve it to send for publishing.";
  return { body: lead + ask, payload: { type: "draft", product, missing, ai: source, notice } };
}

function splitCsvLine(line: string): string[] {
  return [...line.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)]
    .slice(0, -1)
    .map((m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"').trim());
}

async function readTable(file: any): Promise<string[][]> {
  const full = path.join(DOC_DIR, file.stored_name);
  if (file.original_name.toLowerCase().endsWith(".csv")) {
    return fs.readFileSync(full, "utf8").split(/\r?\n/).filter((l) => l.trim()).map(splitCsvLine);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(full);
  const rows: string[][] = [];
  workbook.worksheets[0]?.eachRow({ includeEmpty: false }, (row) => {
    const values = (row.values as any[]).slice(1).map((v) => {
      if (v == null) return "";
      if (typeof v === "object") return String(v.result ?? v.text ?? v.richText?.map((t: any) => t.text).join("") ?? "");
      return String(v);
    });
    rows.push(values);
  });
  return rows;
}

function ruleCatalogue(rows: string[][]): ListingAI[] {
  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const col = (re: RegExp) => headers.findIndex((h) => re.test(h));
  const nameCol = col(/product|item|name|description/);
  const priceCol = col(/price|rate|mrp/);
  const stockCol = col(/stock|qty|quantity|available/);
  const moqCol = col(/moq|min/);
  const money = (s?: string) => {
    const n = Number(String(s ?? "").replace(/[^\d.]/g, ""));
    return s && Number.isFinite(n) && n > 0 ? n : null;
  };
  const skip = new Set([priceCol, stockCol, moqCol]);
  return rows.slice(1).map((row) => {
    const labelled = row.map((v, i) => (skip.has(i) || !v ? "" : i === nameCol ? v : `${headers[i]} ${v}`)).join(" ");
    const parsed = parseText(labelled);
    const name = row[nameCol]?.trim() || null;
    return {
      name: parsed.productType ? buildName(parsed.productType, parsed.specs) : name,
      product_type: parsed.productType, category_slug: parsed.categorySlug, brand: null, description: null, specs: parsed.specs,
      price: money(row[priceCol]), price_unit: parsed.unit, stock: money(row[stockCol]), moq: money(row[moqCol]),
    };
  }).filter((l) => l.name);
}

async function catalogueReply(user: User, docs: any[]): Promise<Reply> {
  const cats = await categories();
  const created: any[] = [];
  const notes: string[] = [];
  let source = "rules";
  let notice: string | undefined;

  for (const doc of docs) {
    let listings: ListingAI[] = [];
    if (doc.kind === "pdf") {
      if (!aiEnabled()) { notes.push(`${doc.original_name}: reading PDFs needs the AI key to be set.`); continue; }
      try {
        const pdfBase64 = fs.readFileSync(path.join(DOC_DIR, doc.stored_name)).toString("base64");
        listings = await aiCatalogue({ pdfBase64, categories: cats });
        source = aiProvider() ?? "ai";
      } catch (error) {
        notice = describeAIError(error);
        console.error("[ai] catalogue failed:", error);
        notes.push(`${doc.original_name}: could not be read. ${notice}`);
        continue;
      }
    } else {
      const rows = await readTable(doc);
      if (rows.length < 2) { notes.push(`${doc.original_name}: no product rows found.`); continue; }
      const dataRows = rows.length - 1;
      const limited = rows.slice(0, MAX_CATALOGUE_ROWS + 1);
      if (dataRows > MAX_CATALOGUE_ROWS) notes.push(`${doc.original_name}: read the first ${MAX_CATALOGUE_ROWS} of ${dataRows} rows. Upload the rest as a separate file.`);
      if (aiEnabled()) {
        try {
          listings = await aiCatalogue({ tableText: limited.map((r) => r.join(" | ")).join("\n"), categories: cats });
          source = aiProvider() ?? "ai";
        } catch (error) {
          notice = describeAIError(error);
          console.error("[ai] catalogue failed:", error);
        }
      }
      if (!listings.length) listings = ruleCatalogue(limited);
    }
    for (const listing of listings) {
      const id = await saveListing(user.id, null, listing, source);
      created.push(await productCard(id));
    }
  }

  const complete = created.filter((p) => missingFields(p).length === 0).length;
  const body = created.length
    ? `Created ${created.length} draft listing${created.length > 1 ? "s" : ""}. ${complete} ${complete === 1 ? "is" : "are"} ready to submit.${complete < created.length ? " The rest need details such as price, stock or MOQ." : ""} ${notes.join(" ")}`
    : `I could not create listings from that file. ${notes.join(" ")}`;
  return { body: body.trim(), payload: { type: "catalogue", products: created.slice(0, 30), total: created.length, complete, ai: source, notice } };
}

const GREETING = /^\s*(hi|hello|hey|namaste|good (morning|afternoon|evening)|thanks|thank you|help)\b[\s!.?]*$/i;
const BUYER_HELP = 'Tell me what you need, for example "I need 10,000 M10 SS304 bolts, 50 mm length", or attach a photo of the part. You can also browse by category.';

async function buyerChat(_user: User, conv: any, text: string, atts: any[]): Promise<Reply> {
  const previous: Requirement | null = conv.context?.requirement ?? null;
  const images = toImageParts(atts);
  let req: Requirement | null = null;
  let lead = "";
  let source = "rules";
  let notice: string | undefined;

  if (aiEnabled() && !GREETING.test(text)) {
    try {
      const turn = await aiBuyerTurn({ previous: previous as any, text, images, categories: await categories() });
      source = aiProvider() ?? "ai";
      if (turn.intent === "other") return { body: turn.reply || BUYER_HELP, payload: { ai: aiProvider() ?? "ai" } };
      req = { productType: turn.product_type, categorySlug: turn.category_slug, specs: turn.specs, quantity: turn.quantity, unit: turn.unit, terms: turn.search_terms || text };
      lead = turn.reply;
    } catch (error) {
      notice = describeAIError(error);
      console.error("[ai] buyer turn failed:", error);
    }
  }

  if (!req) {
    if (images.length && !text.trim()) {
      return { body: "Reading photos needs AI, which is not available right now. Please type the product name and any size or material you know.", payload: { ai: "rules", notice } };
    }
    if (GREETING.test(text)) return { body: BUYER_HELP };
    const parsed = parseText(text);
    const refines = previous && !parsed.productType;
    const specs = refines ? { ...previous!.specs, ...parsed.specs } : parsed.specs;
    req = {
      productType: refines ? previous!.productType : parsed.productType,
      categorySlug: refines ? previous!.categorySlug : parsed.categorySlug,
      specs,
      quantity: parsed.quantity ?? (refines ? previous!.quantity : null),
      unit: parsed.unit ?? (refines ? previous!.unit : null),
      terms: refines ? `${previous!.terms} ${text}` : text,
    };
  }

  await q("UPDATE conversations SET context = context || $1::jsonb WHERE id=$2", [JSON.stringify({ requirement: req }), conv.id]);
  const results = await searchProducts(req);
  const questions = criticalMissing(req.productType, req.specs).slice(0, 2).map((m) => m.question);
  const vendorCount = new Set(results.exact.map((p: any) => p.vendor_id)).size;

  let summary: string;
  const fromVendors = `from ${vendorCount} vendor${vendorCount > 1 ? "s" : ""}`;
  if (results.exact.length && Object.keys(req.specs).length === 0) summary = `Found ${results.exact.length} product${results.exact.length > 1 ? "s" : ""} ${fromVendors}.`;
  else if (results.exact.length) summary = `Found ${results.exact.length} exact match${results.exact.length > 1 ? "es" : ""} ${fromVendors}.`;
  else if (results.near.length) summary = `No exact match yet, but here ${results.near.length > 1 ? "are" : "is"} ${results.near.length} close option${results.near.length > 1 ? "s" : ""}. Differences are marked on each card.`;
  else summary = "No published product matches this yet. Try a different size or browse the categories.";

  const hasResults = results.exact.length + results.near.length > 0;
  const narrow = questions.length && hasResults ? ` To narrow this down: ${questions.join(" ")}` : "";
  return {
    body: `${lead ? lead + " " : ""}${summary}${narrow}`,
    payload: { type: "results", requirement: req, exact: results.exact, near: results.near, questions, ai: source, notice },
  };
}

export async function handleChat(user: User, input: ChatInput) {
  let conv: any = null;
  if (input.conversationId) {
    conv = await one("SELECT * FROM conversations WHERE id=$1 AND user_id=$2", [input.conversationId, user.id]);
    if (!conv) throw Object.assign(new Error("Conversation not found"), { status: 404 });
  } else {
    const fallback = input.attachmentIds.length ? (user.role === "vendor" ? "New product" : "Photo search") : "New chat";
    const title = (input.text.trim() || fallback).slice(0, 60);
    conv = await one("INSERT INTO conversations (user_id, title) VALUES ($1,$2) RETURNING *", [user.id, title]);
  }

  const atts = await loadAttachments(user.id, input.attachmentIds);
  const attachmentView = atts.map((a) => ({ id: a.id, kind: a.kind, name: a.original_name, url: a.kind === "image" ? `/media/${a.stored_name}` : null }));
  const actionLabel = input.action?.type === "submit" ? "Approve and submit" : input.action?.type === "discard" ? "Discard draft" : "";
  await q("INSERT INTO messages (conversation_id, role, body, attachments) VALUES ($1,'user',$2,$3::jsonb)", [conv.id, input.text || actionLabel, JSON.stringify(attachmentView)]);

  let reply: Reply;
  if (input.action && user.role === "vendor") {
    reply = input.action.type === "submit" ? await submitDraft(user, conv, input.action.productId) : await discardDraft(user, conv, input.action.productId);
  } else if (user.role === "vendor") reply = await vendorChat(user, conv, input.text, atts);
  else if (user.role === "buyer") reply = await buyerChat(user, conv, input.text, atts);
  else reply = { body: "Admins manage the marketplace from the dashboard." };

  const message = await one(
    "INSERT INTO messages (conversation_id, role, body, payload) VALUES ($1,'assistant',$2,$3::jsonb) RETURNING *",
    [conv.id, reply.body, reply.payload ? JSON.stringify(reply.payload) : null],
  );
  await q("UPDATE conversations SET updated_at=now() WHERE id=$1", [conv.id]);
  return { conversationId: conv.id, title: conv.title, message };
}
