import { FormEvent, ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useAuth } from "./api";
import { Logo } from "./Layout";
import { Icon } from "./Icons";
import { ThemeToggle } from "./theme";

// Sample accounts from the seed data, so evaluators can explore each role in one click.
// Remove this block before a public launch.
const DEMO = [
  { role: "Buyer", email: "buyer@demo.test", icon: "search" },
  { role: "Vendor", email: "vendor@demo.test", icon: "store" },
  { role: "Admin", email: "admin@demo.test", icon: "dashboard" },
];
const DEMO_PASSWORD = "demo1234";

function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-side">
        <Link to="/"><Logo large /></Link>
        <div>
          <h2>The fastest way to buy and sell industrial hardware.</h2>
          <p>One chat for sourcing, listing and quotations, with exact specification matching.</p>
          <ul className="ticks">
            <li><Icon name="check" size={18} stroke={2.4} />Describe a need in plain words or with a photo</li>
            <li><Icon name="check" size={18} stroke={2.4} />Exact matches from verified vendors, differences marked</li>
            <li><Icon name="check" size={18} stroke={2.4} />One RFQ to several vendors, quotes in one inbox</li>
            <li><Icon name="check" size={18} stroke={2.4} />Vendors list products by sending one message</li>
          </ul>
        </div>
        <div className="muted small" style={{ color: "rgba(226,232,240,.5)" }}>© {new Date().getFullYear()} FixKart</div>
      </aside>
      <div className="auth-main"><div className="auth-corner"><ThemeToggle /></div>{children}</div>
    </div>
  );
}

export function Login() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const signIn = async (e: string, p: string) => {
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/login", { body: { email: e, password: p } });
      await refresh();
      navigate("/");
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    signIn(email, password);
  };
  const demo = (address: string) => {
    setEmail(address);
    setPassword(DEMO_PASSWORD);
    signIn(address, DEMO_PASSWORD);
  };

  return (
    <AuthFrame>
      <form className="auth-card" onSubmit={submit}>
        <h1>Welcome back</h1>
        <p className="muted">Sign in to continue to FixKart.</p>
        <div className="demo-box">
          <div className="small" style={{ fontWeight: 650 }}>Explore with a demo account</div>
          <div className="demo-row">
            {DEMO.map((d) => (
              <button key={d.role} type="button" disabled={busy} onClick={() => demo(d.email)}>
                <Icon name={d.icon} size={18} />{d.role}
              </button>
            ))}
          </div>
        </div>
        <div className="divider">or sign in with email</div>
        <label>Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
        <p className="muted center">New to FixKart? <Link to="/register">Create an account</Link></p>
      </form>
    </AuthFrame>
  );
}

export function Register() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState<"buyer" | "vendor">("buyer");
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = (key: string) => ({ value: form[key] ?? "", onChange: (e: any) => setForm({ ...form, [key]: e.target.value }) });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/register", { body: { ...form, role } });
      await refresh();
      navigate("/");
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <form className="auth-card" onSubmit={submit}>
        <h1>Create your account</h1>
        <p className="muted">Free for buyers. Vendors are verified before going live.</p>
        <div className="segmented" role="radiogroup" aria-label="Account type">
          <button type="button" role="radio" aria-checked={role === "buyer"} className={role === "buyer" ? "on" : ""} onClick={() => setRole("buyer")}>I want to buy</button>
          <button type="button" role="radio" aria-checked={role === "vendor"} className={role === "vendor" ? "on" : ""} onClick={() => setRole("vendor")}>I want to sell</button>
        </div>
        <label>Your name<input required autoComplete="name" {...field("name")} /></label>
        <label>Work email<input type="email" required autoComplete="email" placeholder="you@company.com" {...field("email")} /></label>
        <div className="row2">
          <label>Password<input type="password" required minLength={8} autoComplete="new-password" {...field("password")} /></label>
          <label>Phone<input type="tel" autoComplete="tel" {...field("phone")} /></label>
        </div>
        {role === "vendor" && (
          <>
            <label>Company name<input required autoComplete="organization" {...field("company_name")} /></label>
            <label>GST number<input {...field("gst_number")} /></label>
            <div className="row2">
              <label>City<input {...field("city")} /></label>
              <label>State<input {...field("state")} /></label>
            </div>
          </>
        )}
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>{busy ? "Creating account" : "Create account"}</button>
        <p className="muted center">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </AuthFrame>
  );
}
