import type { CategoryRow } from "@/types/database";

/**
 * Deterministic short-term "did you mean" helper for the catalog empty state.
 * Ranks active categories by exact substring, token substring and shared
 * 3+ character prefixes, then falls back to the top-level aisles so a shopper
 * always has a next step without needing a database trigram extension.
 */
export function suggestCategories(
  categories: CategoryRow[],
  query: string,
  limit = 4,
): CategoryRow[] {
  const active = categories.filter((category) => category.is_active);
  if (active.length === 0) {
    return [];
  }

  const needle = query.trim().toLowerCase();
  const tokens = needle.split(/\s+/).filter((token) => token.length >= 2);

  const scored = active
    .map((category) => {
      const name = category.name.toLowerCase();
      let score = 0;

      if (needle && name.includes(needle)) {
        score += 100;
      }

      for (const token of tokens) {
        if (name.includes(token)) {
          score += 20;
        }
        for (const word of name.split(/[^a-z0-9]+/)) {
          if (!word) {
            continue;
          }
          let prefix = 0;
          while (
            prefix < token.length &&
            prefix < word.length &&
            token[prefix] === word[prefix]
          ) {
            prefix += 1;
          }
          if (prefix >= 3) {
            score += prefix * 2;
          }
        }
      }

      return { category, score };
    })
    .filter((entry) => entry.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.category.sort_order - right.category.sort_order ||
        left.category.name.localeCompare(right.category.name),
    );

  if (scored.length > 0) {
    return scored.slice(0, limit).map((entry) => entry.category);
  }

  return active
    .filter((category) => !category.parent_id)
    .sort(
      (left, right) =>
        left.sort_order - right.sort_order ||
        left.name.localeCompare(right.name),
    )
    .slice(0, limit);
}
