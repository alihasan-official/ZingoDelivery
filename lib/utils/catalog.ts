export type SortKey = "newest" | "price_asc" | "price_desc";

export type CatalogQuery = {
  q: string;
  category: string;
  sort: SortKey;
};

export function parseSort(value: string | undefined): SortKey {
  return value === "price_asc" || value === "price_desc" ? value : "newest";
}

export function normalizeCatalogQuery(input: {
  q?: string;
  category?: string;
  sort?: string;
}): CatalogQuery {
  return {
    q: (input.q ?? "").trim(),
    category: input.category ?? "",
    sort: parseSort(input.sort),
  };
}

export function buildCatalogHref(
  base: CatalogQuery,
  patch: Partial<CatalogQuery> = {},
): string {
  const next = { ...base, ...patch };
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

  const query = params.toString();
  return query ? `/?${query}` : "/";
}
