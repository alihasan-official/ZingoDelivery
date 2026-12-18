import type { DistanceMethod } from "@/lib/delivery/osrm";

export type OrderQuote = {
  subtotal: number;
  discount: number;
  deliveryFee: number;
  platformFee: number;
  total: number;
  distanceKm: number;
  distanceMethod: DistanceMethod;
  freeDelivery: boolean;
  promoCode: string | null;
  promoMessage: string | null;
};

export type QuoteOrderResult =
  | { ok: true; quote: OrderQuote }
  | { ok: false; error: string };
