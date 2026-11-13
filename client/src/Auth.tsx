import { FormEvent, ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useAuth } from "./api";
import { Logo } from "./Layout";
import { ThemeToggle } from "./theme";

// Sample accounts from the seed data, so evaluators can explore each role in one click.
// Remove this block before a public launch.
const DEMO = [
  { role: "Buyer", email: "buyer@demo.test" },
  { role: "Vendor", email: "vendor@demo.test" },
  { role: "Admin", email: "admin@demo.test" },
];
const DEMO_PASSWORD = "demo1234";

function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <header className="auth-head">
        <div className="auth-head-inner">
          <Link to="/"><Logo /></Link>
          <ThemeToggle />
        </div>
      </header>
      <div className="auth-main">{children}</div>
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
        <h1>Sign in</h1>
        <label>Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
        <p className="muted center">New to FixKart? <Link to="/register">Create an account</Link></p>
        <div className="demo-box">
          <span>Looking around? Sign in with a sample account:</span>
          <div className="demo-row">
            {DEMO.map((d) => (
              <button key={d.role} type="button" disabled={busy} onClick={() => demo(d.email)}>{d.role}</button>
            ))}
          </div>
        </div>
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
        <p className="muted small">Buyers can register and send RFQs straight away. Supplier accounts are checked by FixKart before listings go live.</p>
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
