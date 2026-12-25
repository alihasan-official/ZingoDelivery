import { supabase } from "@/lib/supabase";

import type {
  PlaceShopOrderInput,
  ShopCategory,
  ShopOrder,
  ShopOrderItem,
  ShopOrderResult,
  ShopProduct,
  ShopZone,
} from "./types";

const PRODUCT_COLUMNS =
  "id, name, slug, description, category_id, category_name, category_slug, image_url, unit_label, selling_price, available_stock, status, merchant_id, created_at";

const ORDER_COLUMNS =
  "id, order_number, status, payment_status, subtotal, zone_base_fee, distance_surcharge, platform_fee, total_payable, discount_amount, promo_code, delivery_address, created_at";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function numberOr(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function mapProduct(row: Record<string, unknown>): ShopProduct {
  const status =
    row.status === "published" || row.status === "out_of_stock"
      ? row.status
      : "out_of_stock";
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    slug: String(row.slug ?? ""),
    description: stringOrNull(row.description),
    category_id: stringOrNull(row.category_id),
    category_name: stringOrNull(row.category_name),
    category_slug: stringOrNull(row.category_slug),
    image_url: stringOrNull(row.image_url),
    unit_label: typeof row.unit_label === "string" ? row.unit_label : "",
    selling_price: numberOr(row.selling_price),
    available_stock: Math.max(0, Math.floor(numberOr(row.available_stock))),
    status,
    merchant_id: stringOrNull(row.merchant_id),
    created_at: typeof row.created_at === "string" ? row.created_at : "",
  };
}

function mapCategory(row: Record<string, unknown>): ShopCategory {
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    slug: String(row.slug ?? ""),
    parent_id: stringOrNull(row.parent_id),
    sort_order: numberOr(row.sort_order),
    is_active: row.is_active !== false,
  };
}

function mapZone(row: Record<string, unknown>): ShopZone {
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    areas_description: stringOrNull(row.areas_description),
    is_open: row.is_open === true,
    min_order_amount: numberOr(row.min_order_amount),
    free_delivery_min:
      row.free_delivery_min === null || row.free_delivery_min === undefined
        ? null
        : numberOr(row.free_delivery_min),
  };
}

/**
 * Drop active categories whose ancestor chain is missing/inactive, matching
 * the web storefront so mobile never shows an aisle with hidden parentage.
 */
function visibleShopCategories(categories: ShopCategory[]): ShopCategory[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const visible = new Set<string>();
  const isVisible = (category: ShopCategory): boolean => {
    if (visible.has(category.id)) {
      return true;
    }
    if (!category.is_active) {
      return false;
    }
    if (!category.parent_id) {
      visible.add(category.id);
      return true;
    }
    const parent = byId.get(category.parent_id);
    if (!parent) {
      return false;
    }
    if (isVisible(parent)) {
      visible.add(category.id);
      return true;
    }
    return false;
  };
  return categories.filter((category) => isVisible(category));
}

export async function loadShopCategories(): Promise<ShopCategory[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, slug, parent_id, sort_order, is_active")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) {
    throw error;
  }
  const rows = ((data ?? []) as Record<string, unknown>[]).map(mapCategory);
  return visibleShopCategories(rows);
}

/** Top-level storefront categories (used as the Shop filter chips). */
export function topLevelShopCategories(
  categories: ShopCategory[],
): ShopCategory[] {
  const ids = new Set(categories.map((category) => category.id));
  return categories.filter(
    (category) =>
      !category.parent_id ||
      category.parent_id === category.id ||
      !ids.has(category.parent_id),
  );
}

/** A category id plus every descendant id, cycle-safe. */
export function shopCategoryLineageIds(
  categories: ShopCategory[],
  categoryId: string,
): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const category of categories) {
    if (!category.parent_id) {
      continue;
    }
    const siblings = childrenByParent.get(category.parent_id) ?? [];
    siblings.push(category.id);
    childrenByParent.set(category.parent_id, siblings);
  }
  const ids: string[] = [];
  const queue = [categoryId];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift();
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    ids.push(id);
    queue.push(...(childrenByParent.get(id) ?? []));
  }
  return ids;
}

export async function loadShopProducts({
  categoryIds,
  query,
  page = 1,
  pageSize = 12,
}: {
  categoryIds?: string[];
  query?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ products: ShopProduct[]; hasMore: boolean }> {
  if (categoryIds && categoryIds.length === 0) {
    return { products: [], hasMore: false };
  }
  const safePage = Math.max(1, Math.floor(page));
  const safeSize = Math.max(1, Math.floor(pageSize));
  const start = (safePage - 1) * safeSize;
  // Fetch one extra row to detect whether another page exists.
  const end = start + safeSize;

  let request = supabase
    .from("public_products_view")
    .select(PRODUCT_COLUMNS);

  if (categoryIds && categoryIds.length > 0) {
    request = request.in("category_id", categoryIds);
  }

  const needle = (query ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9\s\u0980-\u09FF.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  if (needle.length > 0) {
    request = request.or(
      `name.ilike.%${needle}%,category_name.ilike.%${needle}%`,
    );
  }

  const { data, error } = await request
    .order("created_at", { ascending: false })
    .range(start, end);
  if (error) {
    throw error;
  }
  const rows = ((data ?? []) as Record<string, unknown>[]).map(mapProduct);
  return {
    products: rows.slice(0, safeSize),
    hasMore: rows.length > safeSize,
  };
}

export async function loadShopProductBySlug(
  slug: string,
): Promise<ShopProduct | null> {
  const { data, error } = await supabase
    .from("public_products_view")
    .select(PRODUCT_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return data ? mapProduct(asRecord(data)) : null;
}

export async function loadShopProductsByIds(
  ids: string[],
): Promise<ShopProduct[]> {
  if (ids.length === 0) {
    return [];
  }
  const { data, error } = await supabase
    .from("public_products_view")
    .select(PRODUCT_COLUMNS)
    .in("id", ids);
  if (error) {
    throw error;
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapProduct);
}

export async function loadOpenShopZones(): Promise<ShopZone[]> {
  const { data, error } = await supabase
    .from("zones")
    .select(
      "id, name, areas_description, is_open, min_order_amount, free_delivery_min",
    )
    .eq("is_open", true)
    .order("name", { ascending: true });
  if (error) {
    throw error;
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapZone);
}

function friendlyShopOrderError(error: unknown): Error {
  const raw =
    error && typeof error === "object" && "message" in error
      ? (error as { message?: unknown }).message
      : null;
  const message = typeof raw === "string" ? raw.trim() : "";
  const lower = message.toLowerCase();
  if (lower.includes("active customer profile")) {
    return new Error(
      "Your account isn't set up for shop orders yet. Contact support to activate ordering.",
    );
  }
  if (lower.includes("authentication required")) {
    return new Error("Your session expired. Sign in again to place your order.");
  }
  if (lower.includes("zone is currently closed")) {
    return new Error("That delivery zone just closed. Pick another open zone.");
  }
  if (lower.includes("insufficient stock")) {
    return new Error(`${message}. Update your cart and try again.`);
  }
  if (lower.includes("not available") || lower.includes("invalid quantity")) {
    return new Error(`${message}. Update your cart and try again.`);
  }
  if (
    lower.includes("delivery pin is required") ||
    lower.includes("delivery latitude") ||
    lower.includes("delivery longitude")
  ) {
    return new Error("Choose a saved address with a pinned map location.");
  }
  if (message.length > 0) {
    return new Error(
      message.length <= 180
        ? message
        : "The order could not be placed. Please try again.",
    );
  }
  return new Error("The order could not be placed. Please try again.");
}

export async function placeShopOrder(
  input: PlaceShopOrderInput,
): Promise<ShopOrderResult> {
  const { data, error } = await supabase.rpc("place_cod_order", {
    p_customer_name: input.customerName.trim(),
    p_customer_phone: input.customerPhone.trim(),
    p_zone_id: input.zoneId,
    p_delivery_address: input.deliveryAddress.trim(),
    p_items: input.items,
    p_delivery_lat: input.deliveryLat,
    p_delivery_lng: input.deliveryLng,
    p_distance_km: 0,
    p_distance_method: "haversine",
  });
  if (error) {
    throw friendlyShopOrderError(error);
  }
  const result = asRecord(data);
  const orderId = stringOrNull(result.order_id);
  const orderNumber = stringOrNull(result.order_number);
  if (!orderId || !orderNumber) {
    throw new Error(
      "The order was placed but we couldn't read the confirmation. Check My shop orders.",
    );
  }

  const note = input.deliveryNote?.trim();
  if (note) {
    // Attach the note after placement so a missing RPC never blocks the order.
    try {
      await supabase.rpc("attach_order_delivery_note", {
        p_order_id: orderId,
        p_note: note,
      });
    } catch {
      // Best-effort, matching the web checkout.
    }
  }

  return {
    orderId,
    orderNumber,
    subtotal: numberOr(result.subtotal),
    totalPayable: numberOr(result.total_payable),
  };
}

export async function loadShopOrders(userId: string): Promise<ShopOrder[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_COLUMNS)
    .eq("customer_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    throw error;
  }
  const rows = (data ?? []) as Record<string, unknown>[];
  const orderIds = rows.map((row) => String(row.id ?? ""));
  let itemRows: Record<string, unknown>[] = [];
  if (orderIds.length > 0) {
    const itemsResult = await supabase
      .from("order_items")
      .select("id, order_id, product_name_snapshot, quantity, unit_price")
      .in("order_id", orderIds);
    if (itemsResult.error) {
      throw itemsResult.error;
    }
    itemRows = (itemsResult.data ?? []) as Record<string, unknown>[];
  }

  const itemsByOrder = new Map<string, ShopOrderItem[]>();
  for (const row of itemRows) {
    const orderId = String(row.order_id ?? "");
    const list = itemsByOrder.get(orderId) ?? [];
    list.push({
      id: String(row.id ?? ""),
      order_id: orderId,
      product_name_snapshot: String(row.product_name_snapshot ?? ""),
      quantity: Math.max(0, Math.floor(numberOr(row.quantity))),
      unit_price: numberOr(row.unit_price),
    });
    itemsByOrder.set(orderId, list);
  }

  return rows.map((row) => {
    const id = String(row.id ?? "");
    return {
      id,
      order_number: String(row.order_number ?? ""),
      status: String(row.status ?? "pending"),
      payment_status: String(row.payment_status ?? "unpaid"),
      subtotal: numberOr(row.subtotal),
      zone_base_fee: numberOr(row.zone_base_fee),
      distance_surcharge: numberOr(row.distance_surcharge),
      platform_fee: numberOr(row.platform_fee),
      total_payable: numberOr(row.total_payable),
      discount_amount: numberOr(row.discount_amount),
      promo_code: stringOrNull(row.promo_code),
      delivery_address: String(row.delivery_address ?? ""),
      created_at: typeof row.created_at === "string" ? row.created_at : "",
      items: itemsByOrder.get(id) ?? [],
    };
  });
}
