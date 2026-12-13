"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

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

  const openCart = useCallback(() => setIsCartOpen(true), []);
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
