"use client";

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

import { createClient } from "@/lib/supabase/client";

const STORAGE_KEY = "zingo-cart-v1";

export type CartProduct = {
  id: string;
  name: string;
  slug: string;
  price: number;
  imageUrl: string | null;
  unitLabel: string;
  maxStock: number;
};

export type CartLine = CartProduct & { quantity: number };

type CartContextValue = {
  items: CartLine[];
  isReady: boolean;
  isCartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  itemCount: number;
  subtotal: number;
  addItem: (product: CartProduct, quantity?: number) => void;
  increment: (product: CartProduct) => void;
  decrement: (productId: string) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
  quantityOf: (productId: string) => number;
  priceNotice: string | null;
  dismissPriceNotice: () => void;
  refreshCart: () => Promise<void>;
};

const CartContext = createContext<CartContextValue | null>(null);

function clampQuantity(quantity: number, maxStock: number): number {
  return Math.max(1, Math.min(Math.floor(quantity), Math.max(maxStock, 0)));
}

function parseStoredCart(value: unknown): CartLine[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const lines: CartLine[] = [];

  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }

    const record = entry as Record<string, unknown>;
    const id = record.id;
    const name = record.name;
    const slug = record.slug;
    const price = record.price;
    const imageUrl = record.imageUrl;
    const unitLabel = record.unitLabel;
    const maxStock = record.maxStock;
    const quantity = record.quantity;

    if (
      typeof id !== "string" ||
      id.length === 0 ||
      typeof name !== "string" ||
      name.length === 0 ||
      typeof slug !== "string" ||
      typeof price !== "number" ||
      !Number.isFinite(price) ||
      price < 0 ||
      (imageUrl !== null && typeof imageUrl !== "string") ||
      typeof unitLabel !== "string" ||
      typeof maxStock !== "number" ||
      !Number.isFinite(maxStock) ||
      typeof quantity !== "number" ||
      !Number.isFinite(quantity)
    ) {
      continue;
    }

    const safeMax = Math.max(0, Math.floor(maxStock));
    if (safeMax <= 0) {
      continue;
    }

    // Merge duplicate stored lines for the same product instead of
    // keeping two rows with the same key (which breaks quantityOf and
    // double-counts nothing consistently).
    const existing = lines.find((line) => line.id === id);
    if (existing) {
      existing.quantity = clampQuantity(
        existing.quantity + quantity,
        safeMax,
      );
      existing.maxStock = safeMax;
      existing.price = price;
    } else {
      lines.push({
        id,
        name,
        slug,
        price,
        imageUrl,
        unitLabel,
        maxStock: safeMax,
        quantity: clampQuantity(quantity, safeMax),
      });
    }
  }

  return lines;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartLine[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [priceNotice, setPriceNotice] = useState<string | null>(null);
  const itemsRef = useRef<CartLine[]>([]);
  const refreshSeqRef = useRef(0);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const refreshCart = useCallback(async () => {
    const current = itemsRef.current;
    if (current.length === 0) {
      setPriceNotice(null);
      return;
    }

    const requestId = refreshSeqRef.current + 1;
    refreshSeqRef.current = requestId;
    const requestedIds = new Set(current.map((item) => item.id));

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("public_products_view")
        .select(
          "id, name, slug, selling_price, image_url, unit_label, available_stock",
        )
        .in("id", [...requestedIds]);

      if (requestId !== refreshSeqRef.current || error || !data) {
        return;
      }

      const byId = new Map(data.map((row) => [row.id, row]));
      let priceChanged = 0;
      let quantityAdjusted = 0;
      let removed = 0;

      for (const item of current) {
        const row = byId.get(item.id);
        if (!row) {
          removed += 1;
          continue;
        }
        const stock = Math.max(0, Number(row.available_stock));
        if (!Number.isFinite(stock) || stock <= 0) {
          removed += 1;
          continue;
        }
        const nextPrice = Number(row.selling_price);
        if (Number.isFinite(nextPrice) && nextPrice !== item.price) {
          priceChanged += 1;
        }
        if (item.quantity > stock) {
          quantityAdjusted += 1;
        }
      }

      setItems((previous) =>
        previous.flatMap((item) => {
          if (!requestedIds.has(item.id)) {
            return [item];
          }
          const row = byId.get(item.id);
          if (!row) {
            return [];
          }
          const stock = Math.max(0, Math.floor(Number(row.available_stock)));
          if (!Number.isFinite(stock) || stock <= 0) {
            return [];
          }
          const parsedPrice = Number(row.selling_price);
          const price =
            Number.isFinite(parsedPrice) && parsedPrice >= 0
              ? parsedPrice
              : item.price;
          return [
            {
              ...item,
              name: row.name || item.name,
              slug: row.slug || item.slug,
              price,
              imageUrl: row.image_url,
              unitLabel: row.unit_label || item.unitLabel,
              maxStock: stock,
              quantity: clampQuantity(item.quantity, stock),
            },
          ];
        }),
      );

      const changes: string[] = [];
      if (priceChanged > 0) {
        changes.push(
          `${priceChanged} price${priceChanged === 1 ? "" : "s"} updated`,
        );
      }
      if (quantityAdjusted > 0) {
        changes.push(
          `${quantityAdjusted} ${quantityAdjusted === 1 ? "quantity" : "quantities"} adjusted to available stock`,
        );
      }
      if (removed > 0) {
        changes.push(
          `${removed} unavailable item${removed === 1 ? "" : "s"} removed`,
        );
      }
      setPriceNotice(
        changes.length > 0 ? `Cart refreshed: ${changes.join(", ")}.` : null,
      );
    } catch {
      // Offline or blocked storage/network: keep the saved cart as-is.
    }
  }, []);

  const dismissPriceNotice = useCallback(() => setPriceNotice(null), []);

  const openCart = useCallback(() => {
    setIsCartOpen(true);
    void refreshCart();
  }, [refreshCart]);
  const closeCart = useCallback(() => setIsCartOpen(false), []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        setItems(parseStoredCart(JSON.parse(raw)));
      }
    } catch {
      setItems([]);
    }

    setIsReady(true);
  }, []);

  useEffect(() => {
    if (isReady) {
      void refreshCart();
    }
  }, [isReady, refreshCart]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Storage can be unavailable in private mode; the in-memory cart still works.
    }
  }, [items, isReady]);

  const addItem = useCallback((product: CartProduct, quantity = 1) => {
    if (product.maxStock <= 0) {
      return;
    }

    setItems((previous) => {
      const existing = previous.find((item) => item.id === product.id);

      if (!existing) {
        return [
          ...previous,
          {
            ...product,
            quantity: clampQuantity(quantity, product.maxStock),
          },
        ];
      }

      return previous.map((item) =>
        item.id === product.id
          ? {
              ...item,
              ...product,
              quantity: clampQuantity(
                item.quantity + quantity,
                product.maxStock,
              ),
            }
          : item,
      );
    });
  }, []);

  const increment = useCallback((product: CartProduct) => {
    addItem(product, 1);
  }, [addItem]);

  const decrement = useCallback((productId: string) => {
    setItems((previous) =>
      previous.flatMap((item) => {
        if (item.id !== productId) {
          return [item];
        }

        if (item.quantity <= 1) {
          return [];
        }

        return [{ ...item, quantity: item.quantity - 1 }];
      }),
    );
  }, []);

  const setQuantity = useCallback((productId: string, quantity: number) => {
    setItems((previous) =>
      previous.flatMap((item) => {
        if (item.id !== productId) {
          return [item];
        }

        if (quantity <= 0) {
          return [];
        }

        return [{ ...item, quantity: clampQuantity(quantity, item.maxStock) }];
      }),
    );
  }, []);

  const remove = useCallback((productId: string) => {
    setItems((previous) => previous.filter((item) => item.id !== productId));
  }, []);

  const clear = useCallback(() => {
    setItems([]);
  }, []);

  const value = useMemo<CartContextValue>(() => {
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );

    return {
      items,
      isReady,
      isCartOpen,
      openCart,
      closeCart,
      itemCount,
      subtotal,
      addItem,
      increment,
      decrement,
      setQuantity,
      remove,
      clear,
      quantityOf: (productId) =>
        items.find((item) => item.id === productId)?.quantity ?? 0,
      priceNotice,
      dismissPriceNotice,
      refreshCart,
    };
  }, [
    items,
    isReady,
    isCartOpen,
    openCart,
    closeCart,
    addItem,
    increment,
    decrement,
    setQuantity,
    remove,
    clear,
    priceNotice,
    dismissPriceNotice,
    refreshCart,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error("useCart must be used inside <CartProvider>.");
  }

  return context;
}
