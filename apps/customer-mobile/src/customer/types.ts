export type CustomerProfile = {
  user_id: string;
  full_name: string | null;
  phone: string | null;
  preferred_language: "en" | "bn";
  status: "active" | "suspended";
  created_at: string;
  updated_at: string;
};

export type CustomerAddress = {
  id: string;
  customer_id: string;
  service_area_id: string | null;
  label: string;
  address_line: string;
  landmark: string | null;
  latitude: number;
  longitude: number;
  contact_name: string | null;
  contact_phone: string | null;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export type ServiceAreaRow = {
  id: string;
  name: string;
  city: string;
  center_lat: number;
  center_lng: number;
  radius_km: number;
  is_active: boolean;
};

export type PricingConfigRow = {
  id: string;
  base_fee: number;
  per_km_fee: number;
  service_fee: number;
  minimum_fee: number;
  max_distance_km: number;
  currency: "BDT";
  is_active: boolean;
};

export type DhPackageCategory =
  | "parcel"
  | "document"
  | "food"
  | "grocery"
  | "medicine"
  | "other";

export type DhOrderRow = {
  id: string;
  order_code: string;
  customer_id: string;
  rider_id: string | null;
  status: string;
  service_area_id: string | null;
  fee_quote_id: string;
  pickup_address_id: string | null;
  dropoff_address_id: string | null;
  pickup_address_text: string;
  dropoff_address_text: string;
  pickup_lat: number | null;
  pickup_lng: number | null;
  dropoff_lat: number | null;
  dropoff_lng: number | null;
  package_description: string;
  package_category: DhPackageCategory;
  package_weight_kg: number | null;
  delivery_fee: number;
  cod_amount: number;
  total_collectable: number;
  payment_method: "cod";
  customer_notes: string | null;
  cancellation_reason: string | null;
  accepted_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type OrderHistoryRow = {
  id: string;
  order_id: string;
  from_status: string | null;
  to_status: string;
  actor_role: "customer" | "rider" | "admin" | "system";
  reason: string | null;
  created_at: string;
};

export type FeedbackRow = {
  id: string;
  order_id: string;
  customer_id: string;
  rider_id: string | null;
  rating: number;
  rider_rating: number | null;
  comment: string | null;
  created_at: string;
};

export type ComplaintCategory =
  | "late_delivery"
  | "damaged_item"
  | "rider_behavior"
  | "payment"
  | "other";

export type ComplaintRow = {
  id: string;
  order_id: string | null;
  customer_id: string;
  category: ComplaintCategory;
  description: string;
  status: "open" | "in_review" | "resolved" | "rejected";
  resolution_note: string | null;
  created_at: string;
  updated_at: string;
};

export type PlaceOrderInput = {
  customerId: string;
  pickupAddress: CustomerAddress;
  dropoffAddress: CustomerAddress;
  serviceAreaId: string;
  packageDescription: string;
  packageCategory: DhPackageCategory;
  packageWeightKg: number | null;
  codAmount: number;
  customerNotes: string;
  distanceKm: number;
  pricing: {
    baseFee: number;
    perKmFee: number;
    serviceFee: number;
    minimumFee: number;
    maxDistanceKm: number;
    pricingVersion: string;
  };
};
