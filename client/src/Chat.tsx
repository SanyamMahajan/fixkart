import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, count, inr, shrinkImage, useAuth } from "./api";
import { conversationsChanged } from "./Layout";
import { ProductCard, ProductImage, RfqDialog } from "./Cards";
import { Icon } from "./Icons";

const SPEC_NAMES: Record<string, string> = { thread_size: "Thread size", thread_pitch: "Pitch", length_mm: "Length (mm)", material: "Material", grade: "Grade", thread_type: "Thread", finish: "Finish", standard: "Standard", bearing_number: "Bearing no.", size_sqmm: "Size (sq mm)", cores: "Cores", voltage: "Voltage", wattage: "Power (W)", size_inch: "Size (inch)", size_dn: "Size (DN)", disc_mm: "Disc (mm)", range_mm: "Range (mm)", thickness_mm: "Thickness (mm)", capacity: "Capacity" };
export const specName = (k: string) => SPEC_NAMES[k] ?? k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function DraftCard({ payload, onAction, busy, latest }: { payload: any; onAction: (type: "submit" | "discard", id: string) => void; busy: boolean; latest: boolean }) {
  const p = payload.product;
  if (!p) return null;
  const isDraft = p.status === "draft" || p.status === "rejected";
  const missing = payload.missing?.length > 0;
  return (
    <div className="draft">
      <div className="draft-top">
        <div className="draft-img"><ProductImage p={p} /></div>
        <div>
          <div className="eyebrow"><Icon name="sparkle" size={13} />{isDraft ? "Draft listing" : p.status === "pending" ? "Awaiting approval" : "Listing"}</div>
          <h3>{p.name}</h3>
          <div className="muted small">{p.category_name ?? "Category needed"}</div>
        </div>
      </div>
      {p.description && <p className="draft-desc">{p.description}</p>}
      {Object.keys(p.specs ?? {}).length > 0 && (
        <table className="specs"><tbody>
          {Object.entries(p.specs).map(([k, v]) => <tr key={k}><th>{specName(k)}</th><td>{String(v)}</td></tr>)}
        </tbody></table>
      )}
      <div className="trio">
        <div className={p.price == null ? "needed" : ""}><span>Price</span>{p.price != null ? `${inr(p.price)} / ${p.price_unit}` : "Needed"}</div>
        <div className={p.stock == null ? "needed" : ""}><span>Stock</span>{p.stock != null ? count(p.stock) : "Needed"}</div>
        <div className={p.moq == null ? "needed" : ""}><span>MOQ</span>{p.moq != null ? count(p.moq) : "Needed"}</div>
      </div>
      {isDraft && latest && (
        <div className="actions start">
          <button className="btn primary" disabled={busy || missing} title={missing ? "Add the missing details first" : ""} onClick={() => onAction("submit", p.id)}>Approve and submit</button>
          <button className="btn" disabled={busy} onClick={() => onAction("discard", p.id)}>Discard</button>
        </div>
      )}
    </div>
  );
}

function CatalogueCard({ payload }: { payload: any }) {
  const [result, setResult] = useState("");
  const submitAll = async () => {
    const r = await api("/api/vendor/products/submit-complete", { method: "POST" });
    setResult(`${r.submitted} submitted for approval. ${r.remaining} still need details.`);
  };
  return (
    <div className="draft">
      <div className="eyebrow">Catalogue import</div>
      <ul className="cat-list">
        {payload.products.map((p: any) => (
          <li key={p.id}><span>{p.name}</span><span className="muted small">{p.price != null ? inr(p.price) : "No price"}</span></li>
        ))}
      </ul>
      {payload.total > payload.products.length && <div className="muted small">Showing {payload.products.length} of {payload.total}. All are in My products.</div>}
      {result ? <div className="note ok">{result}</div> : (
        <div className="actions start">
          {payload.complete > 0 && <button className="btn primary" onClick={submitAll}>Submit {payload.complete} complete</button>}
          <Link className="btn" to="/products">Review in My products</Link>
        </div>
      )}
    </div>
  );
}

function Results({ payload }: { payload: any }) {
  const [selected, setSelected] = useState<Record<string, any>>({});
  const [dialog, setDialog] = useState(false);
  const toggle = (p: any) => setSelected((s) => {
    const next = { ...s };
    if (next[p.id]) delete next[p.id]; else next[p.id] = p;
    return next;
  });
  const chosen = Object.values(selected);
  const req = payload.requirement;
  const summary = Object.values(req.specs ?? {}).join(", ");
  const grid = (items: any[]) => (
    <div className="pgrid">{items.map((p) => <ProductCard key={p.id} p={p} selectable selected={!!selected[p.id]} onToggle={() => toggle(p)} />)}</div>
  );
  return (
    <div className="results">
      {(req.productType || summary) && (
        <div className="req-chips">
          {req.productType && <span className="chip">{req.productType}</span>}
          {Object.entries(req.specs ?? {}).map(([k, v]) => <span className="chip" key={k}>{specName(k)}: {String(v)}</span>)}
          {req.quantity && <span className="chip strong">Qty {count(req.quantity)}</span>}
        </div>
      )}
      {payload.exact.length > 0 && <><div className="section-label">{Object.keys(req.specs ?? {}).length ? "Exact matches" : "Matching products"}</div>{grid(payload.exact)}</>}
      {payload.near.length > 0 && <><div className="section-label near">Close options, with differences marked</div>{grid(payload.near)}</>}
      {chosen.length > 0 && (
        <div className="rfq-bar">
          <span>{chosen.length} selected</span>
          <button className="btn primary" onClick={() => setDialog(true)}>Request quotes</button>
        </div>
      )}
      {dialog && <RfqDialog products={chosen} defaultQty={req.quantity} defaultUnit={req.unit} requirement={[req.productType, ...Object.entries(req.specs ?? {}).map(([k, v]) => `${specName(k)}: ${v}`)].filter(Boolean).join(", ")} onClose={() => setDialog(false)} />}
    </div>
  );
}

const SUGGESTIONS: Record<string, string[]> = {
  buyer: ["I need 10,000 M10 SS304 bolts, 50 mm length", "6205 ZZ bearings, 200 pieces", "4 core 2.5 sq mm armoured cable", "1 inch brass ball valve"],
  vendor: ["SS304 Hex Bolt, M10 x 50 mm, full thread, 5,000 pieces", "Brass Ball Valve 1 inch, price 540, MOQ 10, stock 900"],
};

export function Chat() {
  const { session } = useAuth();
  const role = session.user!.role;
  const { id } = useParams();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const skipLoad = useRef<string | null>(null);

  useEffect(() => {
    setError("");
    if (!id) { setMessages([]); return; }
    if (skipLoad.current === id) { skipLoad.current = null; return; }
    api(`/api/conversations/${id}`).then((d) => setMessages(d.messages)).catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      for (const f of Array.from(files)) form.append("files", await shrinkImage(f));
      const r = await api("/api/uploads", { form });
      setPending((p) => [...p, ...r.files]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const send = async (override?: string, action?: { type: "submit" | "discard"; productId: string }) => {
    const body = (override ?? text).trim();
    if ((!body && !pending.length && !action) || busy) return;
    const attachments = pending;
    setMessages((m) => [...m, { id: `local-${Date.now()}`, role: "user", body: action ? (action.type === "submit" ? "Approve and submit" : "Discard draft") : body, attachments }]);
    setText("");
    setPending([]);
    setBusy(true);
    setError("");
    try {
      const r = await api("/api/chat", { body: { conversationId: id, text: body, attachmentIds: attachments.map((a) => a.id), action } });
      setMessages((m) => [...m, r.message]);
      if (!id) {
        skipLoad.current = r.conversationId;
        navigate(`/c/${r.conversationId}`, { replace: true });
      }
      conversationsChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const empty = messages.length === 0 && !busy;
  const composer = (
    <div className="composer-wrap">
      {error && <div className="error" role="alert">{error}</div>}
      <div className="composer">
        {pending.length > 0 && (
          <div className="pending">
            {pending.map((a) => (
              <div className="att" key={a.id}>
                {a.url ? <img src={a.url} alt={a.name} /> : <span className="doc">{a.kind === "pdf" ? "PDF" : "XLS"}</span>}
                <button aria-label={`Remove ${a.name}`} onClick={() => setPending((p) => p.filter((x) => x.id !== a.id))}>×</button>
              </div>
            ))}
          </div>
        )}
        <div className="composer-row">
          <input ref={fileRef} type="file" hidden multiple accept={role === "vendor" ? "image/jpeg,image/png,image/webp,.pdf,.xlsx,.csv" : "image/jpeg,image/png,image/webp"} onChange={(e) => addFiles(e.target.files)} aria-label="Attach files" />
          <button className="icon-btn" aria-label="Attach a photo or file" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7-7l9-9a3.3 3.3 0 0 1 4.7 4.7l-9 9a1.7 1.7 0 0 1-2.4-2.4l8.3-8.3" /></svg>
          </button>
          <textarea
            rows={1}
            value={text}
            aria-label="Message"
            placeholder={uploading ? "Uploading" : role === "vendor" ? "Describe a product" : "Describe what you need"}
            onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`; }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          />
          <button className="send" aria-label="Send" disabled={busy || uploading || (!text.trim() && !pending.length)} onClick={() => send()}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
          </button>
        </div>
      </div>
      {!session.ai.enabled && <div className="ai-off">AI key not set. Text is parsed by rules, and photos and PDFs cannot be read.</div>}
    </div>
  );

  if (empty) {
    return (
      <div className="chat empty-state">
        <span className="hello"><b>Hi {session.user!.name.split(" ")[0]}</b>{role === "vendor" ? "Your AI listing assistant" : "Your AI sourcing assistant"}</span>
        <h1>{role === "vendor" ? "What would you like to list today?" : "What do you need today?"}</h1>
        <p className="muted">{role === "vendor" ? "Send a photo, a short note or a whole catalogue. FixKart writes the listing and asks only for what is missing." : "Type your requirement or send a photo of the part. FixKart finds exact matches from verified vendors."}</p>
        {composer}
        <div className="suggest">
          {SUGGESTIONS[role]?.map((s) => <button key={s} onClick={() => send(s)}><Icon name={role === "vendor" ? "sparkle" : "search"} size={14} stroke={2} />{s}</button>)}
        </div>
      </div>
    );
  }

  return (
    <div className="chat">
      <div className="thread">
        {messages.map((m, i) => (
          <div key={m.id} className={`msg ${m.role}`}>
            {m.role !== "user" && <div className="ai-avatar" aria-hidden="true">F</div>}
            <div className="msg-body">
              {m.attachments?.length > 0 && (
                <div className="msg-atts">
                  {m.attachments.map((a: any) => a.url ? <img key={a.id} src={a.url} alt={a.name} /> : <span key={a.id} className="file-chip">{a.name}</span>)}
                </div>
              )}
              {m.body && <div className="bubble">{m.body}</div>}
              {m.payload?.notice && <div className="note warn">{m.payload.notice} Used rule-based parsing instead.</div>}
              {m.payload?.type === "draft" && <DraftCard payload={m.payload} busy={busy} latest={i === messages.length - 1} onAction={(type, productId) => send("", { type, productId })} />}
              {m.payload?.type === "catalogue" && <CatalogueCard payload={m.payload} />}
              {m.payload?.type === "results" && <Results payload={m.payload} />}
            </div>
          </div>
        ))}
        {busy && <div className="msg assistant"><div className="ai-avatar" aria-hidden="true">F</div><div className="msg-body"><div className="typing" aria-label="Working"><i /><i /><i /></div></div></div>}
        <div ref={endRef} />
      </div>
      {composer}
    </div>
  );
}
