import { FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, count, useLoad } from "./api";
import { Logo, SiteNav } from "./Layout";
import { Icon } from "./Icons";
import { ProductArt, ProductCard } from "./Cards";
import { specName } from "./Chat";
import { CountUp, useReveal } from "./theme";

const CATALOGUE = ["SS304 hex bolts", "6205 ZZ bearings", "Brass ball valves", "Armoured cable", "Nitrile gloves", "Angle grinders", "Digital vernier calipers", "Epoxy adhesive", "MS angles", "Safety helmets", "Cutting discs", "Worm gearboxes", "PTFE tape", "Welding electrodes"];

const EXAMPLES = [
  "I need 10,000 M10 SS304 bolts, 50 mm length",
  "6205 ZZ bearings, 200 pieces",
  "1 inch brass ball valve",
  "4 core 2.5 sq mm armoured cable",
];

type Found = { title: string; summary: string; chips: string[]; exact: any[]; near: any[] };

function summarise(exact: any[], near: any[], vendors: number, hasSpecs: boolean) {
  const from = `from ${vendors} vendor${vendors === 1 ? "" : "s"}`;
  if (exact.length) return `${exact.length} ${hasSpecs ? "exact match" : "product"}${exact.length === 1 ? "" : hasSpecs ? "es" : "s"} ${from}${near.length ? `, plus ${near.length} close option${near.length === 1 ? "" : "s"}` : ""}.`;
  if (near.length) return `No exact match yet. Here ${near.length === 1 ? "is" : "are"} ${near.length} close option${near.length === 1 ? "" : "s"}, with every difference marked.`;
  return "Nothing matches yet. Try another size, or pick a category below.";
}

export function Landing() {
  const stats = useLoad(() => api("/api/public/stats"));
  const cats = useLoad(() => api("/api/categories"));
  const [text, setText] = useState("");
  const [hint, setHint] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [tab, setTab] = useState<"buyer" | "vendor">("buyer");
  const resultsRef = useRef<HTMLDivElement>(null);
  useReveal([cats.data, tab, found]);

  useEffect(() => {
    const t = setInterval(() => setHint((h) => (h + 1) % EXAMPLES.length), 3200);
    return () => clearInterval(t);
  }, []);

  const show = (f: Found) => {
    setFound(f);
    setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  const search = async (query: string) => {
    const q = query.trim();
    if (!q || busy) return;
    setText(q);
    setBusy(true);
    setError("");
    try {
      const r = await api("/api/public/search", { body: { text: q } });
      const specs = Object.entries(r.requirement.specs ?? {});
      const chips = [r.requirement.productType, ...specs.map(([k, v]) => `${specName(k)}: ${v}`), r.requirement.quantity ? `Qty ${count(r.requirement.quantity)}` : null].filter(Boolean) as string[];
      show({ title: `Results for "${q}"`, summary: summarise(r.exact, r.near, r.vendors, specs.length > 0), chips, exact: r.exact, near: r.near });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const browse = async (c: any) => {
    const r = await api(`/api/products?category=${encodeURIComponent(c.slug)}`);
    const vendors = new Set(r.products.map((p: any) => p.vendor_id)).size;
    show({ title: c.name, summary: `${r.products.length} live product${r.products.length === 1 ? "" : "s"} from ${vendors} verified vendor${vendors === 1 ? "" : "s"}.`, chips: [], exact: r.products.slice(0, 12), near: [] });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    search(text || EXAMPLES[hint]);
  };

  return (
    <div className="site">
      <SiteNav dark />

      <section className="hero">
        <div className="orb a" /><div className="orb b" /><div className="orb c" />
        <div className="hero-inner">
          <div>
            <span className="pill"><b>New</b> AI-powered B2B procurement</span>
            <h1>Industrial hardware, <em>sourced in one sentence.</em></h1>
            <p className="hero-sub">Tell FixKart what you need, in plain words or with a photo. It finds exact matches from verified vendors and lets you request quotations from all of them at once.</p>
            <form className="try" onSubmit={submit}>
              <input aria-label="Describe what you need" value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLES[hint]} />
              <button className="btn primary lg" disabled={busy}>{busy ? "Searching" : <>Find suppliers <Icon name="arrow" size={16} stroke={2.2} /></>}</button>
            </form>
            {error && <div className="error" style={{ marginTop: 10, maxWidth: 600 }}>{error}</div>}
            <div className="try-ex">
              <span>Try:</span>
              {EXAMPLES.slice(0, 3).map((ex) => <button key={ex} type="button" onClick={() => search(ex)}>{ex.length > 34 ? ex.slice(0, 32) + "…" : ex}</button>)}
            </div>
            <div className="stats">
              <div><b><CountUp value={stats.data?.products} /></b><span>Live products</span></div>
              <div><b><CountUp value={stats.data?.vendors} /></b><span>Verified vendors</span></div>
              <div><b><CountUp value={stats.data?.categories} /></b><span>Categories</span></div>
            </div>
            <div className="marquee" aria-label="Examples from the catalogue">
              <div className="marquee-track">
                {[...CATALOGUE, ...CATALOGUE].map((c, i) => <span key={i} aria-hidden={i >= CATALOGUE.length}>{c}</span>)}
              </div>
            </div>
          </div>
          <HeroPreview />
        </div>
      </section>

      {found && (
        <section className="section" ref={resultsRef} id="results">
          <div className="section-inner">
            <div className="results-head">
              <div>
                <div className="kicker">Live results</div>
                <h2>{found.title}</h2>
                <p className="muted" style={{ margin: "6px 0 0" }}>{found.summary}</p>
              </div>
              {found.chips.length > 0 && <div className="req-chips">{found.chips.map((c) => <span key={c} className="chip">{c}</span>)}</div>}
            </div>
            {found.exact.length > 0 && <><div className="section-label" style={{ marginBottom: 12 }}>{found.near.length || found.chips.length ? "Exact matches" : "Products"}</div><div className="pgrid">{found.exact.map((p) => <ProductCard key={p.id} p={p} />)}</div></>}
            {found.near.length > 0 && <><div className="section-label near" style={{ margin: "26px 0 12px" }}>Close options, with differences marked</div><div className="pgrid">{found.near.map((p) => <ProductCard key={p.id} p={p} />)}</div></>}
            <div className="cta-strip">
              <div><b>Ready to buy?</b> <span className="muted">Create a free account to request quotations from these vendors in one click.</span></div>
              <Link className="btn primary" to="/register">Request quotes <Icon name="arrow" size={16} stroke={2.2} /></Link>
            </div>
          </div>
        </section>
      )}

      <section className="section alt" id="how">
        <div className="section-inner">
          <div className="reveal"><div className="kicker">How it works</div>
          <h2 className="title">One chat replaces the catalogue, the spreadsheet and the phone calls.</h2>
          <p className="lead">Buyers describe what they need. Vendors describe what they sell. FixKart turns both into exact specifications, so the right products meet the right buyers.</p></div>
          <div className="segmented inline" role="tablist" aria-label="Choose a role" style={{ marginBottom: 22 }}>
            <button role="tab" aria-selected={tab === "buyer"} className={tab === "buyer" ? "on" : ""} onClick={() => setTab("buyer")}>For buyers</button>
            <button role="tab" aria-selected={tab === "vendor"} className={tab === "vendor" ? "on" : ""} onClick={() => setTab("vendor")}>For vendors</button>
          </div>
          {tab === "buyer" ? (
            <div className="steps">
              <Step n={1} title="Describe your need" text="Type it like you would tell a colleague, or upload a photo of the part.">"I need 10,000 M10 SS304 bolts, 50 mm"</Step>
              <Step n={2} title="See exact matches" text="Results from different vendors, with close options shown separately and every difference marked.">4 exact matches · 5 close options</Step>
              <Step n={3} title="Get quotations" text="Select vendors and send one RFQ. Compare prices, lead times and terms, then accept the best.">₹17.25 × 10,000 = ₹1,72,500</Step>
            </div>
          ) : (
            <div className="steps">
              <Step n={1} title="Send a photo or a line" text="No forms. Share a product photo, a short note, or a whole PDF or Excel catalogue.">"SS304 Hex Bolt, M10 x 50 mm, 5,000 pcs"</Step>
              <Step n={2} title="AI builds the listing" text="Name, category, specifications and description are filled in for you. It asks only for what is missing.">Price? MOQ?</Step>
              <Step n={3} title="Publish and win RFQs" text="After a quick review the listing goes live, and buyers' enquiries arrive in your RFQ inbox.">New RFQ · 10,000 pieces · Pune</Step>
            </div>
          )}
        </div>
      </section>

      <section className="section">
        <div className="section-inner">
          <div className="reveal"><div className="kicker">Why FixKart</div>
          <h2 className="title">Built for the precision industrial buying demands.</h2>
          <p className="lead">An M10 bolt is not an M12 bolt. FixKart treats size, grade, length and thread as hard facts, not keywords.</p></div>
          <div className="features">
            <Feature icon="target" title="Exact specification matching">Searches filter on structured specs, so "similar sounding" products never pass as exact matches.</Feature>
            <Feature delay={0.08} icon="camera" title="Photos and catalogues">AI reads product photos, PDFs and Excel sheets and turns them into clean, searchable listings.</Feature>
            <Feature delay={0.16} icon="layers" title="Multi-vendor RFQs">Send one enquiry to several vendors and compare quotations side by side, with messages in one place.</Feature>
            <Feature delay={0.24} icon="shield" title="Verified marketplace">Every vendor and listing is approved by FixKart before it goes live, with a full audit trail.</Feature>
          </div>
        </div>
      </section>

      <section className="section alt" id="categories">
        <div className="section-inner">
          <div className="reveal"><div className="kicker">Categories</div>
          <h2 className="title">Ten categories at launch, more on the way.</h2>
          <p className="lead">Pick a category to see what verified vendors have listed right now.</p></div>
          <div className="cat-grid">
            {(cats.data?.categories ?? []).map((c: any, i: number) => (
              <button key={c.id} className="cat-tile reveal" style={{ ["--d" as any]: `${(i % 5) * 0.06}s` }} onClick={() => browse(c)}>
                <ProductArt slug={c.slug} size={46} tags={false} />
                <div className="cat-body"><b>{c.name}</b><span>{c.product_count} live product{c.product_count === 1 ? "" : "s"}</span></div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="vendors">
        <div className="section-inner">
          <div className="vendor-band reveal">
            <div>
              <div className="kicker" style={{ color: "#9cc3ff" }}>For vendors</div>
              <h2>List a product by sending one message.</h2>
              <p>No catalogue software and no data entry. Send what you sell, and FixKart writes the listing, asks for the missing details, and puts your products in front of buyers searching for them.</p>
              <div className="actions start">
                <Link className="btn primary lg" to="/register">Start selling</Link>
                <Link className="btn light lg" to="/login">Vendor sign in</Link>
              </div>
            </div>
            <div className="draft">
              <div className="draft-top">
                <div className="draft-img"><ProductArt slug="fasteners" specs={{ a: "M10", b: "SS304" }} size={40} /></div>
                <div>
                  <div className="eyebrow"><Icon name="sparkle" size={13} /> Draft listing</div>
                  <h3>SS304 Hex Bolt, M10 x 50 mm, Full Thread</h3>
                  <div className="muted small">Nuts, Bolts, Screws, Washers and Fasteners</div>
                </div>
              </div>
              <table className="specs"><tbody>
                <tr><th>Material</th><td>SS304</td></tr>
                <tr><th>Thread size</th><td>M10</td></tr>
                <tr><th>Length</th><td>50 mm</td></tr>
              </tbody></table>
              <div className="trio" style={{ margin: 0 }}>
                <div className="needed"><span>Price</span>Needed</div>
                <div><span>Stock</span>5,000</div>
                <div className="needed"><span>MOQ</span>Needed</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="site-foot">
        <div className="section-inner">
          <Logo />
          <span>Industrial hardware, found and sold through chat.</span>
          <span>© {new Date().getFullYear()} FixKart</span>
        </div>
      </footer>
    </div>
  );
}

function Step({ n, title, text, children }: { n: number; title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="step reveal" style={{ ["--d" as any]: `${(n - 1) * 0.1}s` }}>
      <div className="num">{n}</div>
      <h3>{title}</h3>
      <p>{text}</p>
      <code>{children}</code>
    </div>
  );
}

function Feature({ icon, title, children, delay = 0 }: { icon: string; title: string; children: React.ReactNode; delay?: number }) {
  return (
    <div className="feature reveal" style={{ ["--d" as any]: `${delay}s` }}>
      <div className="ficon"><Icon name={icon} size={22} /></div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

// A short animated conversation showing a buyer's request turning into matched vendors.
function HeroPreview() {
  const rows = [
    ["Deccan Industrial Supply", "Pune", "₹17.90"],
    ["Apex Fasteners Pvt Ltd", "Ludhiana", "₹18.50"],
    ["Bharat Hardware Traders", "Rajkot", "₹19.25"],
  ];
  return (
    <div style={{ position: "relative" }} aria-hidden="true">
      <div className="preview">
        <div className="preview-top"><i /><i /><i /><span>FixKart chat</span></div>
        <div className="pv-user anim d1">I need 10,000 M10 SS304 bolts, 50 mm length</div>
        <div className="pv-ai anim d2">
          <div className="ai-avatar">F</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14 }}>Found <b>4 exact matches</b> from 4 vendors.</div>
            <div className="pv-rows">
              {rows.map(([vendor, city, price], i) => (
                <div key={vendor} className={`pv-row anim d${i + 3}`}>
                  <ProductArt slug="fasteners" size={22} tags={false} />
                  <div style={{ minWidth: 0 }}><b>SS304 Hex Bolt, M10 x 50 <span className="pv-tag"><Icon name="check" size={11} stroke={3} />Exact</span></b><small>{vendor}, {city}</small></div>
                  <div className="price">{price}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="float-card">
        <div className="tile-icon"><Icon name="check" size={18} stroke={2.4} /></div>
        <div><b>RFQ sent to 3 vendors</b><div className="muted small">Quotations arrive in one inbox</div></div>
      </div>
    </div>
  );
}
