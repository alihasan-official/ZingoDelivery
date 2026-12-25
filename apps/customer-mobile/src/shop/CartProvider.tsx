import * as SecureStore from "expo-secure-store";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { ShopCartLine, ShopProduct } from "./types";
import { loadShopProductsByIds } from "./api";

const STORAGE_KEY = "zingo-shop-cart-v1";

export type ShopCartContextValue = {
  items: ShopCartLine[];
  isReady: boolean;
  itemCount: number;
  subtotal: number;
  addItem: (product: ShopProduct, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  increment: (productId: string) => void;
  decrement: (productId: string) => void;
  remove: (productId: string) => void;
  clear: () => void;
  quantityOf: (productId: string) => number;
  refresh: () => Promise<void>;
};

const ShopCartContext = createContext<ShopCartContextValue | null>(null);

type StoredLine = { id: string; quantity: number };

function clampQuantity(quantity: number, maxStock: number): number {
  const safeMax = Math.max(1, Math.floor(maxStock));
  const safeQuantity = Number.isFinite(quantity) ? Math.floor(quantity) : 1;
  return Math.max(1, Math.min(safeQuantity, safeMax));
}

function parseStoredCart(value: string | null): StoredLine[] {
  if (!value) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const lines: StoredLine[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const id = record.id;
    const quantity = record.quantity;
    if (
      typeof id !== "string" ||
      id.length === 0 ||
      typeof quantity !== "number" ||
      !Number.isFinite(quantity) ||
      quantity < 1
    ) {
      continue;
    }
    const existing = lines.find((line) => line.id === id);
    if (existing) {
      existing.quantity += Math.floor(quantity);
    } else {
      lines.push({ id, quantity: Math.floor(quantity) });
    }
  }
  return lines;
}

function toCartLine(
  product: ShopProduct,
  quantity: number,
): ShopCartLine | null {
  const maxStock = Math.max(0, Math.floor(product.available_stock));
  if (maxStock <= 0 || product.status === "out_of_stock") {
    return null;
  }
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    price: product.selling_price,
    imageUrl: product.image_url,
    unitLabel: product.unit_label,
    maxStock,
    quantity: clampQuantity(quantity, maxStock),
  };
}

export function ShopCartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ShopCartLine[]>([]);
  const [isReady, setIsReady] = useState(false);
  const itemsRef = useRef<ShopCartLine[]>([]);
  const hydrateFailedRef = useRef(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Hydrate stored { productId, quantity } lines, then refresh them against
  // the live product view so prices and stock stay current.
  useEffect(() => {
    let active = true;
    (async () => {
      let stored: StoredLine[] = [];
      try {
        stored = parseStoredCart(await SecureStore.getItemAsync(STORAGE_KEY));
      } catch {
        stored = [];
      }
      if (!active) {
        return;
      }
      if (stored.length === 0) {
        setIsReady(true);
        return;
      }
      try {
        const products = await loadShopProductsByIds(
          stored.map((line) => line.id),
        );
        if (!active) {
          return;
        }
        const byId = new Map(products.map((product) => [product.id, product]));
        const next: ShopCartLine[] = [];
        for (const entry of stored) {
          const product = byId.get(entry.id);
          if (!product) {
            continue;
          }
          const line = toCartLine(product, entry.quantity);
          if (line) {
            next.push(line);
          }
        }
        itemsRef.current = next;
        setItems(next);
      } catch {
        // Keep the stored cart untouched when the network is unavailable.
        hydrateFailedRef.current = true;
      }
      if (active) {
        setIsReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (hydrateFailedRef.current && !dirtyRef.current) {
      return;
    }
    const payload = JSON.stringify(
      items.map(({ id, quantity }) => ({ id, quantity })),
    );
    SecureStore.setItemAsync(STORAGE_KEY, payload).catch(() => {
      // Persistence failures keep the cart in memory for this session.
    });
  }, [items, isReady]);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
  }, []);

  const addItem = useCallback(
    (product: ShopProduct, quantity = 1) => {
      const stock = Math.max(0, Math.floor(product.available_stock));
      if (stock <= 0 || product.status === "out_of_stock") {
        return;
      }
      markDirty();
      setItems((previous) => {
        const existing = previous.find((line) => line.id === product.id);
        if (existing) {
          return previous.map((line) =>
            line.id === product.id
              ? {
                  ...line,
                  name: product.name,
                  slug: product.slug,
                  price: product.selling_price,
                  imageUrl: product.image_url,
                  unitLabel: product.unit_label,
                  maxStock: stock,
                  quantity: clampQuantity(
                    line.quantity + Math.max(1, Math.floor(quantity)),
                    stock,
                  ),
                }
              : line,
          );
        }
        const line = toCartLine(product, Math.max(1, Math.floor(quantity)));
        return line ? [...previous, line] : previous;
      });
    },
    [markDirty],
  );

  const setQuantity = useCallback(
    (productId: string, quantity: number) => {
      markDirty();
      setItems((previous) =>
        previous.map((line) =>
          line.id === productId
            ? { ...line, quantity: clampQuantity(quantity, line.maxStock) }
            : line,
        ),
      );
    },
    [markDirty],
  );

  const increment = useCallback(
    (productId: string) => {
      markDirty();
      setItems((previous) =>
        previous.map((line) =>
          line.id === productId
            ? {
                ...line,
                quantity: clampQuantity(line.quantity + 1, line.maxStock),
              }
            : line,
        ),
      );
    },
    [markDirty],
  );

  const decrement = useCallback(
    (productId: string) => {
      markDirty();
      setItems((previous) =>
        previous.map((line) =>
          line.id === productId
            ? { ...line, quantity: clampQuantity(line.quantity - 1, line.maxStock) }
            : line,
        ),
      );
    },
    [markDirty],
  );

  const remove = useCallback(
    (productId: string) => {
      markDirty();
      setItems((previous) => previous.filter((line) => line.id !== productId));
    },
    [markDirty],
  );

  const clear = useCallback(() => {
    markDirty();
    setItems([]);
  }, [markDirty]);

  const refresh = useCallback(async () => {
    const snapshot = itemsRef.current;
    if (snapshot.length === 0) {
      return;
    }
    try {
      const products = await loadShopProductsByIds(
        snapshot.map((line) => line.id),
      );
      const byId = new Map(products.map((product) => [product.id, product]));
      setItems((previous) =>
        previous.flatMap((line) => {
          const product = byId.get(line.id);
          if (!product) {
            return [];
          }
          const stock = Math.max(0, Math.floor(product.available_stock));
          if (stock <= 0 || product.status === "out_of_stock") {
            return [];
          }
          return [
            {
              ...line,
              name: product.name,
              slug: product.slug,
              price: product.selling_price,
              imageUrl: product.image_url,
              unitLabel: product.unit_label,
              maxStock: stock,
              quantity: clampQuantity(line.quantity, stock),
            },
          ];
        }),
      );
    } catch {
      // Keep the current cart when a background refresh fails.
    }
  }, []);

  const quantityOf = useCallback(
    (productId: string): number =>
      items.find((line) => line.id === productId)?.quantity ?? 0,
    [items],
  );

  const value = useMemo<ShopCartContextValue>(() => {
    const itemCount = items.reduce((sum, line) => sum + line.quantity, 0);
    const subtotal =
      Math.round(
        items.reduce((sum, line) => sum + line.price * line.quantity, 0) * 100,
      ) / 100;
    return {
      items,
      isReady,
      itemCount,
      subtotal,
      addItem,
      setQuantity,
      increment,
      decrement,
      remove,
      clear,
      quantityOf,
      refresh,
    };
  }, [
    addItem,
    clear,
    decrement,
    increment,
    isReady,
    items,
    quantityOf,
    refresh,
    remove,
    setQuantity,
  ]);

  return (
    <ShopCartContext.Provider value={value}>
      {children}
    </ShopCartContext.Provider>
  );
}

export function useShopCart(): ShopCartContextValue {
  const context = useContext(ShopCartContext);
  if (!context) {
    throw new Error("useShopCart must be used inside ShopCartProvider");
  }
  return context;
}
