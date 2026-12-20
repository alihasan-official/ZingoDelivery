export type ZingoRole = "customer" | "admin" | "rider";

export type RiderProfile = {
  id: string;
  full_name: string | null;
  phone: string | null;
  role: ZingoRole;
  is_active: boolean;
  is_available: boolean;
  default_zone_id: string | null;
};

export type ZoneSummary = {
  id: string;
  name: string;
};

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready_for_pickup"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export type ItemLine = {
  id: string;
  name: string;
  quantity: number;
  item_status: string;
  purchased_at: string | null;
};

export type PickupStop = {
  kind: "supplier";
  label: string;
  area: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  items: ItemLine[];
  stop_key: string | null;
  completed_at: string | null;
  completed: boolean;
};

export type RiderPoolOrder = {
  id: string;
  order_number: string;
  status: OrderStatus;
  created_at: string;
  total_payable: number;
  rider_cost: number;
  distance_km: number;
  delivery_address: string;
  customer_name: string;
  customer_phone: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  zone_name: string;
  origin_lat: number | null;
  origin_lng: number | null;
  item_count: number;
  pickup_stops: PickupStop[];
  items: ItemLine[];
  /** Set only when the server-side proximity RPC (migration 057) is applied. */
  pickup_distance_km?: number | null;
  delivery_distance_km?: number | null;
  nearest_distance_km?: number | null;
  nearest_kind?: "pickup" | "delivery" | null;
};

export type RiderActiveOrder = {
  id: string;
  order_number: string;
  status: OrderStatus;
  created_at: string;
  total_payable: number;
  rider_cost: number;
  distance_km: number;
  delivery_address: string;
  delivery_note: string | null;
  customer_name: string;
  customer_phone: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  zone_name: string;
  origin_lat: number | null;
  origin_lng: number | null;
  pickup_stops: PickupStop[];
  items: ItemLine[];
};

export type RiderDeliveredOrder = {
  id: string;
  order_number: string;
  status: "delivered";
  created_at: string;
  delivered_at: string | null;
  total_payable: number;
  rider_cost: number;
  customer_name: string;
  zone_name: string;
};

export type RiderEarningsSnapshot = {
  today: number;
  yesterday: number;
  week: number;
  month: number;
  deliveries_today: number;
  deliveries_yesterday: number;
  deliveries_week: number;
  deliveries_month: number;
};

export type RiderCashSnapshot = {
  pending_total: number;
  pending_count: number;
  limit: number;
};

export type RiderMyOrdersPayload = {
  active: RiderActiveOrder[];
  delivered_today: RiderDeliveredOrder[];
  earnings: RiderEarningsSnapshot;
  cash: RiderCashSnapshot;
};

export type RiderPayouts = {
  pool: Map<string, number>;
  active: Map<string, number>;
};

export type TripStopStatus =
  | "pending"
  | "arrived"
  | "completed"
  | "failed"
  | "skipped";

export type TripStopKind = "pickup" | "delivery";

export type TripStopLinkedOrder = {
  order_id: string;
  order_number: string;
  items: ItemLine[];
};

export type RiderTripStop = {
  id: string;
  kind: TripStopKind;
  stop_key: string;
  label: string;
  address: string | null;
  area: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  sequence: number;
  status: TripStopStatus;
  eta_minutes: number | null;
  distance_from_prev_km: number;
  cod_amount: number | null;
  completed_at: string | null;
  is_next: boolean;
  locked_reason: string | null;
  orders: TripStopLinkedOrder[];
};

export type RiderTripOrder = {
  id: string;
  order_number: string;
  status: OrderStatus;
  created_at: string;
  total_payable: number;
  rider_cost: number;
  distance_km: number;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
};

export type RiderTrip = {
  id: string;
  status: string;
  zone_name: string;
  created_at: string;
  claimed_at: string | null;
  estimated_distance_km: number;
  estimated_duration_min: number | null;
  total_cod_remaining: number;
  total_payout: number;
  orders: RiderTripOrder[];
  stops: RiderTripStop[];
};

export type RiderOpenTripOrder = {
  id: string;
  order_number: string;
  status: OrderStatus;
  created_at: string;
  total_payable: number;
  distance_km: number;
  customer_name: string;
  delivery_address: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  item_count: number;
  pickup_stop_count: number;
};

export type RiderOpenTrip = {
  id: string;
  status: string;
  rider_id: string | null;
  zone_name: string;
  created_at: string;
  claimed_at: string | null;
  estimated_distance_km: number;
  estimated_duration_min: number | null;
  order_count: number;
  stop_count: number;
  pending_stop_count: number;
  total_cod: number;
  total_payout: number;
  orders: RiderOpenTripOrder[];
};

export type RiderEarningsPeriod = {
  count: number;
  earnings: number;
};

export type RiderRecentDelivery = {
  order_number: string;
  earnings: number;
  collected: number;
  delivered_at: string | null;
};

export type RiderEarningsSummary = {
  today: RiderEarningsPeriod;
  yesterday: RiderEarningsPeriod;
  last7: RiderEarningsPeriod;
  last30: RiderEarningsPeriod;
  pending_cash: number;
  deposited_total: number;
  recent: RiderRecentDelivery[];
};

export type RiderStats = {
  rating_avg: number | null;
  rating_count: number;
  total_deliveries: number;
};

export type RiderIssueCategory =
  | "customer_unavailable"
  | "wrong_address"
  | "item_issue"
  | "payment_issue"
  | "accident"
  | "other";

export type TripStopExceptionType =
  | "wrong_pin"
  | "customer_unavailable"
  | "supplier_closed"
  | "failed";

export type CodDepositRequest = {
  id: string;
  amount: number;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

export type RiderNotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  order_id: string | null;
  is_read: boolean;
  created_at: string;
};

export type IssuedReport = {
  id: string;
  order_id: string;
  category: RiderIssueCategory;
  note: string | null;
  status: string;
  created_at: string;
};

export type RiderHistoryRow = {
  id: string;
  order_number: string;
  total_payable: number;
  rider_cost: number;
  created_at: string;
  delivered_at: string | null;
  delivery_address: string;
  status: OrderStatus;
};

export type Coords = {
  lat: number;
  lng: number;
};

export type RiderLocationState = {
  status: "idle" | "requesting" | "denied" | "ok" | "unavailable";
  coords: Coords | null;
  accuracy_meters: number | null;
  updated_at: number | null;
  error: string | null;
  backgroundActive: boolean;
};

export type RiderPrefs = {
  radiusKm: number;
  alertsEnabled: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  showAllWhenNoLocation: boolean;
};

export type ActionResult = {
  ok: boolean;
  message: string;
};

export type OrderWithDistance = RiderPoolOrder & {
  pickup_distance_km: number | null;
  delivery_distance_km: number | null;
  nearest_distance_km: number | null;
  nearest_kind: "pickup" | "delivery" | null;
  in_radius: boolean;
};

export type TripWithDistance = RiderOpenTrip & {
  distance_km: number | null;
  in_radius: boolean;
};

export type ToastTone = "success" | "error" | "info";

export type ToastMessage = {
  id: number;
  tone: ToastTone;
  message: string;
};
