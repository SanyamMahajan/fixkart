import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, count, inr } from "./api";
import { Icon } from "./Icons";

const P: Record<string, JSX.Element> = {
  fasteners: <path d="M9 3h6l2 3.5L15 10H9L7 6.5zM10.5 10h3v11h-3zM10.5 13h3M10.5 16h3M10.5 19h3" />,
  tools: <path d="M14 7a4 4 0 0 1 5-3.5L16 6.5l1.5 1.5 3-3A4 4 0 0 1 15 10L7 18a2 2 0 0 1-3-3l8-8" />,
  adhesives: <path d="M9 10h6v11H9zM10 10V6l2-3 2 3v4M9 15h6" />,
  metals: <path d="M3 8h18v3H3zM3 11l3 8h12l3-8" />,
  electrical: <path d="M13 2L5 14h6l-1 8 8-12h-6z" />,
  safety: <path d="M4 16a8 8 0 0 1 16 0zM2.5 16h19v3h-19zM10 8.5V5h4v3.5" />,
  measuring: <path d="M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4" />,
  "bearings-pipes": <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="6.5" r="1" /><circle cx="12" cy="17.5" r="1" /><circle cx="6.5" cy="12" r="1" /><circle cx="17.5" cy="12" r="1" /></>,
  machinery: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></>,
  consumables: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 3v3" /></>,
};
export const CategoryIcon = ({ slug, size = 44, stroke = 1.3 }: { slug?: string; size?: number; stroke?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {P[slug ?? ""] ?? P.consumables}
  </svg>
);

// Each category gets its own tint, so a grid of products is easy to scan.
const HUES: Record<string, number> = { fasteners: 214, tools: 24, adhesives: 275, metals: 200, electrical: 42, safety: 350, measuring: 168, "bearings-pipes": 232, machinery: 145, consumables: 190 };
export const hueFor = (slug?: string) => HUES[slug ?? ""] ?? 214;

// Product artwork for listings without a photo: tinted tile, category icon, and up to two key specs.
export function ProductArt({ slug, specs, size = 54, big = false, tags = true }: { slug?: string; specs?: Record<string, unknown>; size?: number; big?: boolean; tags?: boolean }) {
  const values = Object.values(specs ?? {}).map(String).filter((v) => v.length <= 14).slice(0, 2);
  return (
    <div className={`pimg art ${big ? "big" : ""}`} style={{ ["--h" as any]: hueFor(slug) }}>
      <CategoryIcon slug={slug} size={size} stroke={1.15} />
      {tags && values.length > 0 && <div className="art-tags">{values.map((v) => <span key={v}>{v}</span>)}</div>}
    </div>
  );
}

export function ProductImage({ p, tags = true }: { p: any; tags?: boolean }) {
  return p.image ? <img className="pimg" src={p.image} alt={p.name} loading="lazy" /> : <ProductArt slug={p.category_slug} specs={p.specs} tags={tags} />;
}

export const StatusBadge = ({ status }: { status: string }) => {
  const labels: Record<string, string> = { pending: "Awaiting approval", published: "Live", draft: "Draft", rejected: "Rejected", approved: "Approved", suspended: "Suspended", active: "Active", open: "Open", quoted: "Quoted", accepted: "Accepted", closed: "Closed" };
  return <span className={`badge b-${status}`}>{labels[status] ?? status}</span>;
};

export function ProductCard({ p, selectable, selected, onToggle }: { p: any; selectable?: boolean; selected?: boolean; onToggle?: () => void }) {
  return (
    <article className={`pcard ${selected ? "sel" : ""}`}>
      <Link to={`/product/${p.id}`} className="pcard-img"><ProductImage p={p} /></Link>
      <div className="pcard-body">
        <Link to={`/product/${p.id}`} className="pname">{p.name}</Link>
        <div className="muted small vendor-line"><Icon name="shield" size={13} stroke={2} />{p.vendor_name}{p.vendor_city ? `, ${p.vendor_city}` : ""}</div>
        <div className="price">{p.price != null ? <>{inr(p.price)} <span className="muted small">/ {p.price_unit}</span></> : <span className="muted">Price on request</span>}</div>
        <div className="muted small">MOQ {count(p.moq)} · Stock {count(p.stock)}</div>
        {p.match?.differences?.map((d: string) => <div key={d} className="note warn">{d}</div>)}
        {p.match?.unknown?.length > 0 && <div className="note">Not listed: {p.match.unknown.join(", ")}</div>}
        {p.match?.notes?.map((d: string) => <div key={d} className="note">{d}</div>)}
        {selectable && (
          <label className="pick">
            <input type="checkbox" checked={!!selected} onChange={onToggle} /> Add to RFQ
          </label>
        )}
      </div>
    </article>
  );
}

export function RfqDialog({ products, defaultQty, defaultUnit, requirement, onClose }: { products: any[]; defaultQty?: number | null; defaultUnit?: string | null; requirement?: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [form, setForm] = useState<Record<string, string>>({ quantity: defaultQty ? String(defaultQty) : "", requirements: requirement ?? "", delivery_location: "", needed_by: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = (key: string) => ({ value: form[key], onChange: (e: any) => setForm({ ...form, [key]: e.target.value }) });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/rfqs", { body: { ...form, unit: defaultUnit ?? products[0]?.price_unit, productIds: products.map((p) => p.id) } });
      navigate("/rfqs");
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="modal-back" onClick={onClose}>
      <form className="modal" onSubmit={submit} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Request a quotation">
        <h2>Request a quotation</h2>
        <p className="muted small">Sent to {products.length} {products.length > 1 ? "vendors" : "vendor"}: {[...new Set(products.map((p) => p.vendor_name))].join(", ")}</p>
        <label>Quantity ({products[0]?.price_unit ?? "units"})<input type="number" min="1" step="any" required autoFocus {...field("quantity")} /></label>
        <label>Requirements<textarea rows={3} placeholder="Grade certificates, packing, testing" {...field("requirements")} /></label>
        <div className="row2">
          <label>Deliver to<input placeholder="City or pincode" {...field("delivery_location")} /></label>
          <label>Needed by<input type="date" {...field("needed_by")} /></label>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? "Sending" : "Send RFQ"}</button>
        </div>
      </form>
    </div>
  );
}

// Horizontal bar list: one series, one colour, value at the end of each row.
export function BarList({ rows, label }: { rows: { label: string; value: number; title?: string }[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="muted small">Nothing to show yet.</p>;
  return (
    <div className="bars" role="table" aria-label={label}>
      {rows.map((r) => (
        <div className="bar-row" role="row" key={r.label} title={r.title ?? `${r.label}: ${r.value}`}>
          <span className="bar-name" role="cell">{r.label}</span>
          <div className="bar-track" aria-hidden="true"><div className="bar-fill" style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <span className="bar-value" role="cell">{r.value}</span>
        </div>
      ))}
    </div>
  );
}
