"use client";

import { Loader2, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";

import { buildCatalogHref, type CatalogQuery } from "@/lib/utils/catalog";

export default function SearchBar({ query }: { query: CatalogQuery }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(query.q);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setValue(query.q);
  }, [query.q]);

  function navigate(nextQuery: string) {
    startTransition(() => {
      router.push(buildCatalogHref(query, { q: nextQuery }));
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(value);
  }

  return (
    <form
      action="/"
      method="get"
      role="search"
      aria-busy={isPending}
      onSubmit={handleSubmit}
      className="mt-6 flex w-full max-w-xl items-center gap-1.5 rounded-full border border-line bg-surface p-1.5 pl-4 shadow-soft transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-500/10"
    >
      <Search size={18} className="shrink-0 text-subtle" aria-hidden="true" />

      <input
        ref={inputRef}
        type="search"
        name="q"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={80}
        placeholder="Search rice, oil, eggs…"
        aria-label="Search products"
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

      {value && (
        <button
          type="button"
          onClick={() => {
            setValue("");
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-subtle transition hover:bg-surface-2 hover:text-content"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="btn btn-md btn-primary shrink-0 px-5"
      >
        {isPending ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <Search size={16} className="hidden sm:block" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">Search</span>
        <span className="sm:hidden">Go</span>
      </button>
    </form>
  );
}
