export type SortKey = "newest" | "price_asc" | "price_desc";

export type CatalogView = "popular" | "all";

export type CatalogQuery = {
  q: string;
  category: string;
  sort: SortKey;
  page: number;
  view: CatalogView;
};

export function parseSort(value: string | undefined): SortKey {
  return value === "price_asc" || value === "price_desc" ? value : "newest";
}

export function normalizeCatalogQuery(input: {
  q?: string;
  category?: string;
  sort?: string;
  page?: string;
  view?: string;
}): CatalogQuery {
  const page = Number.parseInt(input.page ?? "1", 10);
  return {
    q: (input.q ?? "").trim(),
    category: input.category ?? "",
    sort: parseSort(input.sort),
    page: Number.isFinite(page) && page >= 1 ? Math.min(page, 10_000) : 1,
    view: input.view === "all" ? "all" : "popular",
  };
}

export function buildCatalogHref(
  base: CatalogQuery,
  patch: Partial<CatalogQuery> = {},
): string {
  // Changing search/category/sort always returns to the first page
  // unless the caller explicitly sets a page.
  const filterChanged =
    patch.q !== undefined ||
    patch.category !== undefined ||
    patch.sort !== undefined;
  const next = {
    ...base,
    ...patch,
    page: patch.page ?? (filterChanged ? 1 : base.page),
  };
  const params = new URLSearchParams();
  const q = next.q.trim();

  if (q) {
    params.set("q", q);
  }
  if (next.category) {
    params.set("category", next.category);
  }
  if (next.sort !== "newest") {
    params.set("sort", next.sort);
  }
  if (next.page > 1) {
    params.set("page", String(next.page));
  }
  if (next.view === "all") {
    params.set("view", "all");
  }

  const query = params.toString();
  return query ? `/?${query}` : "/";
}
