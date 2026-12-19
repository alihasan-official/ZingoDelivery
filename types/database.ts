export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "customer" | "admin" | "rider" | "merchant" | "support";

export type ProductStatus =
  | "draft"
  | "published"
  | "out_of_stock"
  | "unavailable"
  | "discontinued";

export type InventorySourceType = "own" | "supplier";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready_for_pickup"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export type PaymentStatus = "unpaid" | "collected_by_rider" | "deposited";

export type FulfillmentStatus = "pending" | "sourced" | "packed";

export type CodLedgerStatus = "pending_deposit" | "reconciled";

export type ReturnRequestType = "cancellation" | "return";

export type ReturnRequestStatus =
  | "requested"
  | "approved"
  | "rejected"
  | "refunded";

export type ProfileRow = {
  id: string;
  full_name: string | null;
  phone: string | null;
  role: UserRole;
  default_address: string | null;
  default_zone_id: string | null;
  is_active: boolean;
  is_available: boolean;
  created_at: string;
};

export type ProfileInsert = {
  id: string;
  full_name?: string | null;
  phone?: string | null;
  role?: UserRole;
  default_address?: string | null;
  default_zone_id?: string | null;
  is_active?: boolean;
  is_available?: boolean;
  created_at?: string;
};

export type ProfileUpdate = Partial<ProfileRow>;

export type ZoneRow = {
  id: string;
  name: string;
  areas_description: string | null;
  is_open: boolean;
  base_fee: number;
  per_km_rate: number;
  min_order_amount: number;
  free_delivery_min: number | null;
  created_at: string;
};

export type ZoneInsert = {
  id?: string;
  name: string;
  areas_description?: string | null;
  is_open?: boolean;
  base_fee?: number;
  per_km_rate?: number;
  min_order_amount?: number;
  free_delivery_min?: number | null;
  created_at?: string;
};

export type ZoneUpdate = Partial<ZoneRow>;

export type SupplierRow = {
  id: string;
  name: string;
  phone: string | null;
  area: string | null;
  notes: string | null;
  lat: number | null;
  lng: number | null;
  is_active: boolean;
  created_at: string;
};

export type SupplierInsert = {
  id?: string;
  name: string;
  phone?: string | null;
  area?: string | null;
  notes?: string | null;
  lat?: number | null;
  lng?: number | null;
  is_active?: boolean;
  created_at?: string;
};

export type SupplierUpdate = Partial<SupplierRow>;

export type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  description: string | null;
  image_url: string | null;
  is_featured: boolean;
  sort_order: number;
  is_active: boolean;
  taxonomy_key: string | null;
  updated_at: string;
};

export type CategoryInsert = {
  id?: string;
  name: string;
  slug: string;
  parent_id?: string | null;
  description?: string | null;
  image_url?: string | null;
  is_featured?: boolean;
  sort_order?: number;
  is_active?: boolean;
  taxonomy_key?: string | null;
  updated_at?: string;
};

export type CategoryUpdate = Partial<CategoryRow>;

export type ProductRow = {
  id: string;
  sku: string | null;
  name: string;
  slug: string;
  description: string | null;
  category_id: string | null;
  image_url: string | null;
  unit_label: string;
  selling_price: number;
  status: ProductStatus;
  low_stock_threshold: number;
  brand: string | null;
  tags: string[];
  image_sha256: string | null;
  import_batch_id: string | null;
  source_key: string | null;
  merged_into_product_id: string | null;
  merchant_id: string | null;
  created_at: string;
};

export type ProductInsert = {
  id?: string;
  sku?: string | null;
  name: string;
  slug: string;
  description?: string | null;
  category_id?: string | null;
  image_url?: string | null;
  unit_label?: string;
  selling_price: number;
  status?: ProductStatus;
  low_stock_threshold?: number;
  brand?: string | null;
  tags?: string[];
  image_sha256?: string | null;
  import_batch_id?: string | null;
  source_key?: string | null;
  merged_into_product_id?: string | null;
  merchant_id?: string | null;
  created_at?: string;
};

export type ProductUpdate = Partial<ProductRow>;

export type InventorySourceRow = {
  id: string;
  product_id: string;
  source_type: InventorySourceType;
  supplier_id: string | null;
  purchase_cost: number;
  stock_qty: number;
  reserved_qty: number;
  updated_at: string;
};

export type InventorySourceInsert = {
  id?: string;
  product_id: string;
  source_type: InventorySourceType;
  supplier_id?: string | null;
  purchase_cost: number;
  stock_qty?: number;
  reserved_qty?: number;
  updated_at?: string;
};

export type InventorySourceUpdate = Partial<InventorySourceRow>;

export type OrderRow = {
  id: string;
  order_number: string;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  zone_id: string | null;
  delivery_address: string;
  delivery_note: string | null;
  delivery_lat: number | null;
  delivery_lng: number | null;
  distance_km: number;
  distance_method: string;
  subtotal: number;
  zone_base_fee: number;
  distance_surcharge: number;
  platform_fee: number;
  total_payable: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  merchant_id: string | null;
  promo_code: string | null;
  discount_amount: number;
  merchant_prep_minutes: number | null;
  merchant_note: string | null;
  accepted_at: string | null;
  rider_id: string | null;
  trip_id: string | null;
  rider_lat: number | null;
  rider_lng: number | null;
  rider_location_updated_at: string | null;
  ready_at: string | null;
  pool_notified_at: string | null;
  auto_batch_available_at: string | null;
  auto_batch_excluded: boolean;
  rider_cost: number;
  packaging_cost: number;
  admin_notes: string | null;
  proof_photo_path: string | null;
  proof_attached_at: string | null;
  created_at: string;
  delivered_at: string | null;
};

export type OrderInsert = {
  id?: string;
  order_number: string;
  customer_id?: string | null;
  customer_name: string;
  customer_phone: string;
  zone_id?: string | null;
  delivery_address: string;
  delivery_note?: string | null;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  distance_km?: number;
  distance_method?: string;
  subtotal: number;
  zone_base_fee: number;
  distance_surcharge: number;
  platform_fee?: number;
  total_payable: number;
  status?: OrderStatus;
  payment_status?: PaymentStatus;
  merchant_id?: string | null;
  promo_code?: string | null;
  discount_amount?: number;
  merchant_prep_minutes?: number | null;
  merchant_note?: string | null;
  accepted_at?: string | null;
  rider_id?: string | null;
  rider_lat?: number | null;
  rider_lng?: number | null;
  rider_location_updated_at?: string | null;
  ready_at?: string | null;
  pool_notified_at?: string | null;
  auto_batch_available_at?: string | null;
  auto_batch_excluded?: boolean;
  rider_cost?: number;
  packaging_cost?: number;
  admin_notes?: string | null;
  proof_photo_path?: string | null;
  proof_attached_at?: string | null;
  created_at?: string;
  delivered_at?: string | null;
};

export type OrderUpdate = Partial<OrderRow>;

export type OrderStatusEventRow = {
  id: string;
  order_id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  actor_id: string | null;
  created_at: string;
};

export type OrderStatusEventInsert = {
  id?: string;
  order_id: string;
  from_status?: OrderStatus | null;
  to_status: OrderStatus;
  actor_id?: string | null;
  created_at?: string;
};

export type OrderStatusEventUpdate = Partial<OrderStatusEventRow>;

export type AddressLabel = "Home" | "Work" | "Other";

export type UserAddressRow = {
  id: string;
  user_id: string;
  label: AddressLabel;
  recipient_name: string;
  phone: string;
  address_text: string;
  zone_id: string | null;
  lat: number | null;
  lng: number | null;
  delivery_note: string | null;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export type UserAddressInsert = {
  id?: string;
  user_id: string;
  label?: AddressLabel;
  recipient_name: string;
  phone: string;
  address_text: string;
  zone_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  delivery_note?: string | null;
  is_default?: boolean;
  created_at?: string;
  updated_at?: string;
};

export type UserAddressUpdate = Partial<UserAddressRow>;

export type ProductFavoriteRow = {
  id: string;
  user_id: string;
  product_id: string;
  created_at: string;
};

export type ProductFavoriteInsert = {
  id?: string;
  user_id: string;
  product_id: string;
  created_at?: string;
};

export type ProductFavoriteUpdate = Partial<ProductFavoriteRow>;

export type SupportTicketStatus = "open" | "in_progress" | "resolved" | "closed";

export type SupportPriority = "low" | "normal" | "high" | "urgent";

export type SupportTicketCategory =
  | "general"
  | "order"
  | "delivery"
  | "refund"
  | "payment"
  | "account";

export type SupportTicketRow = {
  id: string;
  customer_id: string;
  order_id: string | null;
  subject: string;
  status: SupportTicketStatus;
  assigned_to: string | null;
  priority: SupportPriority;
  category: string;
  created_at: string;
  updated_at: string;
};

export type SupportTicketInsert = {
  id?: string;
  customer_id: string;
  order_id?: string | null;
  subject: string;
  status?: SupportTicketStatus;
  assigned_to?: string | null;
  priority?: SupportPriority;
  category?: string;
  created_at?: string;
  updated_at?: string;
};

export type SupportTicketUpdate = Partial<SupportTicketRow>;

export type SupportMessageRow = {
  id: string;
  ticket_id: string;
  sender_id: string;
  sender_role: UserRole;
  body: string;
  is_internal: boolean;
  created_at: string;
};

export type SupportMessageInsert = {
  id?: string;
  ticket_id: string;
  sender_id: string;
  sender_role: UserRole;
  body: string;
  is_internal?: boolean;
  created_at?: string;
};

export type SupportMessageUpdate = Partial<SupportMessageRow>;

export type NotificationType =
  | "order_status"
  | "support_reply"
  | "support_new"
  | "system";

export type NotificationRow = {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  order_id: string | null;
  ticket_id: string | null;
  is_read: boolean;
  created_at: string;
};

export type NotificationInsert = {
  id?: string;
  user_id: string;
  type?: NotificationType;
  title: string;
  body?: string;
  order_id?: string | null;
  ticket_id?: string | null;
  is_read?: boolean;
  created_at?: string;
};

export type NotificationUpdate = Partial<NotificationRow>;

export type OrderReviewRow = {
  id: string;
  order_id: string;
  customer_id: string;
  overall_rating: number;
  rider_rating: number | null;
  comment: string | null;
  created_at: string;
};

export type OrderReviewInsert = {
  id?: string;
  order_id: string;
  customer_id: string;
  overall_rating: number;
  rider_rating?: number | null;
  comment?: string | null;
  created_at?: string;
};

export type OrderReviewUpdate = Partial<OrderReviewRow>;

export type CodDepositRequestStatus = "pending" | "approved" | "rejected";

export type CodDepositRequestRow = {
  id: string;
  rider_id: string;
  amount: number;
  note: string | null;
  status: CodDepositRequestStatus;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CodDepositRequestInsert = {
  id?: string;
  rider_id: string;
  amount: number;
  note?: string | null;
  status?: CodDepositRequestStatus;
  reviewed_by?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type CodDepositRequestUpdate = Partial<CodDepositRequestRow>;

export type RiderIssueCategory =
  | "customer_unavailable"
  | "wrong_address"
  | "item_issue"
  | "payment_issue"
  | "accident"
  | "other";

export type RiderIssueReportRow = {
  id: string;
  rider_id: string;
  order_id: string;
  category: RiderIssueCategory;
  note: string | null;
  status: "open" | "resolved";
  created_at: string;
};

export type RiderIssueReportInsert = {
  id?: string;
  rider_id: string;
  order_id: string;
  category: RiderIssueCategory;
  note?: string | null;
  status?: "open" | "resolved";
  created_at?: string;
};

export type RiderIssueReportUpdate = Partial<RiderIssueReportRow>;

export type OrderItemRow = {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  quantity: number;
  unit_price: number;
  item_status?: string;
  purchased_at?: string | null;
};

export type OrderItemInsert = {
  id?: string;
  order_id: string;
  product_id?: string | null;
  product_name_snapshot: string;
  quantity: number;
  unit_price: number;
};

export type OrderItemUpdate = Partial<OrderItemRow>;

export type FulfillmentTaskRow = {
  id: string;
  order_id: string;
  order_item_id: string;
  inventory_source_id: string | null;
  product_id: string | null;
  source_type: InventorySourceType;
  supplier_id: string | null;
  quantity: number;
  unit_purchase_cost: number;
  status: FulfillmentStatus;
  updated_at: string;
};

export type FulfillmentTaskInsert = {
  id?: string;
  order_id: string;
  order_item_id: string;
  inventory_source_id?: string | null;
  product_id?: string | null;
  source_type: InventorySourceType;
  supplier_id?: string | null;
  quantity: number;
  unit_purchase_cost: number;
  status?: FulfillmentStatus;
  updated_at?: string;
};

export type FulfillmentTaskUpdate = Partial<FulfillmentTaskRow>;

export type CodLedgerRow = {
  id: string;
  order_id: string;
  rider_id: string | null;
  expected_amount: number;
  collected_amount: number;
  deposited_amount: number;
  status: CodLedgerStatus;
  reconciled_by: string | null;
  reconciled_at: string | null;
  created_at: string;
};

export type CodLedgerInsert = {
  id?: string;
  order_id: string;
  rider_id?: string | null;
  expected_amount: number;
  collected_amount: number;
  deposited_amount?: number;
  status?: CodLedgerStatus;
  reconciled_by?: string | null;
  reconciled_at?: string | null;
  created_at?: string;
};

export type CodLedgerUpdate = Partial<CodLedgerRow>;

export type ReturnRequestRow = {
  id: string;
  order_id: string;
  customer_id: string | null;
  type: ReturnRequestType;
  reason: string;
  proof_image_url: string | null;
  status: ReturnRequestStatus;
  refund_amount: number;
  admin_decision_note: string | null;
  created_at: string;
};

export type ReturnRequestInsert = {
  id?: string;
  order_id: string;
  customer_id?: string | null;
  type: ReturnRequestType;
  reason: string;
  proof_image_url?: string | null;
  status?: ReturnRequestStatus;
  refund_amount?: number;
  admin_decision_note?: string | null;
  created_at?: string;
};

export type ReturnRequestUpdate = Partial<ReturnRequestRow>;

export type PublicProductViewRow = {
  id: string;
  sku: string | null;
  name: string;
  slug: string;
  description: string | null;
  category_id: string | null;
  category_name: string | null;
  category_slug: string | null;
  image_url: string | null;
  unit_label: string;
  selling_price: number;
  status: ProductStatus;
  low_stock_threshold: number;
  created_at: string;
  available_stock: number;
  merchant_id: string | null;
};

export type CatalogImportBatchStatus =
  | "mapping"
  | "queued"
  | "processing"
  | "review"
  | "completed"
  | "failed"
  | "cancelled";

export type CatalogImportEntryStatus =
  | "pending"
  | "processing"
  | "draft_ready"
  | "duplicate"
  | "failed"
  | "skipped";

export type CatalogImportBatchRow = {
  id: string;
  created_by: string | null;
  archive_name: string;
  archive_path: string;
  archive_size: number;
  archive_sha256: string;
  status: CatalogImportBatchStatus;
  source_category_name: string;
  ai_enabled: boolean;
  total_entries: number;
  processed_images: number;
  failed_images: number;
  duplicate_images: number;
  error: string | null;
  source_provider: string | null;
  source_links_count: number;
  source_match_stage: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

export type CatalogImportBatchInsert = {
  id?: string;
  created_by?: string | null;
  archive_name: string;
  archive_path: string;
  archive_size: number;
  archive_sha256: string;
  status?: CatalogImportBatchStatus;
  source_category_name: string;
  ai_enabled?: boolean;
  total_entries?: number;
  processed_images?: number;
  failed_images?: number;
  duplicate_images?: number;
  error?: string | null;
  source_provider?: string | null;
  source_links_count?: number;
  source_match_stage?: string | null;
  created_at?: string;
  updated_at?: string;
  completed_at?: string | null;
};

export type CatalogImportSourceProductRow = {
  id: string;
  batch_id: string;
  external_id: string;
  source_url: string;
  name: string;
  price: number;
  compare_at_price: number | null;
  currency: string;
  description: string | null;
  tags: string[];
  category_path: string | null;
  images: Json;
  image_hashes: Json | null;
  available: boolean;
  explicit_entry_path: string | null;
  created_at: string;
  updated_at: string;
};

export type CatalogImportSourceProductInsert = {
  id?: string;
  batch_id: string;
  external_id: string;
  source_url: string;
  name: string;
  price?: number;
  compare_at_price?: number | null;
  currency?: string;
  description?: string | null;
  tags?: string[];
  category_path?: string | null;
  images?: Json;
  image_hashes?: Json | null;
  available?: boolean;
  explicit_entry_path?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type CatalogImportSourceProductUpdate =
  Partial<CatalogImportSourceProductRow>;

export type CatalogImportBatchUpdate = Partial<CatalogImportBatchRow>;

export type CatalogImportEntryRow = {
  id: string;
  batch_id: string;
  file_path: string;
  zip_entry_path: string;
  file_name: string;
  category_path: string;
  category_id: string | null;
  file_size: number;
  mime_type: string | null;
  image_width: number | null;
  image_height: number | null;
  source_sha256: string | null;
  public_url: string | null;
  product_id: string | null;
  source_product_id: string | null;
  match_kind: string | null;
  match_score: number | null;
  status: CatalogImportEntryStatus;
  attempts: number;
  error: string | null;
  created_at: string;
  updated_at: string;
  processed_at: string | null;
};

export type CatalogImportEntryInsert = {
  id?: string;
  batch_id: string;
  file_path: string;
  zip_entry_path: string;
  file_name: string;
  category_path: string;
  category_id?: string | null;
  file_size?: number;
  mime_type?: string | null;
  image_width?: number | null;
  image_height?: number | null;
  source_sha256?: string | null;
  public_url?: string | null;
  product_id?: string | null;
  source_product_id?: string | null;
  match_kind?: string | null;
  match_score?: number | null;
  status?: CatalogImportEntryStatus;
  attempts?: number;
  error?: string | null;
  created_at?: string;
  updated_at?: string;
  processed_at?: string | null;
};

export type CatalogImportEntryUpdate = Partial<CatalogImportEntryRow>;

export type WebsiteImportJobType = "scan" | "import" | "sync";

export type WebsiteImportJobStatus =
  | "queued"
  | "discovering"
  | "extracting"
  | "review"
  | "importing"
  | "completed"
  | "failed"
  | "cancelled";

export type WebsiteImportDiscoveryMode =
  | "auto"
  | "shopify"
  | "woocommerce"
  | "generic";

export type WebsiteImportAuthType = "none" | "basic" | "bearer" | "header";

export type WebsiteImportProductStatus =
  | "ready"
  | "importing"
  | "imported"
  | "failed"
  | "skipped"
  | "missing";

export type WebsiteImportPageKind =
  | "home"
  | "category"
  | "product"
  | "sitemap"
  | "shopify_products"
  | "shopify_collections"
  | "woo_products"
  | "woo_categories"
  | "api_products";

export type WebsiteImportSourceRow = {
  id: string;
  created_by: string | null;
  label: string | null;
  source_url: string;
  source_host: string;
  discovery_mode: WebsiteImportDiscoveryMode;
  auth_type: WebsiteImportAuthType;
  auth_username: string | null;
  auth_header_name: string | null;
  auth_secret_encrypted: string | null;
  user_agent: string | null;
  authorization_confirmed_at: string | null;
  authorization_confirmed_by: string | null;
  respect_robots: boolean;
  include_out_of_stock: boolean;
  download_images: boolean;
  max_images_per_product: number;
  max_categories: number;
  max_products: number;
  max_pages: number;
  request_delay_ms: number;
  default_product_status: "draft" | "published";
  currency: string;
  currency_rate: number;
  price_markup_percent: number;
  default_category_id: string | null;
  auto_sync_enabled: boolean;
  sync_interval_hours: number;
  sync_create_new: boolean;
  sync_update_price: boolean;
  sync_update_details: boolean;
  sync_update_images: boolean;
  next_sync_at: string | null;
  last_scan_at: string | null;
  last_sync_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type WebsiteImportSourceInsert = {
  id?: string;
  created_by?: string | null;
  label?: string | null;
  source_url: string;
  source_host: string;
  discovery_mode?: WebsiteImportDiscoveryMode;
  auth_type?: WebsiteImportAuthType;
  auth_username?: string | null;
  auth_header_name?: string | null;
  auth_secret_encrypted?: string | null;
  user_agent?: string | null;
  authorization_confirmed_at?: string | null;
  authorization_confirmed_by?: string | null;
  respect_robots?: boolean;
  include_out_of_stock?: boolean;
  download_images?: boolean;
  max_images_per_product?: number;
  max_categories?: number;
  max_products?: number;
  max_pages?: number;
  request_delay_ms?: number;
  default_product_status?: "draft" | "published";
  currency?: string;
  currency_rate?: number;
  price_markup_percent?: number;
  default_category_id?: string | null;
  auto_sync_enabled?: boolean;
  sync_interval_hours?: number;
  sync_create_new?: boolean;
  sync_update_price?: boolean;
  sync_update_details?: boolean;
  sync_update_images?: boolean;
  next_sync_at?: string | null;
  last_scan_at?: string | null;
  last_sync_at?: string | null;
  last_error?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type WebsiteImportSourceUpdate = Partial<WebsiteImportSourceRow>;

export type WebsiteImportSettingsRow = {
  id: number;
  cron_secret: string;
  site_url: string | null;
  last_cron_at: string | null;
  last_cron_ok: boolean | null;
  last_cron_detail: string | null;
  /** Verified server key used by the unattended worker; never sent to clients. */
  service_key: string | null;
  service_key_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WebsiteImportSettingsInsert = {
  id?: number;
  cron_secret?: string;
  site_url?: string | null;
  last_cron_at?: string | null;
  last_cron_ok?: boolean | null;
  last_cron_detail?: string | null;
  service_key?: string | null;
  service_key_at?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type WebsiteImportSettingsUpdate =
  Partial<WebsiteImportSettingsRow>;

export type WebsiteImportJobRow = {
  id: string;
  source_id: string;
  created_by: string | null;
  job_type: WebsiteImportJobType;
  parent_job_id: string | null;
  status: WebsiteImportJobStatus;
  stage: string | null;
  platform: string | null;
  progress: number;
  pages_fetched: number;
  pages_failed: number;
  categories_found: number;
  products_found: number;
  images_found: number;
  total_products: number;
  processed_products: number;
  imported_products: number;
  updated_products: number;
  failed_products: number;
  skipped_products: number;
  error: string | null;
  summary: string | null;
  settings: Json;
  lease_token: string | null;
  lease_expires_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WebsiteImportJobInsert = {
  id?: string;
  source_id: string;
  created_by?: string | null;
  job_type?: WebsiteImportJobType;
  parent_job_id?: string | null;
  status?: WebsiteImportJobStatus;
  stage?: string | null;
  platform?: string | null;
  progress?: number;
  pages_fetched?: number;
  pages_failed?: number;
  categories_found?: number;
  products_found?: number;
  images_found?: number;
  total_products?: number;
  processed_products?: number;
  imported_products?: number;
  updated_products?: number;
  failed_products?: number;
  skipped_products?: number;
  error?: string | null;
  summary?: string | null;
  settings?: Json;
  lease_token?: string | null;
  lease_expires_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type WebsiteImportJobUpdate = Partial<WebsiteImportJobRow>;

export type WebsiteImportCategoryRow = {
  id: string;
  job_id: string;
  parent_id: string | null;
  external_id: string | null;
  source_path: string;
  name: string;
  source_url: string | null;
  image_url: string | null;
  description: string | null;
  depth: number;
  product_count: number;
  selected: boolean;
  zingo_category_id: string | null;
  created_at: string;
  updated_at: string;
};

export type WebsiteImportCategoryInsert = {
  id?: string;
  job_id: string;
  parent_id?: string | null;
  external_id?: string | null;
  source_path: string;
  name: string;
  source_url?: string | null;
  image_url?: string | null;
  description?: string | null;
  depth?: number;
  product_count?: number;
  selected?: boolean;
  zingo_category_id?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type WebsiteImportCategoryUpdate = Partial<WebsiteImportCategoryRow>;

export type WebsiteImportPageRow = {
  id: string;
  job_id: string;
  category_id: string | null;
  url: string;
  kind: WebsiteImportPageKind;
  status: "pending" | "processing" | "done" | "failed" | "skipped";
  depth: number;
  attempts: number;
  http_status: number | null;
  error: string | null;
  fetched_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WebsiteImportPageInsert = {
  id?: string;
  job_id: string;
  category_id?: string | null;
  url: string;
  kind?: WebsiteImportPageKind;
  status?: "pending" | "processing" | "done" | "failed" | "skipped";
  depth?: number;
  attempts?: number;
  http_status?: number | null;
  error?: string | null;
  fetched_at?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type WebsiteImportPageUpdate = Partial<WebsiteImportPageRow>;

export type WebsiteImportProductRow = {
  id: string;
  job_id: string;
  category_id: string | null;
  source_url: string;
  external_id: string | null;
  name: string;
  description: string | null;
  brand: string | null;
  sku: string | null;
  price: number;
  compare_at_price: number | null;
  currency: string;
  availability: string | null;
  tags: string[];
  source_collections: string[];
  images: Json;
  attributes: Json;
  variations: Json;
  selected: boolean;
  status: WebsiteImportProductStatus;
  imported_product_id: string | null;
  importing_job_id: string | null;
  source_hash: string | null;
  error: string | null;
  attempts: number;
  next_retry_at: string | null;
  discovered_at: string;
  imported_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WebsiteImportProductInsert = {
  id?: string;
  job_id: string;
  category_id?: string | null;
  source_url: string;
  external_id?: string | null;
  name: string;
  description?: string | null;
  brand?: string | null;
  sku?: string | null;
  price?: number;
  compare_at_price?: number | null;
  currency?: string;
  availability?: string | null;
  tags?: string[];
  source_collections?: string[];
  images?: Json;
  attributes?: Json;
  variations?: Json;
  selected?: boolean;
  status?: WebsiteImportProductStatus;
  imported_product_id?: string | null;
  importing_job_id?: string | null;
  source_hash?: string | null;
  error?: string | null;
  attempts?: number;
  next_retry_at?: string | null;
  discovered_at?: string;
  imported_at?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type WebsiteImportProductUpdate = Partial<WebsiteImportProductRow>;

export type WebsiteImportProductLinkRow = {
  id: string;
  source_id: string;
  external_key: string;
  source_url: string;
  product_id: string;
  last_seen_at: string;
  last_synced_at: string | null;
  last_hash: string | null;
  last_price: number | null;
  sync_status: "active" | "missing" | "error";
  error: string | null;
  created_at: string;
  updated_at: string;
};

export type WebsiteImportProductLinkInsert = {
  id?: string;
  source_id: string;
  external_key: string;
  source_url: string;
  product_id: string;
  last_seen_at?: string;
  last_synced_at?: string | null;
  last_hash?: string | null;
  last_price?: number | null;
  sync_status?: "active" | "missing" | "error";
  error?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type WebsiteImportProductLinkUpdate =
  Partial<WebsiteImportProductLinkRow>;

export type WebsiteImportEventRow = {
  id: number;
  job_id: string;
  level: "info" | "success" | "warn" | "error";
  message: string;
  created_at: string;
};

export type WebsiteImportEventInsert = {
  id?: number;
  job_id: string;
  level?: "info" | "success" | "warn" | "error";
  message: string;
  created_at?: string;
};

export type WebsiteImportEventUpdate = Partial<WebsiteImportEventRow>;

export type ProductGalleryImageRow = {
  id: string;
  product_id: string;
  image_url: string;
  source_url: string | null;
  alt: string | null;
  sort_order: number;
  is_primary: boolean;
  created_at: string;
};

export type ProductGalleryImageInsert = {
  id?: string;
  product_id: string;
  image_url: string;
  source_url?: string | null;
  alt?: string | null;
  sort_order?: number;
  is_primary?: boolean;
  created_at?: string;
};

export type ProductGalleryImageUpdate = Partial<ProductGalleryImageRow>;

export type ProductVariantRow = {
  id: string;
  product_id: string;
  source_variant_id: string | null;
  name: string;
  sku: string | null;
  price: number | null;
  compare_at_price: number | null;
  attributes: Json;
  image_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type ProductVariantInsert = {
  id?: string;
  product_id: string;
  source_variant_id?: string | null;
  name: string;
  sku?: string | null;
  price?: number | null;
  compare_at_price?: number | null;
  attributes?: Json;
  image_url?: string | null;
  is_active?: boolean;
  sort_order?: number;
  created_at?: string;
  updated_at?: string;
};

export type ProductVariantUpdate = Partial<ProductVariantRow>;

export type ProductAttributeRow = {
  id: string;
  product_id: string;
  name: string;
  value: string;
  sort_order: number;
  created_at: string;
};

export type ProductAttributeInsert = {
  id?: string;
  product_id: string;
  name: string;
  value: string;
  sort_order?: number;
  created_at?: string;
};

export type ProductAttributeUpdate = Partial<ProductAttributeRow>;

export type StorefrontSectionType =
  | "banner_carousel"
  | "featured_categories"
  | "category_grid"
  | "product_rail";

export type StorefrontBannerRow = {
  id: string;
  title: string;
  subtitle: string | null;
  cta_label: string | null;
  image_url: string;
  link_url: string | null;
  sort_order: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
};

export type StorefrontBannerInsert = {
  id?: string;
  title: string;
  subtitle?: string | null;
  cta_label?: string | null;
  image_url: string;
  link_url?: string | null;
  sort_order?: number;
  is_active?: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type StorefrontBannerUpdate = Partial<StorefrontBannerRow>;

export type StorefrontSectionRow = {
  id: string;
  section_key: string;
  title: string;
  subtitle: string | null;
  section_type: StorefrontSectionType;
  config: Json;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type StorefrontSectionInsert = {
  id?: string;
  section_key: string;
  title: string;
  subtitle?: string | null;
  section_type: StorefrontSectionType;
  config?: Json;
  sort_order?: number;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
};

export type StorefrontSectionUpdate = Partial<StorefrontSectionRow>;

export type CategoryProductCount = {
  category_id: string;
  product_count: number;
};

export type CatalogCleanupMode = "full" | "categories" | "products";

export type CatalogCleanupRunRow = {
  id: string;
  created_by: string | null;
  mode: CatalogCleanupMode;
  summary: Json;
  created_at: string;
};

export type CatalogCleanupRunInsert = {
  id?: string;
  created_by?: string | null;
  mode?: CatalogCleanupMode;
  summary?: Json;
  created_at?: string;
};

export type CatalogCleanupRunUpdate = Partial<CatalogCleanupRunRow>;

export type AdminUserRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
};

export type RiderPickupItem = {
  id?: string;
  name: string;
  quantity: number;
  item_status?: string;
  purchased_at?: string | null;
};

export type RiderPickupStop = {
  kind: "supplier";
  label: string;
  area: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  items: RiderPickupItem[];
  /** Stable per-order stop key (migration 014): "supplier:<id>". */
  stop_key?: string | null;
  completed_at?: string | null;
  completed?: boolean;
};

export type RiderPickupCompletionRow = {
  id: string;
  order_id: string;
  rider_id: string;
  stop_key: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RiderPickupCompletionInsert = {
  id?: string;
  order_id: string;
  rider_id: string;
  stop_key: string;
  completed_at?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type RiderPickupCompletionUpdate = Partial<RiderPickupCompletionRow>;

export type PushSubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth_secret: string;
  user_agent: string | null;
  is_active: boolean;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
};

export type PushSubscriptionInsert = {
  id?: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth_secret: string;
  user_agent?: string | null;
  is_active?: boolean;
  last_seen_at?: string;
  created_at?: string;
  updated_at?: string;
};

export type PushSubscriptionUpdate = Partial<PushSubscriptionRow>;

export type AutomationSettingsRow = {
  id: number;
  enabled: boolean;
  wait_minutes: number;
  max_orders: number;
  max_pin_km: number;
  unclaimed_expiry_minutes: number;
  updated_by: string | null;
  updated_at: string;
};

export type AutomationRunRow = {
  id: string;
  source: "cron" | "admin";
  status: "running" | "completed" | "failed" | "skipped";
  candidates_count: number;
  trips_created: number;
  expired_count: number;
  held_count: number;
  singles_notified: number;
  summary: Json;
  error: string | null;
  started_at: string;
  finished_at: string | null;
};

export type AutoDispatchCandidateKind =
  | "batch"
  | "immediate_single"
  | "released_single";

export type AutoDispatchOutboxRow = {
  id: string;
  kind: "trip" | "single";
  trip_id: string | null;
  order_id: string | null;
  cod_snapshot: number;
  order_numbers: string;
  zone_name: string;
  created_at: string;
  sent_at: string | null;
  attempt_count: number;
  next_attempt_at: string;
};

export type AutoDispatchCandidate = {
  id: string;
  order_number: string;
  candidate_kind: AutoDispatchCandidateKind;
  status: OrderStatus;
  created_at: string;
  ready_at: string | null;
  zone_id: string | null;
  zone_name: string;
  customer_name: string;
  delivery_address: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  total_payable: number;
  pool_notified_at: string | null;
  pickup_stop_keys: string[];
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
  item_count: number;
  pickup_stops: RiderPickupStop[];
  items: RiderPickupItem[];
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
  pickup_stops: RiderPickupStop[];
  items: RiderPickupItem[];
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

export type RiderEarningsSummary = {
  today: number;
  yesterday: number;
  week: number;
  month: number;
  deliveries_today: number;
  deliveries_yesterday: number;
  deliveries_week: number;
  deliveries_month: number;
};

export type RiderLocationRow = {
  rider_id: string;
  latitude: number;
  longitude: number;
  accuracy_meters: number | null;
  heading_degrees: number | null;
  speed_mps: number | null;
  updated_at: string;
  session_id: string | null;
  sequence_number: number;
  captured_at: string | null;
};

export type RiderLocationInsert = {
  rider_id: string;
  latitude: number;
  longitude: number;
  accuracy_meters?: number | null;
  heading_degrees?: number | null;
  speed_mps?: number | null;
  updated_at?: string;
  session_id?: string | null;
  sequence_number?: number;
};

export type RiderLocationUpdate = Partial<RiderLocationRow>;

export type RiderCashSummary = {
  pending_total: number;
  pending_count: number;
  limit: number;
};

export type RiderMyOrdersPayload = {
  active: RiderActiveOrder[];
  delivered_today: RiderDeliveredOrder[];
  earnings: RiderEarningsSummary;
  cash: RiderCashSummary;
};

export type LiveOrderTracking = {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  total_payable: number;
  customer_name: string;
  delivery_address: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  zone_name: string | null;
  rider_assigned: boolean;
  rider_id: string | null;
  rider_name: string | null;
  rider_phone: string | null;
  rider_lat: number | null;
  rider_lng: number | null;
  rider_location_updated_at: string | null;
  rider_accuracy_meters: number | null;
  rider_location_source: "live" | "legacy" | null;
  rider_is_stale: boolean;
  trip_id: string | null;
  stops_before_mine: number | null;
  eta_minutes: number | null;
  eta_computed_at: string | null;
  my_stop_status: string | null;
  pickup_state: "not_collected" | "collecting" | "collected" | null;
  created_at: string;
  delivered_at: string | null;
};

export type DeliveryTripRow = {
  id: string;
  rider_id: string | null;
  status: string;
  zone_id: string | null;
  created_by: string | null;
  route_version: number;
  estimated_distance_km: number | null;
  estimated_duration_min: number | null;
  created_at: string;
  claimed_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
};

export type TripOrderRow = {
  trip_id: string;
  order_id: string;
  rider_cost_snapshot: number;
  cod_snapshot: number;
  added_at: string;
};

export type DeliveryStopRow = {
  id: string;
  trip_id: string;
  kind: "pickup" | "delivery";
  stop_key: string;
  label: string;
  address: string | null;
  area: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  order_id: string | null;
  cod_amount: number | null;
  sequence: number;
  sequence_locked: boolean;
  distance_from_prev_km: number | null;
  eta_minutes: number | null;
  status: string;
  completion_key: string | null;
  completed_at: string | null;
  created_at: string;
};

export type TripStopOrderRow = {
  stop_id: string;
  order_id: string;
  items: Json;
};

export type TripEventRow = {
  id: string;
  trip_id: string;
  order_id: string | null;
  stop_id: string | null;
  actor_id: string | null;
  event_type: string;
  detail: Json;
  created_at: string;
};

export type RiderTripStopOrder = {
  order_id: string;
  order_number: string;
  items: RiderPickupItem[];
};

export type RiderTripStop = {
  id: string;
  kind: "pickup" | "delivery";
  stop_key: string;
  label: string;
  address: string | null;
  area: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  sequence: number;
  status: "pending" | "arrived" | "completed" | "failed" | "skipped";
  eta_minutes: number | null;
  distance_from_prev_km: number;
  cod_amount: number | null;
  completed_at: string | null;
  is_next: boolean;
  locked_reason: string | null;
  orders: RiderTripStopOrder[];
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

export type AdminActiveTrip = RiderOpenTrip & {
  rider_name: string | null;
  rider_phone: string | null;
};

export type AdminReadyOrder = {
  id: string;
  order_number: string;
  status: OrderStatus;
  created_at: string;
  total_payable: number;
  distance_km: number;
  customer_name: string;
  delivery_address: string;
  zone_id: string | null;
  zone_name: string;
  item_count: number;
  pickup_stop_count: number;
};

export type AdminTripBoard = {
  ready_orders: AdminReadyOrder[];
  open_trips: RiderOpenTrip[];
  active_trips: AdminActiveTrip[];
};

export type PlaceCodOrderArgs = {
  p_customer_name: string;
  p_customer_phone: string;
  p_zone_id: string;
  p_delivery_address: string;
  p_items: Json;
  p_delivery_lat?: number | null;
  p_delivery_lng?: number | null;
  p_distance_km?: number;
  p_distance_method?: string;
};


export type MerchantRow = {
  id: string;
  owner_id: string;
  store_name: string;
  slug: string;
  description: string | null;
  phone: string | null;
  address: string | null;
  area: string | null;
  logo_url: string | null;
  cover_url: string | null;
  opening_hours: Json;
  prep_time_minutes: number;
  commission_rate: number;
  is_active: boolean;
  is_suspended: boolean;
  created_at: string;
  updated_at: string;
};

export type MerchantInsert = {
  id?: string;
  owner_id: string;
  store_name: string;
  slug: string;
  description?: string | null;
  phone?: string | null;
  address?: string | null;
  area?: string | null;
  logo_url?: string | null;
  cover_url?: string | null;
  opening_hours?: Json;
  prep_time_minutes?: number;
  commission_rate?: number;
  is_active?: boolean;
  is_suspended?: boolean;
  created_at?: string;
  updated_at?: string;
};

export type MerchantUpdate = Partial<MerchantRow>;

export type PromoDiscountType = "percent" | "fixed";

export type PromoRow = {
  id: string;
  code: string;
  description: string | null;
  discount_type: PromoDiscountType;
  discount_value: number;
  min_order_amount: number;
  max_discount: number | null;
  merchant_id: string | null;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit: number | null;
  used_count: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type PromoInsert = {
  id?: string;
  code: string;
  description?: string | null;
  discount_type: PromoDiscountType;
  discount_value: number;
  min_order_amount?: number;
  max_discount?: number | null;
  merchant_id?: string | null;
  is_active?: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  usage_limit?: number | null;
  used_count?: number;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type PromoUpdate = Partial<PromoRow>;

export type PromoRedemptionRow = {
  id: string;
  promo_id: string;
  order_id: string;
  customer_id: string;
  discount_amount: number;
  created_at: string;
};

export type PromoRedemptionInsert = {
  id?: string;
  promo_id: string;
  order_id: string;
  customer_id: string;
  discount_amount: number;
  created_at?: string;
};

export type PromoRedemptionUpdate = Partial<PromoRedemptionRow>;

export type StoreCreditRow = {
  id: string;
  customer_id: string;
  order_id: string | null;
  amount: number;
  reason: string;
  created_by: string | null;
  created_at: string;
};

export type StoreCreditInsert = {
  id?: string;
  customer_id: string;
  order_id?: string | null;
  amount: number;
  reason: string;
  created_by?: string | null;
  created_at?: string;
};

export type StoreCreditUpdate = Partial<StoreCreditRow>;

export type MerchantSettlementStatus = "pending" | "approved" | "paid";

export type MerchantSettlementRow = {
  id: string;
  merchant_id: string;
  period_start: string;
  period_end: string;
  gross_amount: number;
  commission_amount: number;
  net_amount: number;
  status: MerchantSettlementStatus;
  note: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  paid_at: string | null;
  created_at: string;
};

export type MerchantSettlementInsert = {
  id?: string;
  merchant_id: string;
  period_start: string;
  period_end: string;
  gross_amount: number;
  commission_amount: number;
  net_amount: number;
  status?: MerchantSettlementStatus;
  note?: string | null;
  created_by?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  paid_at?: string | null;
  created_at?: string;
};

export type MerchantSettlementUpdate = Partial<MerchantSettlementRow>;

export type AuditLogRow = {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Json;
  created_at: string;
};

export type AuditLogInsert = {
  id?: string;
  actor_id?: string | null;
  actor_role?: string | null;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  metadata?: Json;
  created_at?: string;
};

export type AuditLogUpdate = Partial<AuditLogRow>;

export type Database = {
  public: {
    Tables: {
      merchants: {
        Row: MerchantRow;
        Insert: MerchantInsert;
        Update: MerchantUpdate;
        Relationships: [];
      };
      promos: {
        Row: PromoRow;
        Insert: PromoInsert;
        Update: PromoUpdate;
        Relationships: [];
      };
      promo_redemptions: {
        Row: PromoRedemptionRow;
        Insert: PromoRedemptionInsert;
        Update: PromoRedemptionUpdate;
        Relationships: [];
      };
      store_credits: {
        Row: StoreCreditRow;
        Insert: StoreCreditInsert;
        Update: StoreCreditUpdate;
        Relationships: [];
      };
      merchant_settlements: {
        Row: MerchantSettlementRow;
        Insert: MerchantSettlementInsert;
        Update: MerchantSettlementUpdate;
        Relationships: [];
      };
      audit_logs: {
        Row: AuditLogRow;
        Insert: AuditLogInsert;
        Update: AuditLogUpdate;
        Relationships: [];
      };
      profiles: {
        Row: ProfileRow;
        Insert: ProfileInsert;
        Update: ProfileUpdate;
        Relationships: [];
      };
      zones: {
        Row: ZoneRow;
        Insert: ZoneInsert;
        Update: ZoneUpdate;
        Relationships: [];
      };
      suppliers: {
        Row: SupplierRow;
        Insert: SupplierInsert;
        Update: SupplierUpdate;
        Relationships: [];
      };
      categories: {
        Row: CategoryRow;
        Insert: CategoryInsert;
        Update: CategoryUpdate;
        Relationships: [];
      };
      catalog_cleanup_runs: {
        Row: CatalogCleanupRunRow;
        Insert: CatalogCleanupRunInsert;
        Update: CatalogCleanupRunUpdate;
        Relationships: [];
      };
      catalog_import_batches: {
        Row: CatalogImportBatchRow;
        Insert: CatalogImportBatchInsert;
        Update: CatalogImportBatchUpdate;
        Relationships: [];
      };
      catalog_import_entries: {
        Row: CatalogImportEntryRow;
        Insert: CatalogImportEntryInsert;
        Update: CatalogImportEntryUpdate;
        Relationships: [];
      };
      catalog_import_source_products: {
        Row: CatalogImportSourceProductRow;
        Insert: CatalogImportSourceProductInsert;
        Update: CatalogImportSourceProductUpdate;
        Relationships: [];
      };
      website_import_sources: {
        Row: WebsiteImportSourceRow;
        Insert: WebsiteImportSourceInsert;
        Update: WebsiteImportSourceUpdate;
        Relationships: [];
      };
      website_import_settings: {
        Row: WebsiteImportSettingsRow;
        Insert: WebsiteImportSettingsInsert;
        Update: WebsiteImportSettingsUpdate;
        Relationships: [];
      };
      website_import_jobs: {
        Row: WebsiteImportJobRow;
        Insert: WebsiteImportJobInsert;
        Update: WebsiteImportJobUpdate;
        Relationships: [];
      };
      website_import_categories: {
        Row: WebsiteImportCategoryRow;
        Insert: WebsiteImportCategoryInsert;
        Update: WebsiteImportCategoryUpdate;
        Relationships: [];
      };
      website_import_pages: {
        Row: WebsiteImportPageRow;
        Insert: WebsiteImportPageInsert;
        Update: WebsiteImportPageUpdate;
        Relationships: [];
      };
      website_import_products: {
        Row: WebsiteImportProductRow;
        Insert: WebsiteImportProductInsert;
        Update: WebsiteImportProductUpdate;
        Relationships: [];
      };
      website_import_product_links: {
        Row: WebsiteImportProductLinkRow;
        Insert: WebsiteImportProductLinkInsert;
        Update: WebsiteImportProductLinkUpdate;
        Relationships: [];
      };
      website_import_events: {
        Row: WebsiteImportEventRow;
        Insert: WebsiteImportEventInsert;
        Update: WebsiteImportEventUpdate;
        Relationships: [];
      };
      product_gallery_images: {
        Row: ProductGalleryImageRow;
        Insert: ProductGalleryImageInsert;
        Update: ProductGalleryImageUpdate;
        Relationships: [];
      };
      product_variants: {
        Row: ProductVariantRow;
        Insert: ProductVariantInsert;
        Update: ProductVariantUpdate;
        Relationships: [];
      };
      product_attributes: {
        Row: ProductAttributeRow;
        Insert: ProductAttributeInsert;
        Update: ProductAttributeUpdate;
        Relationships: [];
      };
      storefront_banners: {
        Row: StorefrontBannerRow;
        Insert: StorefrontBannerInsert;
        Update: StorefrontBannerUpdate;
        Relationships: [];
      };
      storefront_sections: {
        Row: StorefrontSectionRow;
        Insert: StorefrontSectionInsert;
        Update: StorefrontSectionUpdate;
        Relationships: [];
      };
      products: {
        Row: ProductRow;
        Insert: ProductInsert;
        Update: ProductUpdate;
        Relationships: [];
      };
      inventory_sources: {
        Row: InventorySourceRow;
        Insert: InventorySourceInsert;
        Update: InventorySourceUpdate;
        Relationships: [];
      };
      orders: {
        Row: OrderRow;
        Insert: OrderInsert;
        Update: OrderUpdate;
        Relationships: [];
      };
      order_items: {
        Row: OrderItemRow;
        Insert: OrderItemInsert;
        Update: OrderItemUpdate;
        Relationships: [];
      };
      order_status_events: {
        Row: OrderStatusEventRow;
        Insert: OrderStatusEventInsert;
        Update: OrderStatusEventUpdate;
        Relationships: [];
      };
      fulfillment_tasks: {
        Row: FulfillmentTaskRow;
        Insert: FulfillmentTaskInsert;
        Update: FulfillmentTaskUpdate;
        Relationships: [];
      };
      cod_ledger: {
        Row: CodLedgerRow;
        Insert: CodLedgerInsert;
        Update: CodLedgerUpdate;
        Relationships: [];
      };
      returns_refunds: {
        Row: ReturnRequestRow;
        Insert: ReturnRequestInsert;
        Update: ReturnRequestUpdate;
        Relationships: [];
      };
      rider_locations: {
        Row: RiderLocationRow;
        Insert: RiderLocationInsert;
        Update: RiderLocationUpdate;
        Relationships: [];
      };
      user_addresses: {
        Row: UserAddressRow;
        Insert: UserAddressInsert;
        Update: UserAddressUpdate;
        Relationships: [];
      };
      product_favorites: {
        Row: ProductFavoriteRow;
        Insert: ProductFavoriteInsert;
        Update: ProductFavoriteUpdate;
        Relationships: [];
      };
      support_tickets: {
        Row: SupportTicketRow;
        Insert: SupportTicketInsert;
        Update: SupportTicketUpdate;
        Relationships: [];
      };
      support_messages: {
        Row: SupportMessageRow;
        Insert: SupportMessageInsert;
        Update: SupportMessageUpdate;
        Relationships: [];
      };
      notifications: {
        Row: NotificationRow;
        Insert: NotificationInsert;
        Update: NotificationUpdate;
        Relationships: [];
      };
      order_reviews: {
        Row: OrderReviewRow;
        Insert: OrderReviewInsert;
        Update: OrderReviewUpdate;
        Relationships: [];
      };
      cod_deposit_requests: {
        Row: CodDepositRequestRow;
        Insert: CodDepositRequestInsert;
        Update: CodDepositRequestUpdate;
        Relationships: [];
      };
      rider_issue_reports: {
        Row: RiderIssueReportRow;
        Insert: RiderIssueReportInsert;
        Update: RiderIssueReportUpdate;
        Relationships: [];
      };
      rider_pickup_completions: {
        Row: RiderPickupCompletionRow;
        Insert: RiderPickupCompletionInsert;
        Update: RiderPickupCompletionUpdate;
        Relationships: [];
      };
      push_subscriptions: {
        Row: PushSubscriptionRow;
        Insert: PushSubscriptionInsert;
        Update: PushSubscriptionUpdate;
        Relationships: [];
      };
      delivery_trips: {
        Row: DeliveryTripRow;
        Insert: Omit<DeliveryTripRow, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<DeliveryTripRow>;
        Relationships: [];
      };
      trip_orders: {
        Row: TripOrderRow;
        Insert: Omit<TripOrderRow, "added_at"> & { added_at?: string };
        Update: Partial<TripOrderRow>;
        Relationships: [];
      };
      delivery_stops: {
        Row: DeliveryStopRow;
        Insert: Omit<DeliveryStopRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<DeliveryStopRow>;
        Relationships: [];
      };
      trip_stop_orders: {
        Row: TripStopOrderRow;
        Insert: TripStopOrderRow;
        Update: Partial<TripStopOrderRow>;
        Relationships: [];
      };
      trip_events: {
        Row: TripEventRow;
        Insert: Omit<TripEventRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<TripEventRow>;
        Relationships: [];
      };
      automation_settings: {
        Row: AutomationSettingsRow;
        Insert: Omit<AutomationSettingsRow, "updated_at"> & {
          updated_at?: string;
        };
        Update: Partial<AutomationSettingsRow>;
        Relationships: [];
      };
      automation_runs: {
        Row: AutomationRunRow;
        Insert: Omit<
          AutomationRunRow,
          | "id"
          | "started_at"
          | "candidates_count"
          | "trips_created"
          | "expired_count"
          | "held_count"
          | "singles_notified"
          | "summary"
          | "error"
          | "finished_at"
        > & {
          id?: string;
          started_at?: string;
          candidates_count?: number;
          trips_created?: number;
          expired_count?: number;
          held_count?: number;
          singles_notified?: number;
          summary?: Json;
          error?: string | null;
          finished_at?: string | null;
        };
        Update: Partial<AutomationRunRow>;
        Relationships: [];
      };
      auto_dispatch_outbox: {
        Row: AutoDispatchOutboxRow;
        Insert: Omit<AutoDispatchOutboxRow, "id" | "created_at" | "sent_at"> & {
          id?: string;
          created_at?: string;
          sent_at?: string | null;
        };
        Update: Partial<AutoDispatchOutboxRow>;
        Relationships: [];
      };
    };
    Views: {
      public_products_view: {
        Row: PublicProductViewRow;
        Relationships: [];
      };
    };
    Functions: {
      preview_promo: {
        Args: {
          p_code: string;
          p_subtotal: number;
          p_merchant_id?: string | null;
        };
        Returns: Json;
      };
      apply_order_promo: {
        Args: {
          p_order_id: string;
          p_code: string;
        };
        Returns: Json;
      };
      merchant_update_store: {
        Args: {
          p_store_name: string;
          p_description: string | null;
          p_phone: string | null;
          p_address: string | null;
          p_area: string | null;
          p_logo_url: string | null;
          p_cover_url: string | null;
          p_opening_hours: Json;
          p_prep_time_minutes: number;
        };
        Returns: Json;
      };
      merchant_accept_order: {
        Args: {
          p_order_id: string;
          p_prep_minutes: number;
          p_note: string | null;
        };
        Returns: Json;
      };
      support_reassign_order: {
        Args: {
          p_order_id: string;
          p_rider_id: string | null;
        };
        Returns: Json;
      };
      support_resolve_return: {
        Args: {
          p_return_id: string;
          p_decision: "approve" | "reject" | "refund";
          p_note: string;
          p_refund_amount?: number | null;
        };
        Returns: Json;
      };
      support_grant_credit: {
        Args: {
          p_customer_id: string;
          p_order_id: string | null;
          p_amount: number;
          p_reason: string;
        };
        Returns: Json;
      };
      product_slug_taken: {
        Args: {
          p_slug: string;
          p_ignore?: string | null;
        };
        Returns: boolean;
      };
      notify_support_staff: {
        Args: {
          p_ticket_id: string;
          p_title: string;
          p_body: string;
        };
        Returns: number;
      };
      admin_set_user_role: {
        Args: {
          p_user_id: string;
          p_role: UserRole;
        };
        Returns: Json;
      };
      place_cod_order: {
        Args: PlaceCodOrderArgs;
        Returns: Json;
      };
      attach_order_delivery_note: {
        Args: {
          p_order_id: string;
          p_note: string;
        };
        Returns: Json;
      };
      save_push_subscription: {
        Args: {
          p_endpoint: string;
          p_p256dh: string;
          p_auth_secret: string;
          p_user_agent: string | null;
        };
        Returns: Json;
      };
      complete_rider_delivery: {
        Args: {
          p_order_id: string;
          p_collected_amount: number;
        };
        Returns: Json;
      };
      cancel_order_and_release_stock: {
        Args: {
          p_order_id: string;
          p_reason: string;
        };
        Returns: Json;
      };
      set_order_status: {
        Args: {
          p_order_id: string;
          // Migration 030 accepts only these five forward statuses.
          p_to_status:
            | "confirmed"
            | "preparing"
            | "ready_for_pickup"
            | "out_for_delivery"
            | "delivered";
        };
        Returns: Json;
      };
      admin_list_users: {
        Args: {
          p_search: string;
        };
        Returns: AdminUserRow[];
      };
      mark_order_picked_up: {
        Args: {
          p_order_id: string;
        };
        Returns: Json;
      };
      reconcile_cod_payment: {
        Args: {
          p_ledger_id: string;
          p_deposited_amount?: number | null;
        };
        Returns: Json;
      };
      get_available_rider_orders: {
        Args: Record<string, never>;
        Returns: Json;
      };
      get_rider_payouts: {
        Args: Record<string, never>;
        Returns: Json;
      };
      set_pickup_stop_completed: {
        Args: {
          p_order_id: string;
          p_stop_key: string;
          p_completed: boolean;
        };
        Returns: Json;
      };
      set_order_item_picked_up: {
        Args: {
          p_order_id: string;
          p_item_id: string;
        };
        Returns: Json;
      };
      attach_delivery_proof: {
        Args: {
          p_order_id: string;
          p_path: string;
        };
        Returns: Json;
      };
      get_best_seller_ids: {
        Args: {
          p_limit?: number;
        };
        Returns: string[];
      };
      get_rider_earnings_summary: {
        Args: Record<string, never>;
        Returns: Json;
      };
      get_rider_my_orders: {
        Args: Record<string, never>;
        Returns: Json;
      };
      get_rider_stats: {
        Args: Record<string, never>;
        Returns: Json;
      };
      claim_order_by_rider: {
        Args: {
          p_order_id: string;
        };
        Returns: Json;
      };
      update_rider_location: {
        Args: {
          p_lat: number;
          p_lng: number;
          p_accuracy_meters?: number | null;
          p_heading_degrees?: number | null;
          p_speed_mps?: number | null;
          p_session_id?: string | null;
          p_sequence_number?: number | null;
          p_captured_at?: string | null;
        };
        Returns: Json;
      };
      get_live_order_tracking: {
        Args: {
          p_phone: string;
          p_order_number: string;
        };
        Returns: Json;
      };
      create_delivery_trip: {
        Args: {
          p_order_ids: string[];
        };
        Returns: Json;
      };
      claim_delivery_trip: {
        Args: {
          p_trip_id: string;
        };
        Returns: Json;
      };
      get_open_trips: {
        Args: Record<string, never>;
        Returns: Json;
      };
      get_rider_active_trip: {
        Args: Record<string, never>;
        Returns: Json;
      };
      complete_trip_stop: {
        Args: {
          p_stop_id: string;
          p_completion_key: string;
        };
        Returns: Json;
      };
      record_trip_stop_exception: {
        Args: {
          p_stop_id: string;
          p_exception_type: string;
          p_detail?: string | null;
        };
        Returns: Json;
      };
      add_order_to_trip: {
        Args: {
          p_trip_id: string;
          p_order_id: string;
        };
        Returns: Json;
      };
      remove_order_from_trip: {
        Args: {
          p_trip_id: string;
          p_order_id: string;
        };
        Returns: Json;
      };
      cancel_delivery_trip: {
        Args: {
          p_trip_id: string;
        };
        Returns: Json;
      };
      get_admin_trip_board: {
        Args: Record<string, never>;
        Returns: Json;
      };
      get_eligible_rider_ids_for_cod: {
        Args: {
          p_cod: number;
        };
        Returns: Json;
      };
      get_auto_dispatch_candidates: {
        Args: Record<string, never>;
        Returns: Json;
      };
      system_create_delivery_trip: {
        Args: {
          p_order_ids: string[];
        };
        Returns: Json;
      };
      system_expire_unclaimed_trips: {
        Args: {
          p_expiry_minutes: number;
        };
        Returns: Json;
      };
      run_auto_dispatch_db_for_admin: {
        Args: Record<string, never>;
        Returns: Json;
      };
      run_auto_dispatch_db: {
        Args: Record<string, never>;
        Returns: Json;
      };
      apply_trip_sequence: {
        Args: {
          p_trip_id: string;
          p_stop_ids: string[];
          p_leg_km: number[];
          p_leg_minutes: number[];
        };
        Returns: Json;
      };
      is_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      haversine_km: {
        Args: {
          p_lat1: number;
          p_lng1: number;
          p_lat2: number;
          p_lng2: number;
        };
        Returns: number;
      };
      get_storefront_category_counts: {
        Args: Record<string, never>;
        Returns: CategoryProductCount[];
      };
      get_admin_category_product_counts: {
        Args: Record<string, never>;
        Returns: CategoryProductCount[];
      };
      ensure_main_category: {
        Args: {
          p_key: string;
          p_name: string;
          p_description: string;
          p_sort_order: number;
        };
        Returns: string;
      };
      adopt_main_category: {
        Args: {
          p_category_id: string;
          p_key: string;
          p_name: string;
          p_description: string;
          p_sort_order: number;
        };
        Returns: string;
      };
      merge_catalog_categories: {
        Args: {
          p_source_ids: string[];
          p_target_id: string;
        };
        Returns: Json;
      };
      archive_duplicate_products: {
        Args: {
          p_keep_id: string;
          p_drop_ids: string[];
        };
        Returns: Json;
      };
      claim_catalog_import_entries: {
        Args: {
          p_batch_id: string;
          p_limit?: number;
          p_max_attempts?: number;
        };
        Returns: Json;
      };
      refresh_catalog_import_batch: {
        Args: { p_batch_id: string };
        Returns: Json;
      };
      fail_catalog_import_entry: {
        Args: {
          p_entry_id: string;
          p_status: "failed" | "duplicate" | "skipped";
          p_error: string;
        };
        Returns: Json;
      };
      create_catalog_import_draft: {
        Args: {
          p_entry_id: string;
          p_name: string;
          p_category_id: string | null;
          p_image_url: string;
          p_image_sha256: string;
          p_brand: string | null;
          p_description: string | null;
          p_tags: string[];
          p_sku_prefix: string;
          p_unit_label?: string;
        };
        Returns: Json;
      };
      create_catalog_import_draft_from_source: {
        Args: {
          p_entry_id: string;
          p_source_product_id: string;
          p_image_url: string;
          p_image_sha256: string;
          p_price_override?: number | null;
        };
        Returns: Json;
      };
      importer_background_status: {
        Args: Record<string, never>;
        Returns: Json;
      };
      importer_runtime_config: {
        Args: { p_secret: string };
        Returns: Json;
      };
      retry_failed_catalog_import_entries: {
        Args: { p_batch_id: string };
        Returns: Json;
      };
      refresh_website_import_job_counts: {
        Args: { p_job_id: string };
        Returns: Json;
      };
      claim_website_import_job: {
        Args: { p_job_id: string; p_lease_seconds?: number };
        Returns: Json;
      };
      release_website_import_job: {
        Args: { p_job_id: string; p_lease_token: string };
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];

export type Views<T extends keyof Database["public"]["Views"]> =
  Database["public"]["Views"][T]["Row"];
