// Search accuracy test. Stop the app first, because the embedded database allows one process.
// Each case states what a correct exact match must satisfy.
import { migrate } from "./db";
import { seed } from "./seed";
import { parseText } from "./specs";
import { searchProducts } from "./search";

interface Case { query: string; must: Record<string, string>; type: string; minExact: number; minVendors?: number }

const CASES: Case[] = [
  { query: "I need 10,000 M10 SS304 bolts, 50 mm length", type: "bolt", must: { thread_size: "M10", material: "SS304", length_mm: "50" }, minExact: 4, minVendors: 3 },
  { query: "ss 304 hex bolt m10x50", type: "bolt", must: { thread_size: "M10", material: "SS304", length_mm: "50" }, minExact: 4, minVendors: 3 },
  { query: "M10 x 50 SS316 hex bolts", type: "bolt", must: { thread_size: "M10", material: "SS316", length_mm: "50" }, minExact: 1 },
  { query: "M12 SS304 bolt 50mm long", type: "bolt", must: { thread_size: "M12", material: "SS304", length_mm: "50" }, minExact: 1 },
  { query: "mild steel hex bolt M10 50 mm grade 8.8", type: "bolt", must: { thread_size: "M10", material: "Mild Steel", length_mm: "50", grade: "8.8" }, minExact: 2, minVendors: 2 },
  { query: "M10 SS304 nuts 5000 pcs", type: "nut", must: { thread_size: "M10", material: "SS304" }, minExact: 2, minVendors: 2 },
  { query: "SS316 hex nut M10", type: "nut", must: { thread_size: "M10", material: "SS316" }, minExact: 1 },
  { query: "6205 ZZ bearing", type: "bearing", must: { bearing_number: "6205ZZ" }, minExact: 2, minVendors: 2 },
  { query: "4 core 2.5 sq mm armoured cable", type: "cable", must: { cores: "4", size_sqmm: "2.5" }, minExact: 1 },
  { query: "1 inch brass ball valve", type: "ball valve", must: { size_inch: "1", material: "Brass" }, minExact: 1 },
  { query: "digital vernier caliper 0-150 mm", type: "vernier caliper", must: { range_mm: "0-150" }, minExact: 1 },
  { query: "angle grinder 125 mm", type: "angle grinder", must: { disc_mm: "125" }, minExact: 1 },
  { query: "safety helmet", type: "safety helmet", must: {}, minExact: 1 },
  { query: "nitrile gloves", type: "safety gloves", must: { material: "Nitrile" }, minExact: 1 },
];

await migrate();
await seed();

let passed = 0;
for (const c of CASES) {
  const parsed = parseText(c.query);
  const results = await searchProducts({ ...parsed, terms: c.query });
  const failures: string[] = [];
  if (parsed.productType !== c.type && !parsed.productType?.includes(c.type)) failures.push(`parsed type "${parsed.productType}"`);
  for (const [k, v] of Object.entries(c.must)) if (parsed.specs[k] !== v) failures.push(`parsed ${k}="${parsed.specs[k]}"`);
  if (results.exact.length < c.minExact) failures.push(`${results.exact.length} exact, wanted ${c.minExact}`);
  for (const p of results.exact) {
    for (const [k, v] of Object.entries(c.must)) if (p.specs[k] !== v) failures.push(`WRONG exact match: ${p.name}`);
  }
  const vendors = new Set(results.exact.map((p: any) => p.vendor_id)).size;
  if (c.minVendors && vendors < c.minVendors) failures.push(`${vendors} vendors, wanted ${c.minVendors}`);
  if (failures.length === 0) passed++;
  console.log(`${failures.length ? "FAIL" : "PASS"}  ${c.query}  ->  ${results.exact.length} exact, ${results.near.length} near${failures.length ? `  [${failures.join("; ")}]` : ""}`);
}
console.log(`\n${passed}/${CASES.length} passed`);
process.exit(passed === CASES.length ? 0 : 1);
