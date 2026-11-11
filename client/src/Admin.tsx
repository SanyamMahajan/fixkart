import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { api, count, inr, useLoad, when } from "./api";
import { BarList, StatusBadge } from "./Cards";
import { CountUp } from "./theme";
import { Icon } from "./Icons";

const ACTIVITY_ICON: Record<string, string> = { rfq: "file", quotation: "tag", product: "box", vendor: "store", user: "user", category: "grid", catalogue: "layers" };

function useAct(reload: () => void) {
  const [error, setError] = useState("");
  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      reload();
    } catch (e: any) {
      setError(e.message);
    }
  };
  return { act, error };
}

export function AdminOverview() {
  const stats = useLoad(() => api("/api/admin/stats"));
  const activity = useLoad(() => api("/api/admin/activity"));
  const cats = useLoad(() => api("/api/categories"));
  const insights = useLoad(() => api("/api/admin/insights"));
  const pipeline = ["open", "quoted", "accepted", "closed"].map((st) => ({ label: ({ open: "Waiting for quotes", quoted: "Quoted", accepted: "Accepted", closed: "Closed" } as Record<string, string>)[st], value: insights.data?.rfqStatus.find((r: any) => r.status === st)?.n ?? 0 })).filter((r) => r.value > 0 || r.label !== "Closed");
  const s = stats.data;
  const tiles: [string, number | undefined, string, string][] = [
    ["Vendors awaiting approval", s?.pendingVendors, "/admin/vendors", "store"],
    ["Products awaiting approval", s?.pendingProducts, "/admin/products", "box"],
    ["Open RFQs", s?.openRfqs, "/admin/rfqs", "file"],
    ["Live products", s?.published, "/admin/products", "grid"],
    ["Approved vendors", s?.vendors, "/admin/vendors", "shield"],
    ["Buyers", s?.buyers, "/admin/users", "users"],
    ["Total RFQs", s?.rfqs, "/admin/rfqs", "layers"],
    ["Quotations", s?.quotations, "/admin/rfqs", "tag"],
  ];
  const waiting = (s?.pendingVendors ?? 0) + (s?.pendingProducts ?? 0);
  const byCategory = [...(cats.data?.categories ?? [])].sort((a: any, b: any) => b.product_count - a.product_count);
  const max = Math.max(1, ...byCategory.map((c: any) => c.product_count));
  return (
    <div className="page wide">
      <div className="welcome">
        <h1>Marketplace overview</h1>
        <p>{s ? (waiting ? `${waiting} item${waiting === 1 ? "" : "s"} waiting for your approval.` : "Everything is reviewed. Nothing is waiting for approval.") : "Loading the latest numbers"}</p>
      </div>
      {stats.error && <div className="error">{stats.error}</div>}
      <div className="tiles">
        {tiles.map(([label, value, to, icon], i) => (
          <Link key={label} to={to} className={`tile ${i < 3 && value ? "attn" : ""}`}>
            <div className="tile-icon"><Icon name={icon} size={18} /></div>
            <b><CountUp value={value} /></b><span>{label}</span>
          </Link>
        ))}
      </div>
      <div className="grid2">
        <div>
          <h2>Live products by category</h2>
          <div className="panel">
            <div className="bars" role="table" aria-label="Live products by category">
              {byCategory.map((c: any) => (
                <div className="bar-row" role="row" key={c.id} title={`${c.name}: ${c.product_count} live product${c.product_count === 1 ? "" : "s"}`}>
                  <span className="bar-name" role="cell">{c.name}</span>
                  <div className="bar-track" aria-hidden="true"><div className="bar-fill" style={{ width: `${(c.product_count / max) * 100}%` }} /></div>
                  <span className="bar-value" role="cell">{c.product_count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div>
          <h2>Enquiry pipeline</h2>
          <div className="panel">
            <BarList label="RFQs by status" rows={pipeline} />
            <div className="muted small">Total value quoted: <b className="money" style={{ color: "var(--ink)" }}><CountUp value={insights.data?.quotedValue} format={(v) => inr(v)} /></b></div>
          </div>
          <h2>Recent activity</h2>
          <ActivityList events={activity.data?.events.slice(0, 5)} />
        </div>
      </div>
      <h2>Vendor leaderboard</h2>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Vendor</th><th>Live products</th><th>Enquiries</th><th>Quoted</th><th>Response rate</th></tr></thead>
        <tbody>
          {insights.data?.vendors.map((v: any) => (
            <tr key={v.name}>
              <td><b>{v.name}</b><div className="muted small">{v.city}</div></td>
              <td className="money">{v.products}</td>
              <td className="money">{v.rfqs}</td>
              <td className="money">{v.quotes}</td>
              <td className="money">{v.rfqs ? `${Math.round((v.quotes / v.rfqs) * 100)}%` : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

function ActivityList({ events }: { events?: any[] }) {
  return (
    <div className="list">
      {events?.length === 0 && <p className="muted">No activity yet.</p>}
      {events?.map((e) => (
        <div className="list-row" key={e.id}>
          <div className="row-icon"><Icon name={ACTIVITY_ICON[e.action.split(".")[0]] ?? "activity"} size={17} /></div>
          <div className="grow"><b>{e.action.replace(/[._]/g, " ").replace(/^\w/, (c: string) => c.toUpperCase()).replace(/\brfq\b/gi, "RFQ")}</b><div className="muted small">{e.detail}</div></div>
          <div className="muted small right">{e.actor_name}<br />{when(e.created_at)}</div>
        </div>
      ))}
    </div>
  );
}

export function AdminActivity() {
  const { data } = useLoad(() => api("/api/admin/activity"));
  return <div className="page wide"><h1>Activity</h1><ActivityList events={data?.events} /></div>;
}

export function AdminVendors() {
  const { data, error, reload } = useLoad(() => api("/api/admin/users"));
  const { act, error: actError } = useAct(reload);
  const vendors = (data?.users ?? []).filter((u: any) => u.role === "vendor").sort((a: any, b: any) => Number(b.vendor_status === "pending") - Number(a.vendor_status === "pending"));
  const set = (id: string, status: string) => act(() => api(`/api/admin/vendors/${id}`, { method: "PATCH", body: { status } }));
  return (
    <div className="page wide">
      <h1>Vendors</h1>
      {(error || actError) && <div className="error">{error || actError}</div>}
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Company</th><th>Contact</th><th>Products</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {vendors.map((v: any) => (
            <tr key={v.id}>
              <td><b>{v.company_name}</b></td>
              <td>{v.name}<div className="muted small">{v.email}</div></td>
              <td>{v.products}</td>
              <td><StatusBadge status={v.vendor_status} /></td>
              <td className="right nowrap">
                {v.vendor_status !== "approved" && <button className="btn small primary" onClick={() => set(v.id, "approved")}>Approve</button>}
                {v.vendor_status === "pending" && <button className="btn small" onClick={() => set(v.id, "rejected")}>Reject</button>}
                {v.vendor_status === "approved" && <button className="btn small" onClick={() => set(v.id, "suspended")}>Suspend</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

export function AdminUsers() {
  const { data, error, reload } = useLoad(() => api("/api/admin/users"));
  const { act, error: actError } = useAct(reload);
  const set = (id: string, status: string) => act(() => api(`/api/admin/users/${id}`, { method: "PATCH", body: { status } }));
  return (
    <div className="page wide">
      <h1>Users</h1>
      {(error || actError) && <div className="error">{error || actError}</div>}
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Name</th><th>Role</th><th>Joined</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {data?.users.map((u: any) => (
            <tr key={u.id}>
              <td><b>{u.name}</b><div className="muted small">{u.email}</div></td>
              <td>{u.role}</td>
              <td>{when(u.created_at)}</td>
              <td><StatusBadge status={u.status} /></td>
              <td className="right">
                {u.role !== "admin" && (u.status === "active"
                  ? <button className="btn small" onClick={() => set(u.id, "suspended")}>Suspend</button>
                  : <button className="btn small" onClick={() => set(u.id, "active")}>Reactivate</button>)}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

function AddProduct({ reload, categories }: { reload: () => void; categories: any[] }) {
  const users = useLoad(() => api("/api/admin/users"));
  const [form, setForm] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const { act, error } = useAct(() => { setForm({}); setOpen(false); reload(); });
  const field = (key: string) => ({ value: form[key] ?? "", onChange: (e: any) => setForm({ ...form, [key]: e.target.value }) });
  if (!open) return <button className="btn" onClick={() => setOpen(true)}>Add product</button>;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    act(() => api("/api/admin/products", { body: form }));
  };
  return (
    <form className="panel form" onSubmit={submit}>
      <h3>Add product</h3>
      <label>Vendor<select required {...field("vendor_id")}><option value="">Choose a vendor</option>{users.data?.users.filter((u: any) => u.role === "vendor").map((u: any) => <option key={u.id} value={u.id}>{u.company_name}</option>)}</select></label>
      <label>Product name<input required {...field("name")} /></label>
      <label>Specifications<input placeholder="SS304, M10 x 50 mm, full thread" {...field("specs")} /></label>
      <label>Category<select {...field("category_slug")}><option value="">Detect automatically</option>{categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}</select></label>
      <div className="row3">
        <label>Price (₹)<input type="number" min="0" step="any" {...field("price")} /></label>
        <label>Stock<input type="number" min="0" step="any" {...field("stock")} /></label>
        <label>MOQ<input type="number" min="0" step="any" {...field("moq")} /></label>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="actions start"><button className="btn primary">Add for review</button><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

export function AdminProducts() {
  const [status, setStatus] = useState("pending");
  const { data, error, reload } = useLoad(() => api(`/api/admin/products?status=${status}`), [status]);
  const cats = useLoad(() => api("/api/admin/categories"));
  const { act, error: actError } = useAct(reload);
  const set = (id: string, action: string, note?: string) => act(() => api(`/api/admin/products/${id}`, { method: "PATCH", body: { action, note } }));
  return (
    <div className="page wide">
      <h1>Products</h1>
      <div className="segmented inline">
        {["pending", "published", "rejected"].map((s) => <button key={s} className={status === s ? "on" : ""} onClick={() => setStatus(s)}>{s === "pending" ? "Awaiting approval" : s === "published" ? "Live" : "Rejected"}</button>)}
      </div>
      <AddProduct reload={reload} categories={cats.data?.categories ?? []} />
      {(error || actError) && <div className="error" role="alert">{error || actError}</div>}
      {data?.products.length === 0 && <p className="muted">Nothing here.</p>}
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Product</th><th>Vendor</th><th>Price</th><th>Stock / MOQ</th><th></th></tr></thead>
        <tbody>
          {data?.products.map((p: any) => (
            <tr key={p.id}>
              <td><Link className="pname" to={`/product/${p.id}`}>{p.name}</Link><div className="muted small">{p.category_name ?? "No category"}{p.ai_source === "claude" ? " · AI generated" : ""}</div></td>
              <td>{p.vendor_name}{p.vendor_status !== "approved" && <div><StatusBadge status="pending" /></div>}</td>
              <td className="nowrap">{inr(p.price)}</td>
              <td className="nowrap">{count(p.stock)} / {count(p.moq)}</td>
              <td className="right nowrap">
                {p.status === "pending" && <>
                  <button className="btn small primary" onClick={() => set(p.id, "approve")}>Approve</button>
                  <button className="btn small" onClick={() => { const note = prompt("Reason for rejection, shown to the vendor"); if (note !== null) set(p.id, "reject", note); }}>Reject</button>
                </>}
                {p.status === "published" && <button className="btn small" onClick={() => set(p.id, "unpublish")}>Unpublish</button>}
                {p.status === "rejected" && <button className="btn small" onClick={() => set(p.id, "approve")}>Approve</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

export function AdminCategories() {
  const { data, error, reload } = useLoad(() => api("/api/admin/categories"));
  const { act, error: actError } = useAct(reload);
  const [name, setName] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    act(async () => { await api("/api/admin/categories", { body: { name } }); setName(""); });
  };
  const patch = (id: string, body: object) => act(() => api(`/api/admin/categories/${id}`, { method: "PATCH", body }));
  return (
    <div className="page wide">
      <h1>Categories</h1>
      <form className="msg-form" onSubmit={add}>
        <input aria-label="New category name" placeholder="New category name" value={name} required onChange={(e) => setName(e.target.value)} />
        <button className="btn primary">Add category</button>
      </form>
      {(error || actError) && <div className="error" role="alert">{error || actError}</div>}
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Name</th><th>Products</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {data?.categories.map((c: any) => (
            <tr key={c.id}>
              <td><b>{c.name}</b></td>
              <td>{c.product_count}</td>
              <td>{c.active ? "Active" : "Hidden"}</td>
              <td className="right nowrap">
                <button className="btn small" onClick={() => { const n = prompt("Rename category", c.name); if (n) patch(c.id, { name: n }); }}>Rename</button>
                <button className="btn small" onClick={() => patch(c.id, { active: !c.active })}>{c.active ? "Hide" : "Show"}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

export function AdminRfqs() {
  const { data, error } = useLoad(() => api("/api/admin/rfqs"));
  return (
    <div className="page wide">
      <h1>Enquiries and quotations</h1>
      {error && <div className="error">{error}</div>}
      {data?.rfqs.length === 0 && <p className="muted">No enquiries yet.</p>}
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Product</th><th>Buyer</th><th>Vendor</th><th>Quantity</th><th>Quotes</th><th>Status</th></tr></thead>
        <tbody>
          {data?.rfqs.map((r: any) => (
            <tr key={r.id}>
              <td><Link className="pname" to={`/rfqs/${r.id}`}>{r.product_name}</Link><div className="muted small">{when(r.created_at)}</div></td>
              <td>{r.buyer_name}</td>
              <td>{r.vendor_name}</td>
              <td className="nowrap">{count(r.quantity)} {r.unit}</td>
              <td>{r.quote_count}</td>
              <td><StatusBadge status={r.status} /></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}
