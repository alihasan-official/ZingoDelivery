"use client";

import { Moon } from "lucide-react";
import { useEffect, useState } from "react";

const STORAGE_KEY = "zingo-theme";

/** Settings-row switch for the same theme preference ThemeToggle writes. */
export default function DarkModeRow() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const root = document.documentElement;
    const next = !root.classList.contains("dark");

    setIsDark(next);
    root.classList.toggle("dark", next);
    root.style.colorScheme = next ? "dark" : "light";

    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Storage can be unavailable in private mode; the toggle still works.
    }

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", next ? "#050e0a" : "#f6f9f7");
    }
  }

  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
        <Moon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-content">Dark mode</span>
        <span className="block text-[11px] text-muted">
          Easier on the eyes at night
        </span>
      </span>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={isDark}
        aria-label={isDark ? "Turn off dark mode" : "Turn on dark mode"}
        className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition duration-200 ${
          isDark
            ? "bg-brand-700 shadow-[0_0_0_4px_rgba(4,120,87,0.15)]"
            : "bg-surface-2 ring-1 ring-inset ring-line"
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-6 w-6 rounded-full bg-white shadow-sm transition duration-200 ${
            isDark ? "translate-x-6" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}
