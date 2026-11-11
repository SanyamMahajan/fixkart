import { randomUUID } from "node:crypto";
import { one, q } from "./db";
import { hashPassword } from "./security";
import { buildDescription, buildName, parseText } from "./specs";

export const CATEGORIES: [string, string][] = [
  ["fasteners", "Nuts, Bolts, Screws, Washers and Fasteners"],
  ["tools", "Power Tools and Hand Tools"],
  ["adhesives", "Adhesives, Chemicals and Lubricants"],
  ["metals", "Steel and Aluminium Products"],
  ["electrical", "Electrical Products and Cables"],
  ["safety", "Industrial Safety Equipment"],
  ["measuring", "Measuring Instruments"],
  ["bearings-pipes", "Bearings, Pipes, Valves and Fittings"],
  ["machinery", "Industrial Machinery and Spare Parts"],
  ["consumables", "General Factory and Industrial Consumables"],
];

// Fictional sample vendors and illustrative prices, for demonstration only.
const VENDORS = [
  { key: "apex", email: "vendor@demo.test", name: "Ravi Menon", company: "Apex Fasteners Pvt Ltd", city: "Ludhiana", state: "Punjab", status: "approved" },
  { key: "deccan", email: "deccan@demo.test", name: "Sana Qureshi", company: "Deccan Industrial Supply", city: "Pune", state: "Maharashtra", status: "approved" },
  { key: "bharat", email: "bharat@demo.test", name: "Arjun Nair", company: "Bharat Hardware Traders", city: "Rajkot", state: "Gujarat", status: "approved" },
  { key: "unity", email: "unity@demo.test", name: "Meera Iyer", company: "Unity Engineering Stores", city: "Chennai", state: "Tamil Nadu", status: "approved" },
  { key: "nova", email: "nova@demo.test", name: "Karan Bedi", company: "Nova Tools and Safety", city: "Faridabad", state: "Haryana", status: "pending" },
];

type Row = [vendor: string, text: string, price: number, stock: number, moq: number, unit?: string];

const ROWS: Row[] = [
  ["apex", "SS304 Hex Bolt M10 x 50 mm full thread DIN 933", 18.5, 42000, 1000],
  ["deccan", "SS304 Hex Bolt M10 x 50 mm full thread DIN 933", 17.9, 15000, 500],
  ["bharat", "SS304 Hex Bolt M10 x 50 mm partial thread DIN 931", 19.25, 60000, 2000],
  ["unity", "SS304 Hex Bolt M10 x 50 mm full thread", 20, 9000, 100],
  ["apex", "SS316 Hex Bolt M10 x 50 mm full thread DIN 933", 31, 12000, 500],
  ["bharat", "SS304 Hex Bolt M10 x 60 mm full thread", 21.5, 25000, 1000],
  ["deccan", "SS304 Hex Bolt M12 x 50 mm full thread", 27.4, 18000, 500],
  ["apex", "Mild Steel Hex Bolt M10 x 50 mm grade 8.8 zinc plated", 7.2, 150000, 5000],
  ["unity", "Mild Steel Hex Bolt M10 x 50 mm grade 8.8 zinc plated", 7.6, 40000, 1000],
  ["apex", "SS304 Hex Bolt M8 x 30 mm full thread", 9.8, 80000, 1000],
  ["bharat", "SS304 Hex Bolt M8 x 40 mm full thread", 11.1, 35000, 1000],
  ["deccan", "SS316 Hex Bolt M12 x 75 mm partial thread", 58, 6000, 200],
  ["apex", "SS304 Socket Head Bolt M6 x 25 mm DIN 912", 8.4, 30000, 500],
  ["unity", "Mild Steel Socket Head Bolt M8 x 40 mm grade 12.9 black oxide", 12.5, 22000, 500],
  ["bharat", "SS304 Hex Nut M10 DIN 934", 5.6, 120000, 2000],
  ["apex", "SS304 Hex Nut M10 DIN 934", 5.9, 90000, 1000],
  ["deccan", "SS316 Hex Nut M10 DIN 934", 10.4, 30000, 500],
  ["unity", "Mild Steel Lock Nut M12 zinc plated", 6.3, 40000, 1000],
  ["apex", "SS304 Flat Washer M10 DIN 125", 1.9, 200000, 5000],
  ["bharat", "SS304 Spring Washer M10 DIN 127", 2.4, 150000, 5000],
  ["deccan", "Mild Steel Flat Washer M12 zinc plated", 1.4, 300000, 10000],
  ["unity", "SS304 Self Tapping Screw M4 x 25 mm", 2.1, 100000, 2000],
  ["bharat", "Brass Machine Screw M5 x 20 mm", 4.8, 20000, 1000],
  ["apex", "Stainless Steel Anchor Bolt M12 x 100 mm", 46, 8000, 200],

  ["deccan", "Angle Grinder 100 mm 850 W 230 V", 2650, 140, 2],
  ["unity", "Angle Grinder 125 mm 1200 W 230 V", 3890, 75, 1],
  ["deccan", "Impact Drill Machine 13 mm 650 W", 3150, 90, 1],
  ["unity", "Torque Wrench 40-200 Nm 1/2 inch drive", 4200, 40, 1],
  ["bharat", "Combination Spanner Set 8-24 mm chrome vanadium", 1450, 200, 5],
  ["bharat", "Insulated Screwdriver Set 6 piece", 620, 350, 10],

  ["unity", "Threadlocker medium strength 50 ml", 410, 800, 10],
  ["deccan", "Epoxy Adhesive two part 200 gm", 365, 600, 12],
  ["bharat", "Lithium Grease NLGI 2 5 kg", 1180, 240, 4],
  ["unity", "Cutting Oil soluble 20 L", 3600, 60, 1],

  ["deccan", "Mild Steel Sheet 2 mm thick 1250 x 2500", 5400, 300, 5],
  ["unity", "Aluminium Sheet 3 mm thick 1220 x 2440 grade 6061", 9200, 120, 2],
  ["bharat", "Mild Steel Angle 50 x 50 x 6 mm", 62, 12000, 100, "kg"],
  ["deccan", "SS304 Round Bar 25 mm bright", 298, 3500, 50, "kg"],

  ["unity", "Copper Power Cable 4 core 2.5 sq mm armoured", 148, 8000, 100, "metre"],
  ["deccan", "Copper Power Cable 3 core 1.5 sq mm flexible", 76, 12000, 100, "metre"],
  ["bharat", "Copper House Wire 2.5 sq mm FR", 31, 20000, 90, "metre"],
  ["unity", "MCB 32 A double pole 415 V C curve", 540, 900, 10],
  ["deccan", "LED Flood Light 100 W 230 V", 2180, 260, 2],

  ["unity", "Safety Helmet HDPE ratchet type white", 245, 2200, 20],
  ["deccan", "Nitrile Gloves heavy duty size 9", 92, 9000, 50, "pair"],
  ["bharat", "Leather Gloves welding size 10", 148, 3000, 25, "pair"],
  ["unity", "Safety Goggles anti fog clear", 118, 4000, 25],
  ["deccan", "Safety Shoes steel toe size 8", 1190, 400, 6, "pair"],

  ["unity", "Digital Vernier Caliper 0-150 mm", 1850, 180, 1],
  ["bharat", "Digital Vernier Caliper 0-300 mm", 4600, 60, 1],
  ["deccan", "Outside Micrometer 0-25 mm", 2750, 75, 1],
  ["unity", "Digital Multimeter true RMS 600 V", 2350, 110, 1],
  ["bharat", "Pressure Gauge 2.5 inch 0-10 bar", 480, 500, 5],

  ["apex", "Deep Groove Ball Bearing 6205 ZZ", 118, 5000, 20],
  ["deccan", "Deep Groove Ball Bearing 6205 ZZ", 124, 2600, 10],
  ["unity", "Deep Groove Ball Bearing 6206 2RS", 162, 1800, 10],
  ["bharat", "Brass Ball Valve 1 inch", 540, 900, 10],
  ["deccan", "SS304 Ball Valve 1 inch", 1320, 450, 5],
  ["unity", "Cast Iron Gate Valve DN50", 3450, 80, 2],
  ["bharat", "GI Pipe Elbow 1 inch", 64, 6000, 50],
  ["deccan", "SS304 Pipe 1 inch schedule 40", 780, 1500, 18, "metre"],

  ["unity", "Electric Motor 2 HP 1440 RPM 415 V", 11800, 35, 1],
  ["deccan", "Centrifugal Pump 1 HP 230 V", 6400, 50, 1],
  ["bharat", "V-Belt B-45 classical", 310, 700, 10],
  ["unity", "Worm Gearbox ratio 30:1", 14500, 20, 1],

  ["deccan", "Cutting Disc 100 mm for steel", 28, 40000, 100],
  ["bharat", "Grinding Wheel 125 mm", 72, 12000, 50],
  ["unity", "Welding Electrode E6013 3.15 mm", 340, 900, 10, "kg"],
  ["bharat", "HSS Drill Bit 10 mm", 96, 4000, 10],
  ["deccan", "Cotton Waste white", 88, 2500, 25, "kg"],
  ["unity", "PTFE Tape 12 mm x 10 m", 14, 30000, 100],
];

export async function seed() {
  for (let i = 0; i < CATEGORIES.length; i++) {
    await q("INSERT INTO categories (slug, name, sort_order) VALUES ($1,$2,$3) ON CONFLICT (slug) DO NOTHING", [CATEGORIES[i][0], CATEGORIES[i][1], (i + 1) * 10]);
  }
  const existing = await one<{ n: string }>("SELECT count(*) AS n FROM users");
  if (Number(existing?.n) > 0) return;

  const password = hashPassword("demo1234");
  await q("INSERT INTO users (email, password_hash, name, role) VALUES ('admin@demo.test',$1,'FixKart Admin','admin')", [password]);
  await q("INSERT INTO users (email, password_hash, name, role) VALUES ('buyer@demo.test',$1,'Priya Sharma','buyer')", [password]);

  const vendorIds: Record<string, string> = {};
  for (const v of VENDORS) {
    const user = await one<{ id: string }>("INSERT INTO users (email, password_hash, name, role) VALUES ($1,$2,$3,'vendor') RETURNING id", [v.email, password, v.name]);
    vendorIds[v.key] = user!.id;
    await q("INSERT INTO vendor_profiles (user_id, company_name, city, state, status) VALUES ($1,$2,$3,$4,$5)", [user!.id, v.company, v.city, v.state, v.status]);
  }

  const cats = await q<{ id: string; slug: string }>("SELECT id, slug FROM categories");
  for (const [vendor, text, price, stock, moq, unit] of ROWS) {
    const parsed = parseText(text);
    const name = parsed.productType ? buildName(parsed.productType, parsed.specs) : text;
    const specText = Object.values(parsed.specs).join(" ") + (parsed.specs.thread_size && parsed.specs.length_mm ? ` ${parsed.specs.thread_size}x${parsed.specs.length_mm}` : "");
    await q(
      `INSERT INTO products (vendor_id, category_id, name, product_type, description, specs, spec_text, price, price_unit, stock, moq, status, ai_source)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,'published','seed')`,
      [vendorIds[vendor], cats.find((c) => c.slug === parsed.categorySlug)?.id ?? null, name, parsed.productType,
       buildDescription(name, parsed.productType, parsed.specs), JSON.stringify(parsed.specs), specText, price, unit ?? "piece", stock, moq],
    );
  }
  await seedEnquiries(vendorIds);
  console.log(`Seeded ${ROWS.length} sample products from ${VENDORS.length} sample vendors.`);
}

// Fictional enquiries and quotations, so dashboards and the quote comparison have data to show.
async function seedEnquiries(vendorIds: Record<string, string>) {
  const buyer = await one<{ id: string }>("SELECT id FROM users WHERE email='buyer@demo.test'");
  if (!buyer) return;
  const product = (vendor: string, pattern: string) =>
    one<{ id: string; name: string; price_unit: string }>("SELECT id, name, price_unit FROM products WHERE vendor_id=$1 AND name ILIKE $2 ORDER BY name LIMIT 1", [vendorIds[vendor], pattern]);

  type Quote = { price: number; lead: number; terms?: string };
  const batches: { daysAgo: number; pattern: string; qty: number; requirements: string; deliver: string; offers: [string, Quote | null][]; accept?: string }[] = [
    { daysAgo: 2, pattern: "SS304 Hex Bolt, M10 x 50 mm%", qty: 10000, requirements: "Mill test certificate required. Packed in boxes of 500.", deliver: "Pune 411019",
      offers: [["deccan", { price: 17.1, lead: 7, terms: "100% against delivery. GST extra." }], ["apex", { price: 17.25, lead: 5, terms: "50% advance, balance before dispatch. Freight to Pune included." }], ["bharat", { price: 18.4, lead: 10 }], ["unity", null]] },
    { daysAgo: 6, pattern: "%6205%", qty: 200, requirements: "ZZ shielded, branded only.", deliver: "Chakan, Pune",
      offers: [["apex", { price: 112, lead: 3, terms: "Ex-stock. GST extra." }], ["deccan", { price: 120, lead: 4 }]], accept: "apex" },
    { daysAgo: 1, pattern: "%Ball Valve%", qty: 50, requirements: "Full bore, screwed ends.", deliver: "Pune 411019", offers: [["deccan", null], ["bharat", null]] },
  ];

  for (const b of batches) {
    const batchId = randomUUID();
    for (const [vendor, quote] of b.offers) {
      const p = await product(vendor, b.pattern);
      if (!p) continue;
      const status = quote ? (b.accept === vendor ? "accepted" : "quoted") : "open";
      const rfq = await one<{ id: string }>(
        `INSERT INTO rfqs (buyer_id, vendor_id, product_id, product_name, quantity, unit, requirements, delivery_location, status, batch_id, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now() - make_interval(days => $11)) RETURNING id`,
        [buyer.id, vendorIds[vendor], p.id, p.name, b.qty, p.price_unit, b.requirements, b.deliver, status, batchId, b.daysAgo],
      );
      if (quote) {
        await q(`INSERT INTO quotations (rfq_id, vendor_id, unit_price, lead_time_days, valid_until, terms, created_at)
                 VALUES ($1,$2,$3,$4, (now() + interval '14 days')::date, $5, now() - make_interval(days => $6) + interval '5 hours')`,
          [rfq!.id, vendorIds[vendor], quote.price, quote.lead, quote.terms ?? null, b.daysAgo]);
      }
    }
  }
  const first = await one<{ id: string }>("SELECT r.id FROM rfqs r WHERE r.vendor_id=$1 AND r.status='quoted' ORDER BY r.created_at DESC LIMIT 1", [vendorIds.apex]);
  if (first) await q("INSERT INTO rfq_messages (rfq_id, sender_id, body) VALUES ($1,$2,'We can also supply A4 grade if needed. Certificates ship with the goods.')", [first.id, vendorIds.apex]);
  await q("INSERT INTO audit_events (actor_id, action, detail) VALUES ($1,'rfq.created','Sample enquiries for bolts, bearings and valves')", [buyer.id]);
}
