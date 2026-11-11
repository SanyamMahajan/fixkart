import { useEffect, useState } from "react";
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
        {user.role !== "admin" && <Link className="new-chat" to="/"><Icon name="plus" size={17} stroke={2.2} />New chat</Link>}
        <nav>
          {NAV[user.role].map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === "/admin"} className="nav-item"><Icon name={icon} size={17} />{label}</NavLink>
          ))}
        </nav>
        {user.role !== "admin" ? (
          <div className="history">
            {conversations.length > 0 && <div className="side-label">Recent chats</div>}
            {conversations.map((c) => <NavLink key={c.id} to={`/c/${c.id}`} className="history-item" title={c.title}>{c.title}</NavLink>)}
          </div>
        ) : <div className="history" />}
        <div className="side-foot">
          <div className="avatar">{initials(user.name)}</div>
          <div className="grow">
            <div className="who">{user.name}</div>
            <div className="role">{subtitle}</div>
          </div>
          <ThemeToggle />
          <button className="link-btn" onClick={logout} aria-label="Sign out" title="Sign out"><Icon name="logout" size={18} /></button>
        </div>
      </aside>
      <main className="main"><div className="route" key={location.pathname}><Outlet /></div></main>
    </div>
  );
}

// Navigation for visitors who are not signed in.
export function SiteNav({ dark = false }: { dark?: boolean }) {
  const [scrolled, setScrolled] = useState(!dark);
  useEffect(() => {
    if (!dark) return;
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [dark]);
  return (
    <header className={`site-nav ${dark ? "landing" : ""} ${scrolled ? "solid" : "dark"}`}>
      <Link to="/"><Logo /></Link>
      <nav className="site-links">
        <a href="/#how">How it works</a>
        <a href="/#categories">Categories</a>
        <a href="/#vendors">For vendors</a>
      </nav>
      <div className="site-actions">
        <ThemeToggle />
        <Link className="btn" to="/login">Sign in</Link>
        <Link className="btn primary" to="/register">Get started</Link>
      </div>
    </header>
  );
}

export function PublicShell() {
  return (
    <div className="site">
      <SiteNav />
      <div className="public-main"><Outlet /></div>
    </div>
  );
}
