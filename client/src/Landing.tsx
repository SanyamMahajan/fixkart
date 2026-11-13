import { FormEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, count, useLoad } from "./api";
import { CategoryBar, SiteFooter, SiteHeader, shortCategory } from "./Layout";
import { ProductCard } from "./Cards";
import { specName } from "./Chat";

const EXAMPLES = [
  "I need 10,000 M10 SS304 bolts, 50 mm length",
  "6205 ZZ bearings, 200 pieces",
  "1 inch brass ball valve",
  "4 core 2.5 sq mm armoured cable",
];

type Listing = { title: string; summary: string; chips: string[]; exact: any[]; near: any[]; category?: string };

function summarise(exact: any[], near: any[], vendors: number, hasSpecs: boolean) {
  const from = `from ${vendors} supplier${vendors === 1 ? "" : "s"}`;
  if (exact.length) return `${exact.length} ${hasSpecs ? "exact match" : "product"}${exact.length === 1 ? "" : hasSpecs ? "es" : "s"} ${from}${near.length ? `, and ${near.length} close option${near.length === 1 ? "" : "s"} below` : ""}.`;
  if (near.length) return `No exact match. ${near.length} close option${near.length === 1 ? "" : "s"} below, with the difference written on each.`;
  return "Nothing listed matches this yet. Try another size, or pick a category.";
}

// Public home page: what a visitor sees before signing in.
export function Landing() {
  const [params, setParams] = useSearchParams();
  const stats = useLoad(() => api("/api/public/stats"));
  const cats = useLoad(() => api("/api/categories"));
  const recent = useLoad(() => api("/api/products"));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shown, setShown] = useState<Listing | null>(null);
  const categories = cats.data?.categories ?? [];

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
      setShown({ title: `Results for "${q}"`, summary: summarise(r.exact, r.near, r.vendors, specs.length > 0), chips, exact: r.exact, near: r.near });
      setParams({ q }, { replace: true });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const browse = async (c: any) => {
    const r = await api(`/api/products?category=${encodeURIComponent(c.slug)}`);
    const vendors = new Set(r.products.map((p: any) => p.vendor_id)).size;
    setShown({ title: c.name, summary: `${r.products.length} product${r.products.length === 1 ? "" : "s"} from ${vendors} supplier${vendors === 1 ? "" : "s"}.`, chips: [], exact: r.products, near: [], category: c.slug });
    setParams({ category: c.slug }, { replace: true });
  };

  // Support links such as /?q=... (from the header search on other pages) and /?category=...
  useEffect(() => {
    const q = params.get("q");
    const category = params.get("category");
    if (q && !shown) search(q);
    else if (category && categories.length && !shown) {
      const c = categories.find((x: any) => x.slug === category);
      if (c) browse(c);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories.length]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    search(text);
  };
  const clear = () => {
    setShown(null);
    setParams({}, { replace: true });
  };

  const list = shown ?? { title: "Recently listed", summary: "New products from verified suppliers.", chips: [], exact: (recent.data?.products ?? []).slice(0, 12), near: [] };

  return (
    <div className="site">
      <SiteHeader onSearch={search} initial={params.get("q") ?? ""} />
      <CategoryBar categories={categories} active={shown?.category} onPick={browse} />

      <main className="home">
        <div className="home-top">
          <section className="box req-box">
            <h1>Buy industrial hardware from verified suppliers</h1>
            <p>Write what you need the way you would tell a supplier on the phone: product, size, grade and quantity. We match it against listings by specification, so an M10 bolt never shows up as an M12, and you can ask several suppliers for a price at once.</p>
            <form className="req-form" onSubmit={submit}>
              <textarea rows={2} aria-label="What do you need?" value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); search(text); } }}
                placeholder="e.g. I need 10,000 M10 SS304 hex bolts, 50 mm, full thread" />
              <button className="btn primary lg" disabled={busy || !text.trim()}>{busy ? "Searching…" : "Find suppliers"}</button>
            </form>
            {error && <div className="error" style={{ marginTop: 10 }}>{error}</div>}
            <div className="examples">
              <span>Try:</span>
              {EXAMPLES.map((ex) => <button key={ex} type="button" onClick={() => search(ex)}>{ex}</button>)}
            </div>
          </section>

          <aside className="box seller-box">
            <h3>Selling industrial hardware?</h3>
            <p>Send a product photo, a price list in Excel, or one line such as "SS304 hex bolt M10 x 50, 5,000 pcs". FixKart drafts the listing and asks only for what is missing.</p>
            <Link className="btn primary" to="/register">Register as a supplier</Link>
            <ul className="facts">
              <li><b>{stats.data?.products ?? "–"}</b> products listed</li>
              <li><b>{stats.data?.vendors ?? "–"}</b> verified suppliers</li>
              <li><b>{stats.data?.categories ?? "–"}</b> categories</li>
            </ul>
          </aside>
        </div>

        <div className="home-body">
          <aside className="box cat-side">
            <h4>Categories</h4>
            {categories.map((c: any) => (
              <button key={c.id} className={shown?.category === c.slug ? "on" : ""} onClick={() => browse(c)}>
                <span>{shortCategory(c.slug, c.name)}</span><em>{c.product_count}</em>
              </button>
            ))}
          </aside>

          <section className="box" aria-live="polite">
            <div className="list-head">
              <div>
                <h2>{list.title}</h2>
                <p>{list.summary}</p>
              </div>
              {shown && <button className="btn" onClick={clear}>Clear</button>}
            </div>
            {list.chips.length > 0 && <div className="req-chips" style={{ marginBottom: 12 }}>{list.chips.map((c) => <span key={c} className="chip">{c}</span>)}</div>}
            {list.exact.length > 0 && (
              <>
                {list.near.length > 0 && <div className="section-label" style={{ marginBottom: 8 }}>Exact matches</div>}
                <div className="pgrid">{list.exact.map((p) => <ProductCard key={p.id} p={p} />)}</div>
              </>
            )}
            {list.near.length > 0 && (
              <>
                <div className="section-label near" style={{ margin: "18px 0 8px" }}>Close options (difference shown on each)</div>
                <div className="pgrid">{list.near.map((p) => <ProductCard key={p.id} p={p} />)}</div>
              </>
            )}
            {shown && (list.exact.length > 0 || list.near.length > 0) && (
              <div className="cta-strip">
                <span>To ask these suppliers for a quotation, create a free buyer account.</span>
                <Link className="btn primary" to="/register">Register to get quotes</Link>
              </div>
            )}
          </section>
        </div>

        <section className="box how-grid">
          <div>
            <h2>Buying on FixKart</h2>
            <ol>
              <li><b>Describe the requirement.</b> Product, size, grade, quantity. You can also attach a photo of the part.</li>
              <li><b>Compare suppliers.</b> Exact matches are listed first; close options show what differs, such as length or grade.</li>
              <li><b>Ask for quotations.</b> Tick the suppliers you want and send one RFQ. Prices, lead times and terms come back in one place.</li>
            </ol>
          </div>
          <div>
            <h2>Selling on FixKart</h2>
            <ol>
              <li><b>Register your business.</b> Company name, GST number and city. FixKart checks it before your listings go live.</li>
              <li><b>Add products by message.</b> Type a line, attach a photo, or upload a PDF or Excel catalogue. The listing is drafted for you to check.</li>
              <li><b>Reply to RFQs.</b> Enquiries for your products arrive in your RFQ inbox. Send a price and lead time, and talk to the buyer there.</li>
            </ol>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
