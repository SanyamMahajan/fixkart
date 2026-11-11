// Deterministic specification handling. Every value, whether it came from Claude or
// from these rules, passes through normalizeSpecs so that "SS 304", "ss-304" and
// "SS304" compare as equal in search.

export type Specs = Record<string, string>;

export interface Parsed {
  productType: string | null;
  categorySlug: string | null;
  specs: Specs;
  quantity: number | null;
  unit: string | null;
  price: number | null;
  stock: number | null;
  moq: number | null;
}

export const SPEC_LABELS: Record<string, string> = {
  thread_size: "Thread size",
  thread_pitch: "Thread pitch",
  length_mm: "Length (mm)",
  material: "Material",
  grade: "Grade",
  thread_type: "Thread type",
  finish: "Finish",
  standard: "Standard",
  bearing_number: "Bearing number",
  size_sqmm: "Conductor size (sq mm)",
  cores: "Cores",
  voltage: "Voltage",
  wattage: "Power (W)",
  size_inch: "Size (inch)",
  size_dn: "Size (DN)",
  disc_mm: "Disc diameter (mm)",
  range_mm: "Range (mm)",
  thickness_mm: "Thickness (mm)",
  capacity: "Capacity",
  size: "Size",
};

export const specLabel = (key: string) =>
  SPEC_LABELS[key] ?? key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

// Most specific patterns come first, because the first match wins.
const TYPES: [RegExp, string, string][] = [
  [/\b(socket head cap screw|allen (?:bolt|screw)|socket (?:head )?(?:bolt|screw)|shcs)\b/, "socket head bolt", "fasteners"],
  [/\b(hex(?:agon(?:al)?)?(?:\s+head)?\s+bolts?)\b/, "hex bolt", "fasteners"],
  [/\bcarriage bolts?\b/, "carriage bolt", "fasteners"],
  [/\banchor (?:bolt|fastener)s?\b/, "anchor bolt", "fasteners"],
  [/\bstuds?\b/, "stud", "fasteners"],
  [/\bbolts?\b/, "bolt", "fasteners"],
  [/\b(?:nylock?|nyloc|lock) nuts?\b/, "lock nut", "fasteners"],
  [/\bhex(?:agon(?:al)?)? nuts?\b/, "hex nut", "fasteners"],
  [/\bnuts?\b/, "nut", "fasteners"],
  [/\bspring washers?\b/, "spring washer", "fasteners"],
  [/\bflat washers?\b/, "flat washer", "fasteners"],
  [/\bwashers?\b/, "washer", "fasteners"],
  [/\bself[- ]tapping screws?\b/, "self tapping screw", "fasteners"],
  [/\bmachine screws?\b/, "machine screw", "fasteners"],
  [/\bscrews?\b(?!\s*driver)/, "screw", "fasteners"],
  [/\brivets?\b/, "rivet", "fasteners"],

  [/\bangle grinders?\b/, "angle grinder", "tools"],
  [/\b(?:impact |hammer |rotary )?drill machines?\b|\bimpact drills?\b/, "drill machine", "tools"],
  [/\bcircular saws?\b/, "circular saw", "tools"],
  [/\b(?:torque wrench(?:es)?)\b/, "torque wrench", "tools"],
  [/\bspanners?\b/, "spanner", "tools"],
  [/\bwrench(?:es)?\b/, "wrench", "tools"],
  [/\bscrew\s?drivers?\b/, "screwdriver", "tools"],
  [/\bpliers\b/, "pliers", "tools"],
  [/\bhammers?\b/, "hammer", "tools"],

  [/\bthread\s?lock(?:er|ing)?\b/, "threadlocker", "adhesives"],
  [/\bepoxy\b/, "epoxy adhesive", "adhesives"],
  [/\bsealants?\b/, "sealant", "adhesives"],
  [/\badhesives?\b/, "adhesive", "adhesives"],
  [/\bgrease\b/, "grease", "adhesives"],
  [/\bcutting oils?\b/, "cutting oil", "adhesives"],
  [/\blubricants?\b/, "lubricant", "adhesives"],

  [/\b(?:ms |steel |aluminium |aluminum )?angles?\b(?! grinder)/, "angle section", "metals"],
  [/\b(?:ms |steel )?channels?\b/, "channel section", "metals"],
  [/\b(?:ms |steel |aluminium |aluminum |ss )?sheets?\b/, "sheet", "metals"],
  [/\b(?:round |bright )?bars?\b/, "round bar", "metals"],

  [/\bmcbs?\b|\bminiature circuit breakers?\b/, "mcb", "electrical"],
  [/\bcontactors?\b/, "contactor", "electrical"],
  [/\b(?:power |control |armou?red |flexible )?cables?\b/, "cable", "electrical"],
  [/\b(?:house|copper|building)? ?wires?\b/, "wire", "electrical"],
  [/\bled (?:flood ?)?lights?\b/, "led light", "electrical"],

  [/\bsafety (?:helmets?|hard ?hats?)\b|\bhard ?hats?\b|\bhelmets?\b/, "safety helmet", "safety"],
  [/\bgloves?\b/, "safety gloves", "safety"],
  [/\bgoggles?\b|\bsafety glasses\b/, "safety goggles", "safety"],
  [/\bsafety shoes?\b|\bsafety boots?\b/, "safety shoes", "safety"],
  [/\bharness(?:es)?\b/, "safety harness", "safety"],
  [/\b(?:dust |respirator )?masks?\b/, "dust mask", "safety"],

  [/\bvernier(?: calipers?)?\b|\bcalipers?\b/, "vernier caliper", "measuring"],
  [/\bmicrometers?\b/, "micrometer", "measuring"],
  [/\bmultimeters?\b/, "multimeter", "measuring"],
  [/\bpressure gauges?\b/, "pressure gauge", "measuring"],
  [/\bdial gauges?\b/, "dial gauge", "measuring"],
  [/\b(?:measuring )?tapes? measure\b|\bmeasuring tapes?\b/, "measuring tape", "measuring"],

  [/\b(?:ball|roller|taper|deep groove)?\s?bearings?\b/, "bearing", "bearings-pipes"],
  [/\bball valves?\b/, "ball valve", "bearings-pipes"],
  [/\bgate valves?\b/, "gate valve", "bearings-pipes"],
  [/\bcheck valves?\b/, "check valve", "bearings-pipes"],
  [/\bvalves?\b/, "valve", "bearings-pipes"],
  [/\belbows?\b/, "pipe elbow", "bearings-pipes"],
  [/\bflanges?\b/, "flange", "bearings-pipes"],
  [/\bcouplings?\b/, "pipe coupling", "bearings-pipes"],
  [/\bpipes?\b|\btubes?\b/, "pipe", "bearings-pipes"],

  [/\bgear ?box(?:es)?\b/, "gearbox", "machinery"],
  [/\b(?:v[- ]?)belts?\b/, "v-belt", "machinery"],
  [/\b(?:electric |induction )?motors?\b/, "electric motor", "machinery"],
  [/\bpumps?\b/, "pump", "machinery"],
  [/\bcompressors?\b/, "air compressor", "machinery"],

  [/\bcutting (?:disc|wheel)s?\b/, "cutting disc", "consumables"],
  [/\bgrinding (?:disc|wheel)s?\b/, "grinding wheel", "consumables"],
  [/\bwelding (?:electrode|rod)s?\b/, "welding electrode", "consumables"],
  [/\bdrill bits?\b/, "drill bit", "consumables"],
  [/\bcotton waste\b/, "cotton waste", "consumables"],
  [/\b(?:masking|packing|ptfe|teflon|insulation) tapes?\b/, "industrial tape", "consumables"],
];

const num = (s: string | undefined | null) => {
  if (s == null) return null;
  const n = Number(String(s).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};
const trimNum = (n: number) => String(Number(n.toFixed(3)));

export function normMaterial(raw: string): string {
  const s = raw.toLowerCase().replace(/[\s.\-_]+/g, " ").trim();
  let m = s.match(/\b(?:ss|stainless(?: steel)?|a2|a4)\s?(304l?|316l?|202|410|430)\b/) || s.match(/\b(304l?|316l?)\b/);
  if (m) return "SS" + m[1].toUpperCase();
  if (/^a2\b/.test(s)) return "SS304";
  if (/^a4\b/.test(s)) return "SS316";
  if (/stainless|^ss$/.test(s)) return "Stainless Steel";
  if (/mild steel|^ms$|\bms\b/.test(s)) return "Mild Steel";
  if (/high tensile|^ht$/.test(s)) return "High Tensile Steel";
  if (/carbon steel/.test(s)) return "Carbon Steel";
  if (/brass/.test(s)) return "Brass";
  if (/alumin/.test(s)) return "Aluminium";
  if (/copper/.test(s)) return "Copper";
  if (/\bgi\b|galvani[sz]ed iron/.test(s)) return "Galvanised Iron";
  if (/cast iron|^ci$/.test(s)) return "Cast Iron";
  if (/\bpvc\b/.test(s)) return "PVC";
  if (/nitrile/.test(s)) return "Nitrile";
  if (/leather/.test(s)) return "Leather";
  return raw.trim();
}

export function normalizeSpecs(input: Record<string, unknown>): Specs {
  const out: Specs = {};
  for (const [rawKey, rawVal] of Object.entries(input)) {
    if (rawVal == null) continue;
    const val = String(rawVal).trim();
    if (!val || /^(null|n\/?a|unknown|none)$/i.test(val)) continue;
    const key = rawKey.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (!key || key === "product_type") continue;
    if (key === "material") out.material = normMaterial(val);
    else if (key === "thread_size") {
      const m = val.match(/m\s?(\d+(?:\.\d+)?)/i);
      out.thread_size = m ? `M${m[1]}` : val.toUpperCase();
    } else if (/_mm$|^wattage$|^size_sqmm$/.test(key) && key !== "range_mm") {
      const n = num(val.match(/[\d,.]+/)?.[0]);
      out[key] = n != null ? trimNum(n) : val;
    } else if (key === "grade") out.grade = val.replace(/^(grade|gr)\.?\s*/i, "");
    else if (key === "thread_type") out.thread_type = /full/i.test(val) ? "Full" : /part|half/i.test(val) ? "Partial" : val;
    else if (key === "bearing_number") out.bearing_number = val.toUpperCase().replace(/\s+/g, "");
    else out[key] = val;
  }
  return out;
}

function parseSpecsFrom(text: string, productType: string | null): Specs {
  const s = text.toLowerCase();
  const specs: Record<string, string> = {};

  const dims = s.match(/\bm\s?(\d{1,2}(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)(?:\s*[x×*]\s*(\d+(?:\.\d+)?))?/);
  if (dims) {
    specs.thread_size = `M${dims[1]}`;
    if (dims[3]) {
      specs.thread_pitch = dims[2];
      specs.length_mm = dims[3];
    } else if (dims[2].includes(".") && Number(dims[2]) <= 4) specs.thread_pitch = dims[2];
    else specs.length_mm = dims[2];
  } else {
    const t = s.match(/\bm\s?(\d{1,2}(?:\.\d+)?)\b/);
    if (t) specs.thread_size = `M${t[1]}`;
  }
  if (!specs.length_mm) {
    const l =
      s.match(/(?:length|long|len)\s*(?:of|:|=|is|to)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?\b/) ||
      s.match(/(\d+(?:\.\d+)?)\s*mm\s*(?:long|length|len)\b/);
    if (l) specs.length_mm = l[1];
    else if (specs.thread_size) {
      const bare = s.match(/\b(\d+(?:\.\d+)?)\s*mm\b/);
      if (bare) specs.length_mm = bare[1];
    }
  }

  const material =
    s.match(/\b(?:ss|stainless(?: steel)?)[\s\-.]*(?:304l?|316l?|202|410|430)\b/) ||
    s.match(/\b(stainless steel|mild steel|high tensile|carbon steel|brass|alumini?um|copper|cast iron|galvani[sz]ed iron|nitrile|leather|pvc)\b/) ||
    s.match(/\b(ss|ms|gi)\b/);
  if (material) specs.material = normMaterial(material[0]);

  const grade = s.match(/\b(?:grade|gr\.?|class)\s*(4\.6|4\.8|8\.8|10\.9|12\.9)\b/) || s.match(/\b(8\.8|10\.9|12\.9)\b/);
  if (grade) specs.grade = grade[1];
  const thread = s.match(/\b(full|fully|partial|half)[\s-]*thread(?:ed)?\b/);
  if (thread) specs.thread_type = thread[1].startsWith("f") ? "Full" : "Partial";
  const finish = s.match(/\b(zinc[\s-]plated|hot[\s-]dip(?:ped)? galvani[sz]ed|hdg|black oxide|plain finish)\b/);
  if (finish) {
    const f = finish[1];
    specs.finish = f.startsWith("zinc") ? "Zinc Plated" : f.startsWith("black") ? "Black Oxide" : f.startsWith("plain") ? "Plain" : "Hot Dip Galvanised";
  }
  const std = s.match(/\b(din\s?\d{2,5}|iso\s?\d{3,5}|is\s?\d{3,5})\b/);
  if (std) specs.standard = std[1].toUpperCase().replace(/\s+/g, " ");

  const sq = s.match(/(\d+(?:\.\d+)?)\s*(?:sq\.?\s*mm|sqmm|mm2|mm²)/);
  if (sq) specs.size_sqmm = sq[1];
  const core = s.match(/\b(\d{1,2})\s*[- ]?core\b/);
  if (core) specs.cores = core[1];
  const volt = s.match(/\b(\d{2,4})\s*v(?:olts?)?\b/);
  if (volt) specs.voltage = `${volt[1]} V`;
  const watt = s.match(/\b(\d{2,5})\s*w(?:atts?)?\b/);
  if (watt) specs.wattage = watt[1];
  const inch = s.match(/(\d+(?:\s\d\/\d|\/\d|\.\d+)?)\s*(?:inch(?:es)?\b|")/);
  if (inch) specs.size_inch = inch[1];
  const dn = s.match(/\bdn\s?(\d{2,4})\b/);
  if (dn) specs.size_dn = dn[1];
  if (productType === "bearing") {
    const b = s.match(/\b((?:6[0-9]{3}|nu\s?\d{3,4}|22\d{3}|30\d{3})(?:\s?(?:zz|2rs))?)\b/);
    if (b) specs.bearing_number = b[1];
  }
  if (productType && /grinder|cutting disc|grinding wheel/.test(productType)) {
    const d = s.match(/\b(\d{2,3})\s*mm\b/);
    if (d) specs.disc_mm = d[1];
  }
  if (productType && /caliper|micrometer/.test(productType)) {
    const r = s.match(/\b(\d{1,4}\s*-\s*\d{1,4})\s*mm\b/) || s.match(/\b(\d{2,4})\s*mm\b/);
    if (r) specs.range_mm = r[1].replace(/\s/g, "");
  }
  if (productType === "sheet") {
    const t = s.match(/(\d+(?:\.\d+)?)\s*mm\s*(?:thick|thickness)\b/) || s.match(/thickness\s*(\d+(?:\.\d+)?)/);
    if (t) specs.thickness_mm = t[1];
  }
  const cap = s.match(/\b(\d+(?:\.\d+)?)\s*(ml|gm|grams?|kg|l|ltr|litres?|liters?)\b(?!\s*(?:bag|box))/);
  if (cap && productType && /adhesive|threadlocker|sealant|grease|oil|lubricant|epoxy/.test(productType)) {
    specs.capacity = `${cap[1]} ${cap[2].replace(/^(ltr|litres?|liters?)$/, "L").replace(/^grams?$/, "g")}`;
  }
  return normalizeSpecs(specs);
}

export function parseText(text: string): Parsed {
  const s = text.toLowerCase();
  let productType: string | null = null;
  let categorySlug: string | null = null;
  for (const [re, type, cat] of TYPES) {
    if (re.test(s)) {
      productType = type;
      categorySlug = cat;
      break;
    }
  }
  const specs = parseSpecsFrom(text, productType);

  const moqM = s.match(/\bmoq\s*(?:is|of|:|=|to)?\s*([\d,]+)/) || s.match(/minimum order(?: quantity| qty)?\s*(?:is|of|:|=|to)?\s*([\d,]+)/);
  const stockM = s.match(/\bstock\s*(?:is|of|:|=|to|available)?\s*([\d,]+)/) || s.match(/([\d,]+)\s*(?:pieces|pcs|nos|units)?\s*(?:in stock|available)\b/);
  const priceM =
    s.match(/(?:₹|\brs\.?|\binr\b)\s*([\d,]+(?:\.\d+)?)/) ||
    s.match(/\bprice\s*(?:is|of|:|=|to)?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/) ||
    s.match(/([\d,]+(?:\.\d+)?)\s*(?:rs\b|rupees\b|\/-)/) ||
    s.match(/@\s*([\d,]+(?:\.\d+)?)/);

  // A count followed by a unit, or following a word such as "need".
  const UNIT = "pieces|piece|pcs|pc|nos|numbers|units|unit|kg|kgs|metres|meters|metre|meter|mtr|rolls|roll|boxes|box|litres|liters|ltr|sets|set|pairs|pair";
  const unitM = s.match(new RegExp(`(?<![\\d.])([\\d,]+(?:\\.\\d+)?)\\s*(k)?\\s*(${UNIT})\\b`));
  const needM =
    s.match(/\b(?:need|want|require|requirement of|buy|looking for|qty|quantity|order of)\s*(?:of|is|:|=|about|around|approx\.?)?\s*([\d,]+(?:\.\d+)?)\s*(k\b)?(?!\s*(?:mm|inch))/);

  let quantity: number | null = null;
  let unit: string | null = null;
  if (needM) quantity = (num(needM[1]) ?? 0) * (needM[2] ? 1000 : 1) || null;
  if (unitM && !(moqM && moqM[1] === unitM[1])) {
    if (quantity == null) quantity = (num(unitM[1]) ?? 0) * (unitM[2] ? 1000 : 1) || null;
    unit = unitM[3];
  } else if (unitM) unit = unitM[3];
  if (unit) {
    unit = /^(pcs|pc|pieces|nos|numbers|units|unit)$/.test(unit) ? "piece"
      : /^kgs?$/.test(unit) ? "kg"
      : /^(metres|meters|metre|meter|mtr)$/.test(unit) ? "metre"
      : /^(litres|liters|ltr)$/.test(unit) ? "litre"
      : unit.replace(/(e?s)$/, (m) => (unit === "boxes" ? "" : m === "s" ? "" : m)).replace(/^boxe?$/, "box");
  }

  return {
    productType,
    categorySlug,
    specs,
    quantity,
    unit,
    price: priceM ? num(priceM[1]) : null,
    stock: stockM ? num(stockM[1]) : null,
    moq: moqM ? num(moqM[1]) : null,
  };
}

const titleCase = (s: string) =>
  s.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bMcb\b/, "MCB").replace(/\bLed\b/, "LED").replace(/\bV-Belt\b/, "V-Belt");

export function buildName(productType: string | null, specs: Specs): string {
  const type = productType ? titleCase(productType) : "Product";
  const head = specs.material && !/Nitrile|Leather|PVC/.test(specs.material) ? `${specs.material} ${type}` : type;
  const parts: string[] = [];
  if (specs.thread_size) parts.push(specs.length_mm ? `${specs.thread_size} x ${specs.length_mm} mm` : specs.thread_size);
  else if (specs.length_mm) parts.push(`${specs.length_mm} mm`);
  if (specs.bearing_number) parts.push(specs.bearing_number);
  if (specs.size_sqmm) parts.push(`${specs.size_sqmm} sq mm`);
  if (specs.cores) parts.push(`${specs.cores} Core`);
  if (specs.size_inch) parts.push(`${specs.size_inch} inch`);
  if (specs.size_dn) parts.push(`DN${specs.size_dn}`);
  if (specs.disc_mm) parts.push(`${specs.disc_mm} mm`);
  if (specs.range_mm) parts.push(`${specs.range_mm} mm`);
  if (specs.thickness_mm) parts.push(`${specs.thickness_mm} mm thick`);
  if (specs.wattage) parts.push(`${specs.wattage} W`);
  if (specs.capacity) parts.push(specs.capacity);
  if (specs.grade) parts.push(`Grade ${specs.grade}`);
  if (specs.thread_type) parts.push(`${specs.thread_type} Thread`);
  return [head, ...parts].join(", ");
}

export function buildDescription(name: string, productType: string | null, specs: Specs): string {
  const lines = Object.entries(specs).map(([k, v]) => `${specLabel(k).toLowerCase()} ${v}`);
  const noun = productType ?? "product";
  return `${name}. Industrial-grade ${noun}${lines.length ? ` with ${lines.join(", ")}` : ""}. Suitable for factory, maintenance and project procurement.`;
}

const FASTENER = /bolt|screw|stud|nut|washer|rivet/;

// Specifications that must be known before a buyer's request or a listing is precise.
export function criticalMissing(productType: string | null, specs: Specs): { key: string; question: string }[] {
  if (!productType) return [];
  const out: { key: string; question: string }[] = [];
  const need = (key: string, question: string) => {
    if (!specs[key]) out.push({ key, question });
  };
  if (FASTENER.test(productType)) {
    need("thread_size", "What thread size (for example M8, M10 or M12)?");
    if (/bolt|screw|stud/.test(productType)) need("length_mm", "What length in mm?");
    need("material", "What material or grade (for example SS304, SS316, MS or Grade 8.8)?");
  } else if (productType === "bearing") need("bearing_number", "What is the bearing number (for example 6205 or 6205 ZZ)?");
  else if (productType === "cable" || productType === "wire") {
    need("size_sqmm", "What conductor size in sq mm?");
    if (productType === "cable") need("cores", "How many cores?");
  } else if (/valve|elbow|flange|coupling|^pipe$/.test(productType)) {
    if (!specs.size_inch && !specs.size_dn) out.push({ key: "size_inch", question: "What size (inch or DN)?" });
    need("material", "What material?");
  }
  return out;
}

// True when one type is a more specific form of the other, for example bolt and hex bolt.
export function typesCompatible(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x === y) return true;
  const lastX = x.split(" ").pop()!;
  const lastY = y.split(" ").pop()!;
  return lastX === lastY && (x.includes(y) || y.includes(x));
}
