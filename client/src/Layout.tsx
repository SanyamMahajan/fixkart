import { FormEvent, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api, useAuth } from "./api";
import { Icon, initials } from "./Icons";
import { ThemeToggle } from "./theme";

export const conversationsChanged = () => window.dispatchEvent(new Event("fk:conversations"));

export function Logo({ large = false }: { large?: boolean }) {
  return (
    <span className={`logo ${large ? "lg" : ""}`} role="img" aria-label="FixKart">FIXKART</span>
  );
}

const NAV: Record<string, [string, string, string][]> = {
  buyer: [["/browse", "Browse products", "grid"], ["/rfqs", "My RFQs and quotes", "file"]],
  vendor: [["/dashboard", "Dashboard", "dashboard"], ["/products", "My products", "box"], ["/rfqs", "RFQ inbox", "inbox"], ["/profile", "Business profile", "building"]],
  admin: [["/admin", "Overview", "dashboard"], ["/admin/vendors", "Vendors", "store"], ["/admin/products", "Products", "box"], ["/admin/categories", "Categories", "tag"], ["/admin/rfqs", "Enquiries and quotes", "file"], ["/admin/users", "Users", "users"], ["/admin/activity", "Activity", "activity"]],
};

export function Layout() {
  const { session, refresh } = useAuth();
  const user = session.user!;
  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState<any[]>([]);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (user.role === "admin") return;
    const load = () => api("/api/conversations").then((d) => setConversations(d.conversations)).catch(() => {});
    load();
    window.addEventListener("fk:conversations", load);
    return () => window.removeEventListener("fk:conversations", load);
  }, [user.role]);

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" });
    await refresh();
    navigate("/");
  };

  const subtitle = session.vendor?.company_name ?? user.role[0].toUpperCase() + user.role.slice(1);

  return (
    <div className="shell">
      <header className="topbar">
        <button className="icon-btn" aria-label="Open menu" onClick={() => setOpen(true)}><Icon name="menu" size={22} /></button>
        <Link to="/"><Logo /></Link>
        {user.role !== "admin" ? <Link className="icon-btn" to="/" aria-label="New chat"><Icon name="plus" size={22} /></Link> : <span style={{ width: 38 }} />}
      </header>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <Link to="/" className="side-logo"><Logo /></Link>
        {user.role !== "admin" && <Link className="new-chat" to="/">{user.role === "vendor" ? "+ Add a product" : "+ New enquiry"}</Link>}
        <nav>
          {NAV[user.role].map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === "/admin"} className="nav-item"><Icon name={icon} size={17} />{label}</NavLink>
          ))}
        </nav>
        {user.role !== "admin" ? (
          <div className="history">
            {conversations.length > 0 && <div className="side-label">{user.role === "vendor" ? "Recent listings" : "Recent enquiries"}</div>}
            {conversations.map((c) => <NavLink key={c.id} to={`/c/${c.id}`} className="history-item" title={c.title}>{c.title}</NavLink>)}
          </div>
        ) : <div className="history" />}
        <div className="side-foot">
          <div className="avatar">{initials(user.name)}</div>
          <div className="grow">
            <div className="who">{user.name}</div>
            <div className="role">{subtitle}</div>
          </div>
          <button className="link-btn" onClick={logout}>Sign out</button>
        </div>
        <div><ThemeToggle /></div>
      </aside>
      <main className="main"><div className="route" key={location.pathname}><Outlet /></div></main>
    </div>
  );
}

// Header for visitors: logo, product search, account links.
export function SiteHeader({ onSearch, initial = "" }: { onSearch?: (q: string) => void; initial?: string }) {
  const navigate = useNavigate();
  const [q, setQ] = useState(initial);
  useEffect(() => setQ(initial), [initial]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = q.trim();
    if (!text) return;
    if (onSearch) onSearch(text);
    else navigate(`/?q=${encodeURIComponent(text)}`);
  };
  return (
    <header className="site-head">
      <div className="site-head-inner">
        <Link to="/"><Logo /></Link>
        <form className="head-search" onSubmit={submit} role="search">
          <input aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search bolts, bearings, valves, cable…" />
          <button>Search</button>
        </form>
        <nav className="head-links">
          <ThemeToggle />
          <Link to="/login">Sign in</Link>
          <Link className="btn primary" to="/register">Register</Link>
        </nav>
      </div>
    </header>
  );
}

// Row of category links under the header.
export function CategoryBar({ categories, active, onPick }: { categories: any[]; active?: string; onPick?: (c: any) => void }) {
  return (
    <div className="cat-bar">
      <div className="cat-bar-inner">
        {categories.map((c) => onPick
          ? <button key={c.id} className={active === c.slug ? "on" : ""} onClick={() => onPick(c)}>{shortCategory(c.slug, c.name)}</button>
          : <Link key={c.id} to={`/?category=${c.slug}`}>{shortCategory(c.slug, c.name)}</Link>)}
      </div>
    </div>
  );
}

// Short labels for the category bar, keyed by category slug.
const SHORT: Record<string, string> = { fasteners: "Fasteners", tools: "Tools", adhesives: "Adhesives & Lubricants", metals: "Steel & Aluminium", electrical: "Electrical", safety: "Safety", measuring: "Measuring", "bearings-pipes": "Bearings & Valves", machinery: "Machinery Parts", consumables: "Consumables" };
export const shortCategory = (slug: string, name: string) => SHORT[slug] ?? name;

export function SiteFooter() {
  return (
    <footer className="site-foot">
      <div className="foot-inner">
        <Logo />
        <nav>
          <Link to="/register">Register as a buyer</Link>
          <Link to="/register">Sell on FixKart</Link>
          <Link to="/login">Sign in</Link>
        </nav>
        <span>© {new Date().getFullYear()} FixKart</span>
      </div>
    </footer>
  );
}

export function PublicShell() {
  return (
    <div className="site">
      <SiteHeader />
      <div className="public-main"><Outlet /></div>
      <SiteFooter />
    </div>
  );
}
