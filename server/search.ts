import { q, one } from "./db";
import { Specs, specLabel, typesCompatible } from "./specs";

export interface Requirement {
  productType: string | null;
  categorySlug: string | null;
  specs: Specs;
  quantity: number | null;
  unit: string | null;
  terms: string;
}

export const CARD_SQL = `
  SELECT p.id, p.name, p.product_type, p.brand, p.description, p.specs, p.price, p.price_unit, p.stock, p.moq,
         p.status, p.review_note, p.ai_source, p.created_at, p.vendor_id,
         v.company_name AS vendor_name, v.city AS vendor_city, v.status AS vendor_status,
         c.name AS category_name, c.slug AS category_slug,
         (SELECT a.stored_name FROM product_images pi JOIN attachments a ON a.id = pi.attachment_id
           WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1) AS image
  FROM products p
  JOIN vendor_profiles v ON v.user_id = p.vendor_id
  LEFT JOIN categories c ON c.id = p.category_id
`;

export const toCard = (r: any) => ({
  ...r,
  price: r.price == null ? null : Number(r.price),
  stock: r.stock == null ? null : Number(r.stock),
  moq: r.moq == null ? null : Number(r.moq),
  image: r.image ? `/media/${r.image}` : null,
});

const PUBLIC_WHERE = "p.status = 'published' AND v.status = 'approved'";

function sameValue(key: string, wanted: string, actual: string): boolean {
  if (wanted.toLowerCase() === actual.toLowerCase()) return true;
  // A generic "Stainless Steel" request is satisfied by any stainless grade.
  if (key === "material" && wanted === "Stainless Steel" && /^SS/.test(actual)) return true;
  return false;
}

function describeDifference(key: string, wanted: string, actual: string) {
  const unit = key.endsWith("_mm") ? " mm" : "";
  return `${specLabel(key).replace(" (mm)", "")} is ${actual}${unit}, you asked for ${wanted}${unit}`;
}

export function classify(req: Requirement, card: any) {
  const wanted = Object.entries(req.specs);
  const matched: string[] = [];
  const differences: string[] = [];
  const unknown: string[] = [];
  for (const [key, value] of wanted) {
    const actual = card.specs?.[key];
    if (actual == null) unknown.push(specLabel(key).replace(" (mm)", ""));
    else if (sameValue(key, value, String(actual))) matched.push(`${specLabel(key).replace(" (mm)", "")} ${value}`);
    else differences.push(describeDifference(key, value, String(actual)));
  }
  const notes: string[] = [];
  if (req.quantity != null) {
    if (card.moq != null && req.quantity < card.moq) notes.push(`Minimum order is ${card.moq.toLocaleString("en-IN")}`);
    if (card.stock != null && req.quantity > card.stock) notes.push(`Only ${card.stock.toLocaleString("en-IN")} in stock`);
  }
  return { matched, differences, unknown, notes };
}

export async function searchProducts(req: Requirement, limit = 12) {
  const params: any[] = [];
  const add = (v: any) => {
    params.push(v);
    return `$${params.length}`;
  };

  const terms = req.terms.toLowerCase().replace(/[^a-z0-9.\s-]/g, " ").split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t) && !/^\d+$/.test(t)).slice(0, 10);
  const conds: string[] = [];

  if (req.productType) {
    const tail = req.productType.toLowerCase().split(" ").pop()!;
    conds.push(`p.product_type ILIKE ${add(`%${tail}%`)}`);
  } else {
    if (terms.length) {
      conds.push(`p.search_tsv @@ to_tsquery('simple', ${add(terms.map((t) => t.replace(/[^a-z0-9]/g, "")).filter(Boolean).join(" | "))})`);
      conds.push(`similarity(p.name, ${add(terms.join(" "))}) > 0.2`);
    }
    if (req.specs.thread_size) conds.push(`p.specs->>'thread_size' = ${add(req.specs.thread_size)}`);
    if (req.specs.bearing_number) conds.push(`p.specs->>'bearing_number' = ${add(req.specs.bearing_number)}`);
  }
  if (!conds.length) return { exact: [], near: [], total: 0 };

  const rankText = add(terms.join(" ") || req.productType || "");
  const rows = await q(
    `${CARD_SQL} WHERE ${PUBLIC_WHERE} AND (${conds.join(" OR ")})
     ORDER BY similarity(p.name, ${rankText}) DESC, p.created_at DESC LIMIT 300`,
    params,
  );

  const requested = Object.keys(req.specs).length;
  const allowedDifferences = Math.max(1, Math.floor(requested / 2));
  const exact: any[] = [];
  const near: any[] = [];

  for (const row of rows) {
    const card = toCard(row);
    if (req.productType && !typesCompatible(req.productType, card.product_type)) continue;
    const match = classify(req, card);
    const item = { ...card, match };
    if (requested === 0) {
      if (req.productType) exact.push(item);
      else near.push({ ...item, match: { ...match, notes: ["Related by keywords", ...match.notes] } });
    } else if (match.differences.length === 0 && match.unknown.length === 0) exact.push(item);
    else if (match.differences.length <= allowedDifferences && match.matched.length > 0) near.push(item);
  }

  // Vendors who can actually fulfil the quantity come first, then the lowest price.
  const fulfilScore = (x: any) => x.match.notes.length;
  const price = (x: any) => x.price ?? Number.MAX_SAFE_INTEGER;
  exact.sort((a, b) => fulfilScore(a) - fulfilScore(b) || price(a) - price(b));
  near.sort(
    (a, b) =>
      a.match.differences.length - b.match.differences.length ||
      a.match.unknown.length - b.match.unknown.length ||
      price(a) - price(b),
  );

  return { exact: exact.slice(0, limit), near: near.slice(0, limit), total: exact.length + near.length };
}

// Equivalent or closest products sold by other vendors.
export async function similarProducts(productId: string, limit = 8) {
  const base = await one(`${CARD_SQL} WHERE p.id = $1`, [productId]);
  if (!base) return [];
  const rows = await q(
    `${CARD_SQL} WHERE ${PUBLIC_WHERE} AND p.id <> $1 AND p.vendor_id <> $2
       AND (p.product_type = $3 OR p.category_id = (SELECT category_id FROM products WHERE id = $1))
     LIMIT 300`,
    [productId, base.vendor_id, base.product_type],
  );
  const baseSpecs = Object.entries<string>(base.specs ?? {});
  return rows
    .map(toCard)
    .map((c: any) => {
      const shared = baseSpecs.filter(([k, v]) => c.specs?.[k] === v).length;
      const different = baseSpecs.filter(([k, v]) => c.specs?.[k] != null && c.specs[k] !== v).length;
      const sameType = c.product_type === base.product_type ? 100 : 0;
      return { ...c, score: sameType + shared * 10 - different * 5, identical: sameType > 0 && different === 0 && shared === baseSpecs.length };
    })
    .sort((a: any, b: any) => b.score - a.score)
    .slice(0, limit);
}

const STOP = new Set(
  "i we need want require looking for the a an of to in with and or please some any buy get me my is are at per from have can you show find mm pieces pcs nos units piece quantity qty length long".split(" "),
);
