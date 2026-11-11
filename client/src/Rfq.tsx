import { FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, count, inr, useAuth, useLoad, when } from "./api";
import { StatusBadge } from "./Cards";
import { Icon } from "./Icons";

// Buyer view: RFQs sent together are grouped, so their quotations can be compared side by side.
function CompareGroup({ rfqs }: { rfqs: any[] }) {
  const navigate = useNavigate();
  const head = rfqs[0];
  const priced = rfqs.filter((r) => r.quote_price != null);
  const prices = priced.map((r) => Number(r.quote_price));
  const best = prices.length ? Math.min(...prices) : null;
  const worst = prices.length ? Math.max(...prices) : null;
  const fastest = priced.length ? Math.min(...priced.map((r) => r.quote_lead)) : null;
  const saving = best != null && worst != null && priced.length > 1 ? Math.round((worst - best) * Number(head.quantity)) : 0;
  const sorted = [...rfqs].sort((a, b) => (a.quote_price == null ? 1 : 0) - (b.quote_price == null ? 1 : 0) || Number(a.quote_price) - Number(b.quote_price));
  return (
    <div className="compare">
      <div className="compare-head">
        <div>
          <b>{head.product_name}</b>
          <div className="muted small">{count(head.quantity)} {head.unit}{head.delivery_location ? ` · to ${head.delivery_location}` : ""} · sent {when(head.created_at)} to {rfqs.length} vendor{rfqs.length === 1 ? "" : "s"}</div>
        </div>
        <div className="right">
          <div className="small"><b>{priced.length}</b> of {rfqs.length} quoted</div>
          {saving > 0 && <div className="saving">Best quote saves {inr(saving)}</div>}
        </div>
      </div>
      <div className="table-wrap" style={{ border: 0, borderRadius: 0, boxShadow: "none" }}>
        <table className="data">
          <thead><tr><th>Vendor</th><th>Unit price</th><th>Total</th><th>Lead time</th><th>Status</th></tr></thead>
          <tbody>
            {sorted.map((r) => {
              const isBest = r.quote_price != null && Number(r.quote_price) === best && priced.length > 1;
              return (
                <tr key={r.id} className={isBest ? "best" : ""} style={{ cursor: "pointer" }} onClick={() => navigate(`/rfqs/${r.id}`)}>
                  <td><Link to={`/rfqs/${r.id}`} onClick={(e) => e.stopPropagation()}><b>{r.vendor_name}</b></Link><div className="muted small">{r.vendor_city}</div></td>
                  <td className="money">{r.quote_price != null ? <>{inr(Number(r.quote_price))}{isBest && <span className="best-tag"><Icon name="check" size={11} stroke={3} />Best price</span>}</> : <span className="muted">Awaiting</span>}</td>
                  <td className="money">{r.quote_price != null ? inr(Number(r.quote_price) * Number(r.quantity)) : "–"}</td>
                  <td>{r.quote_lead != null ? <>{r.quote_lead} days{r.quote_lead === fastest && priced.length > 1 && <span className="best-tag"><Icon name="clock" size={11} stroke={2.6} />Fastest</span>}</> : "–"}</td>
                  <td><StatusBadge status={r.status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RfqList() {
  const { session } = useAuth();
  const isVendor = session.user!.role === "vendor";
  const { data, error } = useLoad(() => api("/api/rfqs"));
  if (!isVendor) {
    const groups: any[][] = [];
    const byKey = new Map<string, any[]>();
    for (const r of data?.rfqs ?? []) {
      const key = r.batch_id ?? r.id;
      if (!byKey.has(key)) { byKey.set(key, []); groups.push(byKey.get(key)!); }
      byKey.get(key)!.push(r);
    }
    return (
      <div className="page wide">
        <h1>My RFQs and quotations</h1>
        <p className="page-sub">Each request you sent, with every vendor's quotation side by side. The best price is highlighted.</p>
        {error && <div className="error">{error}</div>}
        {data?.rfqs.length === 0 && <p className="muted">Your requests for quotation will appear here. Search in chat, select products and choose Request quotes.</p>}
        {groups.map((g) => <CompareGroup key={g[0].batch_id ?? g[0].id} rfqs={g} />)}
      </div>
    );
  }
  return (
    <div className="page">
      <h1>{isVendor ? "RFQ inbox" : "My RFQs"}</h1>
      {error && <div className="error">{error}</div>}
      {data?.rfqs.length === 0 && <p className="muted">{isVendor ? "Enquiries from buyers will appear here." : "Your requests for quotation will appear here."}</p>}
      <div className="list">
        {data?.rfqs.map((r: any) => (
          <Link className="list-row" key={r.id} to={`/rfqs/${r.id}`}>
            <div className="row-icon"><Icon name="file" size={17} /></div>
            <div className="grow">
              <b>{r.product_name}</b>
              <div className="muted small">{count(r.quantity)} {r.unit} · {isVendor ? r.buyer_name : r.vendor_name} · {when(r.created_at)}</div>
            </div>
            <StatusBadge status={r.status} />
          </Link>
        ))}
      </div>
    </div>
  );
}

export function RfqDetail() {
  const { id } = useParams();
  const { session } = useAuth();
  const user = session.user!;
  const { data, error, reload } = useLoad(() => api(`/api/rfqs/${id}`), [id]);
  const [quote, setQuote] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  if (error) return <div className="page"><div className="error">{error}</div></div>;
  if (!data) return <div className="page muted">Loading</div>;
  const { rfq, quotations, messages } = data;
  const isVendor = user.role === "vendor";
  const isOpen = rfq.status === "open" || rfq.status === "quoted";
  const field = (key: string) => ({ value: quote[key] ?? "", onChange: (e: any) => setQuote({ ...quote, [key]: e.target.value }) });

  const submitQuote = async (e: FormEvent) => {
    e.preventDefault();
    setFormError("");
    try {
      await api(`/api/rfqs/${id}/quotations`, { body: quote });
      setQuote({});
      reload();
    } catch (err: any) {
      setFormError(err.message);
    }
  };
  const sendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    await api(`/api/rfqs/${id}/messages`, { body: { body: message } });
    setMessage("");
    reload();
  };
  const accept = async () => {
    await api(`/api/rfqs/${id}/accept`, { method: "POST" });
    reload();
  };

  return (
    <div className="page">
      <Link className="muted small" to="/rfqs">Back to RFQs</Link>
      <div className="head-row"><h1>{rfq.product_name}</h1><StatusBadge status={rfq.status} /></div>
      <div className="panel">
        <table className="specs"><tbody>
          <tr><th>Quantity</th><td>{count(rfq.quantity)} {rfq.unit}</td></tr>
          <tr><th>{isVendor ? "Buyer" : "Vendor"}</th><td>{isVendor ? rfq.buyer_name : rfq.vendor_name}</td></tr>
          {rfq.requirements && <tr><th>Requirements</th><td>{rfq.requirements}</td></tr>}
          {rfq.delivery_location && <tr><th>Deliver to</th><td>{rfq.delivery_location}</td></tr>}
          {rfq.needed_by && <tr><th>Needed by</th><td>{when(rfq.needed_by)}</td></tr>}
          <tr><th>Received</th><td>{when(rfq.created_at)}</td></tr>
        </tbody></table>
        {rfq.product_id && <Link className="small" to={`/product/${rfq.product_id}`}>View product</Link>}
      </div>

      <h2>Quotations</h2>
      {quotations.length === 0 && <p className="muted">{isVendor ? "You have not quoted yet." : "Waiting for the vendor's quotation."}</p>}
      {quotations.map((qu: any) => (
        <div className="panel quote" key={qu.id}>
          <div className="quote-total">{inr(qu.total)}<span className="muted small"> total, {inr(qu.unit_price)} / {rfq.unit}</span></div>
          <div className="muted small">Lead time {qu.lead_time_days} days{qu.valid_until ? ` · Valid until ${when(qu.valid_until)}` : ""}</div>
          {qu.terms && <p>{qu.terms}</p>}
        </div>
      ))}
      {user.role === "buyer" && rfq.status === "quoted" && <button className="btn primary" onClick={accept}>Accept quotation</button>}

      {isVendor && isOpen && (
        <form className="panel" onSubmit={submitQuote}>
          <h3>{quotations.length ? "Send a revised quotation" : "Submit a quotation"}</h3>
          <div className="row2">
            <label>Unit price (₹)<input type="number" min="0.01" step="any" required {...field("unit_price")} /></label>
            <label>Lead time (days)<input type="number" min="0" step="1" required {...field("lead_time_days")} /></label>
          </div>
          <label>Valid until<input type="date" {...field("valid_until")} /></label>
          <label>Terms<textarea rows={2} placeholder="Payment, freight, taxes" {...field("terms")} /></label>
          {quote.unit_price && <div className="muted small">Total for {count(rfq.quantity)} {rfq.unit}: {inr(Number(quote.unit_price) * Number(rfq.quantity))}</div>}
          {formError && <div className="error" role="alert">{formError}</div>}
          <button className="btn primary">Send quotation</button>
        </form>
      )}

      <h2>Messages</h2>
      <div className="thread-mini">
        {messages.length === 0 && <p className="muted small">No messages yet.</p>}
        {messages.map((m: any) => (
          <div key={m.id} className={`mini ${m.sender_id === user.id ? "mine" : ""}`}>
            <div className="muted small">{m.sender_name}</div>
            <div>{m.body}</div>
          </div>
        ))}
      </div>
      {user.role !== "admin" && (
        <form className="msg-form" onSubmit={sendMessage}>
          <input aria-label="Write a message" placeholder="Write a message" value={message} onChange={(e) => setMessage(e.target.value)} />
          <button className="btn">Send</button>
        </form>
      )}
    </div>
  );
}
