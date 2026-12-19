// Parse preferred store references from the order's delivery note.
//
// The note may contain a comma-separated list of store names or slugs,
// e.g. "Buy at Store A and store-b" or "store-a, store-b".
// A store is matched case-insensitively against each store's name or slug.
// Unknown tokens are ignored (they are not store ids yet).

export type PreferredStore = {
  id: string;
  name: string;
  slug: string;
};

export function parsePreferredStoresFromNote(
  note: string,
  stores: PreferredStore[],
): PreferredStore[] {
  if (!note || !note.trim()) {
    return [];
  }

  const tokens = note
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

  const matched: PreferredStore[] = [];
  for (const token of tokens) {
    for (const store of stores) {
      if (token.toLowerCase() === store.name.toLowerCase()) {
        matched.push(store);
        break;
      }
      if (token.toLowerCase() === store.slug.toLowerCase()) {
        matched.push(store);
        break;
      }
    }
  }
  return matched;
}
