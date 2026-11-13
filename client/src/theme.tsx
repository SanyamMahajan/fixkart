import { useEffect, useState } from "react";

type Theme = "light" | "dark";
const KEY = "fk-theme";

// The saved choice wins; otherwise follow the device setting.
export function initialTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0a1222" : "#0b1b33");
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) || initialTheme());
  useEffect(() => {
    const sync = () => setTheme((document.documentElement.dataset.theme as Theme) || "light");
    window.addEventListener("fk:theme", sync);
    return () => window.removeEventListener("fk:theme", sync);
  }, []);
  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    localStorage.setItem(KEY, next);
    applyTheme(next);
    window.dispatchEvent(new Event("fk:theme"));
  };
  return { theme, toggle };
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <button type="button" className="theme-toggle" onClick={toggle} aria-pressed={dark} title="Switch colour theme">
      {dark ? "Light mode" : "Dark mode"}
    </button>
  );
}

// Kept for existing callers. Sections are shown immediately (no scroll animation).
export function useReveal(_deps: unknown[] = []) {}

// Shows a number formatted for India. (Formerly animated; now shown as is.)
export function CountUp({ value, format = (n: number) => n.toLocaleString("en-IN") }: { value: number | null | undefined; format?: (n: number) => string }) {
  if (value == null) return <>–</>;
  return <>{format(value)}</>;
}
