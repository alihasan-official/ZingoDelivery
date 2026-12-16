"use client";

import { ArrowRight, LayoutGrid, Loader2, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import ProductImage from "@/components/storefront/ProductImage";
import { createClient } from "@/lib/supabase/client";
import { buildCatalogHref, type CatalogQuery } from "@/lib/utils/catalog";
import { formatBdt } from "@/lib/utils/format";

type Suggestion = {
  id: string;
  kind: "product" | "category";
  label: string;
  href: string;
  price: number | null;
  imageUrl: string | null;
};

const MIN_LENGTH = 2;
const MAX_SUGGESTIONS = 8;

function sanitizeNeedle(value: string): string {
  // Strip PostgREST filter metacharacters so user input can never break
  // out of the ilike pattern (mirrors the catalog server-side search).
  return value.replace(/[%_,()"]/g, " ").replace(/\s+/g, " ").trim();
}

export default function SearchBar({ query }: { query: CatalogQuery }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestRef = useRef(0);
  const [value, setValue] = useState(query.q);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setValue(query.q);
  }, [query.q]);

  // Close suggestions on outside tap/click.
  useEffect(() => {
    if (!dropdownOpen) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (
        rootRef.current &&
        !rootRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [dropdownOpen]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  function navigate(nextQuery: string) {
    setDropdownOpen(false);
    startTransition(() => {
      router.push(buildCatalogHref(query, { q: nextQuery }));
    });
  }

  function clearSearch() {
    setValue("");
    setSuggestions([]);
    setDropdownOpen(false);
    inputRef.current?.focus();
    // Actually run the empty search so stale results clear from the URL.
    if (query.q) {
      navigate("");
    }
  }

  async function fetchSuggestions(raw: string) {
    const needle = sanitizeNeedle(raw);
    if (needle.length < MIN_LENGTH) {
      setSuggestions([]);
      setDropdownOpen(false);
      return;
    }

    const requestId = ++requestRef.current;
    const supabase = createClient();
    const [productsResult, categoriesResult] = await Promise.all([
      supabase
        .from("public_products_view")
        .select("id, name, slug, selling_price, image_url, available_stock")
        .eq("status", "published")
        .ilike("name", `%${needle}%`)
        .order("name", { ascending: true })
        .limit(6),
      supabase
        .from("categories")
        .select("id, name, slug")
        .eq("is_active", true)
        .ilike("name", `%${needle}%`)
        .order("name", { ascending: true })
        .limit(3),
    ]);

    // A newer keystroke superseded this response — drop it.
    if (requestRef.current !== requestId) {
      return;
    }

    const next: Suggestion[] = [
      ...(categoriesResult.data ?? []).map((category) => ({
        id: `category:${category.id}`,
        kind: "category" as const,
        label: category.name,
        href: buildCatalogHref(query, { category: category.slug }),
        price: null,
        imageUrl: null,
      })),
      ...(productsResult.data ?? []).map((product) => ({
        id: `product:${product.id}`,
        kind: "product" as const,
        label: product.name,
        href: `/products/${product.slug}`,
        price: Number(product.selling_price),
        imageUrl: product.image_url,
      })),
    ];

    setSuggestions(next.slice(0, MAX_SUGGESTIONS));
    setHighlighted(next.length > 0 ? 0 : -1);
    setDropdownOpen(next.length > 0);
  }

  function handleChange(nextValue: string) {
    setValue(nextValue);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      void fetchSuggestions(nextValue);
    }, 250);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(value);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setDropdownOpen(false);
      return;
    }
    if (!dropdownOpen || suggestions.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted((current) =>
        current < suggestions.length - 1 ? current + 1 : 0,
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((current) =>
        current > 0 ? current - 1 : suggestions.length - 1,
      );
    } else if (event.key === "Enter" && highlighted >= 0) {
      const suggestion = suggestions[highlighted];
      if (suggestion) {
        event.preventDefault();
        setDropdownOpen(false);
        router.push(suggestion.href);
      }
    }
  }

  return (
    <div ref={rootRef} className="relative w-full">
      <form
        action="/"
        method="get"
        role="search"
        aria-busy={isPending}
        onSubmit={handleSubmit}
        className="flex w-full items-center gap-2 rounded-2xl border border-transparent bg-[#f3f5f3] py-1 pl-4 pr-1.5 shadow-sm transition focus-within:border-brand-300 focus-within:bg-surface focus-within:ring-4 focus-within:ring-brand-500/10 dark:bg-surface-2 dark:focus-within:bg-surface"
      >
        <Search
          size={20}
          className="shrink-0 text-subtle"
          aria-hidden="true"
        />

        <input
          ref={inputRef}
          type="search"
          name="q"
          value={value}
          onChange={(event) => handleChange(event.target.value)}
          onFocus={() => {
            if (suggestions.length > 0) {
              setDropdownOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          maxLength={80}
          placeholder="Search products and groceries…"
          aria-label="Search products"
          aria-expanded={dropdownOpen}
          aria-controls="search-suggestions"
          role="combobox"
          aria-autocomplete="list"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 appearance-none bg-transparent px-1 py-2 text-base text-content outline-none placeholder:text-subtle [&::-webkit-search-cancel-button]:hidden"
        />

        {query.category && (
          <input type="hidden" name="category" value={query.category} />
        )}
        {query.sort !== "newest" && (
          <input type="hidden" name="sort" value={query.sort} />
        )}
        {query.view === "all" && (
          <input type="hidden" name="view" value="all" />
        )}

        {value && (
          <button
            type="button"
            onClick={clearSearch}
            aria-label="Clear search"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-subtle transition hover:bg-surface-2 hover:text-content"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}

        <button
          type="submit"
          disabled={isPending}
          aria-label="Search"
          className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white shadow-glow transition hover:bg-brand-800 disabled:opacity-60 sm:inline-flex"
        >
          {isPending ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <ArrowRight size={16} aria-hidden="true" />
          )}
        </button>
      </form>

      {dropdownOpen && suggestions.length > 0 && (
        <div
          id="search-suggestions"
          role="listbox"
          aria-label="Search suggestions"
          className="animate-sheet-up absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-3xl border border-line bg-surface shadow-lift"
        >
          <ul className="dropdown-max-h touch-pan-y overflow-y-auto overscroll-contain py-2">
            {suggestions.map((suggestion, index) => (
              <li key={suggestion.id} role="option" aria-selected={index === highlighted}>
                <Link
                  href={suggestion.href}
                  onClick={() => setDropdownOpen(false)}
                  onMouseEnter={() => setHighlighted(index)}
                  className={`flex items-center gap-3 px-4 py-2.5 transition ${
                    index === highlighted ? "bg-surface-2" : ""
                  }`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2 text-subtle">
                    {suggestion.kind === "category" ? (
                      <LayoutGrid size={17} aria-hidden="true" />
                    ) : (
                      <ProductImage
                        src={suggestion.imageUrl}
                        alt=""
                        iconSize={16}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-content">
                      {suggestion.label}
                    </span>
                    <span className="block text-[11px] font-medium uppercase tracking-wide text-subtle">
                      {suggestion.kind === "category" ? "Category" : "Product"}
                    </span>
                  </span>
                  {suggestion.price !== null && (
                    <span className="shrink-0 text-sm font-black tabular-nums text-content">
                      {formatBdt(suggestion.price)}
                    </span>
                  )}
                  {suggestion.kind === "category" && (
                    <ArrowRight
                      size={15}
                      className="shrink-0 text-subtle"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => navigate(value)}
            className="flex w-full items-center justify-center gap-1.5 border-t border-line bg-surface-2/60 px-4 py-3 text-xs font-bold text-brand-700 transition hover:bg-surface-2 dark:text-brand-300"
          >
            See all results for “{value.trim()}”
            <ArrowRight size={13} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
