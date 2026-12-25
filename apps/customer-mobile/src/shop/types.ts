export type ShopProduct = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category_id: string | null;
  category_name: string | null;
  category_slug: string | null;
  image_url: string | null;
  unit_label: string;
  selling_price: number;
  available_stock: number;
  status: "published" | "out_of_stock";
  merchant_id: string | null;
  created_at: string;
};

export type ShopCategory = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
};

export type ShopZone = {
  id: string;
  name: string;
  areas_description: string | null;
  is_open: boolean;
  min_order_amount: number;
  free_delivery_min: number | null;
};

export type ShopCartProduct = {
  id: string;
  name: string;
  slug: string;
  price: number;
  imageUrl: string | null;
  unitLabel: string;
  maxStock: number;
};

export type ShopCartLine = ShopCartProduct & { quantity: number };

export type ShopOrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready_for_pickup"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export type ShopOrderItem = {
  id: string;
  order_id: string;
  product_name_snapshot: string;
  quantity: number;
  unit_price: number;
};

export type ShopOrder = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  subtotal: number;
  zone_base_fee: number;
  distance_surcharge: number;
  platform_fee: number;
  total_payable: number;
  discount_amount: number;
  promo_code: string | null;
  delivery_address: string;
  created_at: string;
  items: ShopOrderItem[];
};

export type ShopOrderResult = {
  orderId: string;
  orderNumber: string;
  subtotal: number;
  totalPayable: number;
};

export type PlaceShopOrderInput = {
  customerName: string;
  customerPhone: string;
  zoneId: string;
  deliveryAddress: string;
  deliveryLat: number;
  deliveryLng: number;
  items: Array<{ product_id: string; quantity: number }>;
  deliveryNote?: string;
};
