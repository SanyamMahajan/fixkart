import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, count, inr, useAuth, useLoad, when } from "./api";
import { BarList, ProductImage, StatusBadge } from "./Cards";
import { Icon } from "./Icons";
import { CountUp } from "./theme";

function ProductRow({ p, reload }: { p: any; reload: () => void }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: p.name, price: p.price ?? "", stock: p.stock ?? "", moq: p.moq ?? "" });
  const [error, setError] = useState("");
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: any) => setForm({ ...form, [key]: e.target.value }) });

  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      setEditing(false);
      reload();
    } catch (e: any) {
      setError(e.message);
    }
  };
  const canSubmit = p.status === "draft" || p.status === "rejected";

  return (
    <div className="panel vrow">
      <div className="vrow-main">
        <div className="vthumb"><ProductImage p={p} /></div>
        <div className="grow">
          <Link to={`/product/${p.id}`} className="pname">{p.name}</Link>
          <div className="muted small">{p.category_name ?? "No category"} · ₹{p.price ?? "?"} · Stock {p.stock ?? "?"} · MOQ {p.moq ?? "?"}</div>
          {p.review_note && <div className="note warn">{p.review_note}</div>}
          {canSubmit && p.missing.length > 0 && <div className="note">Still needed: {p.missing.join(" ")}</div>}
        </div>
        <StatusBadge status={p.status} />
      </div>
      {editing && (
        <div className="edit-grid">
          <label className="span2">Name<input {...field("name")} /></label>
          <label>Price (₹)<input type="number" min="0" step="any" {...field("price")} /></label>
          <label>Stock<input type="number" min="0" step="any" {...field("stock")} /></label>
          <label>MOQ<input type="number" min="0" step="any" {...field("moq")} /></label>
        </div>
      )}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="actions start">
        {editing ? (
          <>
            <button className="btn primary" onClick={() => run(() => api(`/api/vendor/products/${p.id}`, { method: "PATCH", body: form }))}>Save</button>
            <button className="btn" onClick={() => setEditing(false)}>Cancel</button>
          </>
        ) : (
          <>
            {canSubmit && <button className="btn primary" disabled={p.missing.length > 0} onClick={() => run(() => api(`/api/vendor/products/${p.id}/submit`, { method: "POST" }))}>Submit for approval</button>}
            <button className="btn" onClick={() => setEditing(true)}>Edit</button>
            <button className="btn" onClick={() => { if (confirm(`Remove "${p.name}" from your listings?`)) run(() => api(`/api/vendor/products/${p.id}`, { method: "DELETE" })); }}>Remove</button>
          </>
        )}
      </div>
    </div>
  );
}

export function VendorProducts() {
  const { session } = useAuth();
  const { data, error, reload } = useLoad(() => api("/api/vendor/products"));
  const [message, setMessage] = useState("");
  const ready = data?.products.filter((p: any) => p.status === "draft" && p.missing.length === 0).length ?? 0;
  const submitAll = async () => {
    const r = await api("/api/vendor/products/submit-complete", { method: "POST" });
    setMessage(`${r.submitted} submitted for approval.`);
    reload();
  };
  return (
    <div className="page">
      <div className="head-row">
        <h1>My products</h1>
        <Link className="btn primary" to="/">Add through chat</Link>
      </div>
      {session.vendor?.status !== "approved" && <div className="note warn">Your business profile is awaiting FixKart approval. Listings go live once it is approved.</div>}
      {error && <div className="error">{error}</div>}
      {message && <div className="note ok">{message}</div>}
      {ready > 0 && <button className="btn" onClick={submitAll}>Submit {ready} complete drafts</button>}
      {data?.products.length === 0 && <p className="muted">No products yet. Send a photo or description in chat to create your first listing.</p>}
      {data?.products.map((p: any) => <ProductRow key={p.id + p.status + p.price} p={p} reload={reload} />)}
    </div>
  );
}

export function VendorProfile() {
  const { refresh } = useAuth();
  const [form, setForm] = useState<Record<string, string>>({});
  const [status, setStatus] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    api("/api/vendor/profile").then((d) => { setForm(d.profile); setStatus(d.profile.status); });
  }, []);
  const field = (key: string) => ({ value: form[key] ?? "", onChange: (e: any) => setForm({ ...form, [key]: e.target.value }) });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api("/api/vendor/profile", { method: "PUT", body: form });
      await refresh();
      setSaved("Profile saved.");
    } catch (err: any) {
      setError(err.message);
    }
  };
  return (
    <div className="page">
      <div className="head-row"><h1>Business profile</h1>{status && <StatusBadge status={status} />}</div>
      <form className="panel form" onSubmit={save}>
        <label>Company name<input required {...field("company_name")} /></label>
        <label>GST number<input {...field("gst_number")} /></label>
        <div className="row2">
          <label>City<input {...field("city")} /></label>
          <label>State<input {...field("state")} /></label>
        </div>
        <label>Address<input {...field("address")} /></label>
        <label>About your business<textarea rows={4} {...field("about")} /></label>
        {error && <div className="error" role="alert">{error}</div>}
        {saved && <div className="note ok">{saved}</div>}
        <button className="btn primary">Save profile</button>
      </form>
    </div>
  );
}

const RFQ_LABEL: Record<string, string> = { open: "Waiting for your quote", quoted: "Quoted", accepted: "Won", closed: "Closed" };
const LISTING_LABEL: Record<string, string> = { published: "Live", pending: "Awaiting approval", draft: "Draft", rejected: "Rejected" };

export function VendorDashboard() {
  const { session } = useAuth();
  const { data } = useLoad(() => api("/api/vendor/stats"));
  const n = (rows: any[] | undefined, status: string) => rows?.find((r) => r.status === status)?.n ?? 0;
  const live = n(data?.listings, "published");
  const received = (data?.rfqs ?? []).reduce((a: number, r: any) => a + r.n, 0);
  const waiting = n(data?.rfqs, "open");
  const won = n(data?.rfqs, "accepted");
  const decided = won + n(data?.rfqs, "quoted");
  const first = session.user!.name.split(" ")[0];
  return (
    <div className="page wide">
      <div className="welcome">
        <div className="head-row" style={{ flexWrap: "wrap" }}>
          <div>
            <h1>Welcome back, {first}</h1>
            <p>{session.vendor?.company_name}{waiting ? ` · ${waiting} enquir${waiting === 1 ? "y is" : "ies are"} waiting for your quotation` : " · You are up to date with enquiries"}</p>
          </div>
          <Link className="btn primary" to="/"><Icon name="plus" size={16} stroke={2.2} />Add a product</Link>
        </div>
      </div>
      <div className="dash-grid">
        <Link className="tile" to="/products"><div className="tile-icon"><Icon name="box" size={18} /></div><b><CountUp value={data ? live : null} /></b><span>Live listings</span></Link>
        <Link className={`tile ${waiting ? "attn" : ""}`} to="/rfqs"><div className="tile-icon"><Icon name="inbox" size={18} /></div><b><CountUp value={data ? received : null} /></b><span>Enquiries received{waiting ? `, ${waiting} waiting` : ""}</span></Link>
        <div className="tile"><div className="tile-icon"><Icon name="tag" size={18} /></div><b className="money"><CountUp value={data ? data.value.quoted : null} format={(v) => inr(v)} /></b><span>Total value quoted</span></div>
        <div className="tile"><div className="tile-icon"><Icon name="check" size={18} /></div><b className="money"><CountUp value={data ? data.value.won : null} format={(v) => inr(v)} /></b><span>Won{decided ? `, ${won} of ${decided} quotes accepted` : ""}</span></div>
      </div>
      <div className="grid2">
        <div>
          <h2>Enquiries by status</h2>
          <div className="panel"><BarList label="Enquiries by status" rows={(data?.rfqs ?? []).map((r: any) => ({ label: RFQ_LABEL[r.status] ?? r.status, value: r.n }))} /></div>
          <h2>Your listings</h2>
          <div className="panel"><BarList label="Listings by status" rows={(data?.listings ?? []).map((r: any) => ({ label: LISTING_LABEL[r.status] ?? r.status, value: r.n }))} /></div>
        </div>
        <div>
          <h2>Latest enquiries</h2>
          <div className="list">
            {data?.recent.length === 0 && <p className="muted">Enquiries from buyers will appear here.</p>}
            {data?.recent.map((r: any) => (
              <Link className="list-row" key={r.id} to={`/rfqs/${r.id}`}>
                <div className="row-icon"><Icon name="file" size={17} /></div>
                <div className="grow"><b>{r.product_name}</b><div className="muted small">{count(r.quantity)} {r.unit} · {r.buyer_name} · {when(r.created_at)}</div></div>
                <StatusBadge status={r.status} />
              </Link>
            ))}
          </div>
          <h2>Most enquired products</h2>
          <div className="panel">
            <BarList label="Enquiries per product" rows={(data?.top ?? []).map((t: any) => ({ label: t.name, value: t.enquiries }))} />
          </div>
        </div>
      </div>
    </div>
  );
}
