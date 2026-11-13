import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, count, useLoad } from "./api";
import { CategoryBar, SiteFooter, SiteHeader, shortCategory } from "./Layout";
import { CategoryIcon, ProductCard } from "./Cards";
import { Icon } from "./Icons";
import { specName } from "./Chat";

const EXAMPLES = ["10,000 M10 SS304 bolts, 50 mm", "6205 ZZ bearings, 200 pcs", "1 inch brass ball valve"];

type Listing = { title: string; summary: string; chips: string[]; exact: any[]; near: any[]; category?: string };

function summarise(exact: any[], near: any[], vendors: number, hasSpecs: boolean) {
  const from = `from ${vendors} supplier${vendors === 1 ? "" : "s"}`;
  if (exact.length) return `${exact.length} ${hasSpecs ? "exact match" : "product"}${exact.length === 1 ? "" : hasSpecs ? "es" : "s"} ${from}${near.length ? `, plus ${near.length} close option${near.length === 1 ? "" : "s"}` : ""}.`;
  if (near.length) return `No exact match. ${near.length} close option${near.length === 1 ? "" : "s"}, each showing what differs.`;
  return "Nothing listed matches this yet. Try another size or a category.";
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
  const listRef = useRef<HTMLElement>(null);
  const categories = cats.data?.categories ?? [];

  const reveal = () => setTimeout(() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);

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
      reveal();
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
    reveal();
  };

  // Support links such as /?q=... (header search on other pages) and /?category=...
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

  const list = shown ?? { title: "Recently listed", summary: "", chips: [], exact: (recent.data?.products ?? []).slice(0, 8), near: [] };

  return (
    <div className="site">
      <SiteHeader onSearch={search} initial={params.get("q") ?? ""} />
      <CategoryBar categories={categories} active={shown?.category} onPick={browse} />

      <main className="home">
        <section className="hero2">
          <div className="hero2-text">
            <h1>Industrial hardware,{" "}<br />straight from verified suppliers.</h1>
            <p>Say what you need. We match size, grade and quantity.</p>
            <form className="hero2-search" onSubmit={submit}>
              <Icon name="search" size={18} />
              <input aria-label="What do you need?" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. 10,000 M10 SS304 hex bolts, 50 mm" />
              <button className="btn primary" disabled={busy || !text.trim()}>{busy ? "Searching…" : "Find suppliers"}</button>
            </form>
            {error && <div className="error" style={{ marginTop: 10 }}>{error}</div>}
            <div className="chips-row">
              {EXAMPLES.map((ex) => <button key={ex} type="button" onClick={() => search(ex)}>{ex}</button>)}
            </div>
          </div>
          <div className="hero2-art" aria-hidden="true">
            <div className="badge-stack">
              <span className="b1"><CategoryIcon slug="fasteners" size={40} stroke={1.4} /></span>
              <span className="b2"><CategoryIcon slug="bearings-pipes" size={40} stroke={1.4} /></span>
              <span className="b3"><CategoryIcon slug="tools" size={36} stroke={1.4} /></span>
            </div>
            <div className="hero2-stats">
              <div><b>{stats.data?.products ?? "–"}</b><span>products</span></div>
              <div><b>{stats.data?.vendors ?? "–"}</b><span>suppliers</span></div>
              <div><b>{stats.data?.categories ?? "–"}</b><span>categories</span></div>
            </div>
          </div>
        </section>

        <section>
          <h2 className="sec-title">Shop by category</h2>
          <div className="cat-tiles">
            {categories.map((c: any) => (
              <button key={c.id} className={`cat-tile2 ${shown?.category === c.slug ? "on" : ""}`} onClick={() => browse(c)}>
                <span className="ct-icon"><CategoryIcon slug={c.slug} size={30} stroke={1.5} /></span>
                <span className="ct-name">{shortCategory(c.slug, c.name)}</span>
                <span className="ct-count">{c.product_count}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="box" ref={listRef} aria-live="polite">
          <div className="list-head">
            <div>
              <h2>{list.title}</h2>
              {list.summary && <p>{list.summary}</p>}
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
              <div className="section-label near" style={{ margin: "18px 0 8px" }}>Close options</div>
              <div className="pgrid">{list.near.map((p) => <ProductCard key={p.id} p={p} />)}</div>
            </>
          )}
          {shown && (list.exact.length > 0 || list.near.length > 0) && (
            <div className="cta-strip">
              <span>Want prices? Ask these suppliers for a quote.</span>
              <Link className="btn primary" to="/register">Register free</Link>
            </div>
          )}
        </section>

        <section className="steps3">
          <div><span className="s-num">1</span><Icon name="chat" size={22} /><b>Describe it</b><span>Product, size, quantity.</span></div>
          <div><span className="s-num">2</span><Icon name="layers" size={22} /><b>Compare suppliers</b><span>Exact matches first.</span></div>
          <div><span className="s-num">3</span><Icon name="file" size={22} /><b>Get quotes</b><span>One RFQ, many prices.</span></div>
        </section>

        <section className="sell-strip">
          <div>
            <b>Sell on FixKart</b>
            <span>List a product by sending one message or a photo.</span>
          </div>
          <Link className="btn primary" to="/register">Register as a supplier</Link>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
