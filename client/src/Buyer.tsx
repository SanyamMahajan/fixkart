import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, count, inr, useAuth, useLoad } from "./api";
import { CategoryIcon, ProductArt, ProductCard, RfqDialog, StatusBadge } from "./Cards";
import { Icon, initials } from "./Icons";

export function Browse() {
  const [params, setParams] = useSearchParams();
  const category = params.get("category") ?? "";
  const [text, setText] = useState("");
  const cats = useLoad(() => api("/api/categories"));
  const products = useLoad(() => api(`/api/products?category=${encodeURIComponent(category)}&q=${encodeURIComponent(text)}`), [category, text]);
  const current = cats.data?.categories.find((c: any) => c.slug === category);

  return (
    <div className="page wide">
      <h1>{current?.name ?? "Browse products"}</h1>
      <p className="page-sub">Live listings from verified vendors.{products.data ? ` ${products.data.products.length} shown.` : ""}</p>
      <div className="search-box">
        <Icon name="search" size={17} />
        <input className="search" type="search" aria-label="Filter products" placeholder="Filter by name or specification, e.g. M10 or SS304" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <div className="cat-strip">
        <button className={!category ? "on" : ""} onClick={() => setParams({})}>All</button>
        {cats.data?.categories.map((c: any) => (
          <button key={c.id} className={category === c.slug ? "on" : ""} onClick={() => setParams({ category: c.slug })} title={c.name}>
            <CategoryIcon slug={c.slug} size={22} /><span>{c.name}</span><em>{c.product_count}</em>
          </button>
        ))}
      </div>
      {products.error && <div className="error">{products.error}</div>}
      {!products.data && !products.error && <div className="pgrid">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" />)}</div>}
      {products.data && products.data.products.length === 0 && <p className="muted">No live products here yet.</p>}
      <div className="pgrid">{products.data?.products.map((p: any) => <ProductCard key={p.id} p={p} />)}</div>
    </div>
  );
}

export function ProductDetail() {
  const { id } = useParams();
  const { session } = useAuth();
  const { data, error } = useLoad(() => api(`/api/products/${id}`), [id]);
  const [dialog, setDialog] = useState(false);
  const [image, setImage] = useState(0);
  if (error) return <div className="page"><div className="error">{error}</div></div>;
  if (!data) return <div className="page muted">Loading</div>;
  const p = data.product;
  const canRfq = session.user?.role === "buyer" && p.status === "published";
  const signedIn = !!session.user;

  return (
    <div className="page wide">
      <div className="detail">
        <div className="gallery">
          {p.images.length ? <img src={p.images[image]} alt={p.name} /> : <ProductArt slug={p.category_slug} specs={p.specs} size={120} big />}
          {p.images.length > 1 && (
            <div className="thumbs">{p.images.map((src: string, i: number) => <button key={src} className={i === image ? "on" : ""} onClick={() => setImage(i)}><img src={src} alt="" /></button>)}</div>
          )}
        </div>
        <div>
          {signedIn ? <Link className="crumb" to={`/browse?category=${p.category_slug ?? ""}`}>{p.category_name}</Link> : <span className="crumb">{p.category_name}</span>}
          <h1 style={{ marginTop: 8 }}>{p.name}</h1>
          {p.status !== "published" && <StatusBadge status={p.status} />}
          <div className="seller">
            <div className="avatar">{initials(p.vendor_name)}</div>
            <div className="grow"><b>{p.vendor_name}</b><div className="muted small">{p.vendor_city ?? "India"}</div></div>
            {p.vendor_status === "approved" && <span className="verified"><Icon name="shield" size={13} stroke={2.2} />Verified</span>}
          </div>
          <div className="price big-price">{p.price != null ? <>{inr(p.price)} <span className="muted small">/ {p.price_unit}</span></> : "Price on request"}</div>
          <div className="trio">
            <div><span>Minimum order</span>{count(p.moq)}</div>
            <div><span>In stock</span>{count(p.stock)}</div>
            <div><span>Unit</span>{p.price_unit}</div>
          </div>
          {canRfq && <button className="btn primary wide-btn" onClick={() => setDialog(true)}>Request a quotation</button>}
          {!signedIn && <Link className="btn primary wide-btn" to="/register">Sign up free to request a quotation</Link>}
          <p>{p.description}</p>
          <h2>Specifications</h2>
          <table className="specs"><tbody>
            {p.product_type && <tr><th>Product type</th><td>{p.product_type}</td></tr>}
            {p.brand && <tr><th>Brand</th><td>{p.brand}</td></tr>}
            {p.specList.map((s: any) => <tr key={s.key}><th>{s.label}</th><td>{String(s.value)}</td></tr>)}
          </tbody></table>
        </div>
      </div>
      {data.similar.length > 0 && (
        <>
          <h2>Similar products from other vendors</h2>
          <div className="pgrid">{data.similar.map((s: any) => <ProductCard key={s.id} p={s} />)}</div>
        </>
      )}
      {dialog && <RfqDialog products={[p]} onClose={() => setDialog(false)} requirement={p.name} />}
    </div>
  );
}
