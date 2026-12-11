"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

const STORAGE_KEY = "zingo-theme";

export default function ThemeToggle({
  className = "",
}: {
  className?: string;
}) {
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
      // Storage can be unavailable in private mode; the visual toggle still works.
    }

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", next ? "#050e0a" : "#f6f9f7");
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle dark mode"
      aria-pressed={isDark}
      title="Toggle dark mode"
      className={`group relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm transition hover:border-brand-300 hover:text-brand-700 dark:hover:border-brand-700 dark:hover:text-brand-300 sm:h-10 sm:w-10 ${className}`}
    >
      <Sun
        size={16}
        aria-hidden="true"
        className="hidden transition duration-300 group-hover:rotate-45 dark:block"
      />
      <Moon
        size={16}
        aria-hidden="true"
        className="block transition duration-300 group-hover:-rotate-12 dark:hidden"
      />
    </button>
  );
}
