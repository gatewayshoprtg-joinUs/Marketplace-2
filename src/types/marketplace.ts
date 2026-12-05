export type OrderStatus =
  | 'baru'
  | 'dikonfirmasi'
  | 'diantar'
  | 'selesai'
  | 'dibatalkan';

export type ShippingStatus =
  | 'calculated'
  | 'pending_confirmation'
  | 'confirmed_by_admin';

export interface PublicStoreConfig {
  store_name: string;
  logo_text: string;
  logo_url?: string;
  primary_color: string;
  whatsapp_number: string;
  store_address: string;
  regency_name: string;
  store_coordinates_set: boolean;
  latitude?: number | null;
  longitude?: number | null;
  service_radius_km: number;
  base_shipping_fee_idr: number;
  per_km_fee_idr: number;
  round_up_km: boolean;
  provisional_shipping_fee_idr: number;
  routing_configured: boolean;
  operating_days?: string[];
  operating_open_time?: string;
  operating_close_time?: string;
  product_grid_columns_mobile?: 1 | 2 | 3;
  product_grid_columns_desktop?: 2 | 3 | 4 | 5;
}

export interface StoreSettingsAdmin {
  store_name: string;
  logo_text: string;
  logo_url?: string;
  primary_color: string;
  whatsapp_number: string;
  store_address: string;
  regency_name: string;
  latitude: number | null;
  longitude: number | null;
  service_radius_km: number;
  base_shipping_fee_idr: number;
  per_km_fee_idr: number;
  round_up_km: boolean;
  provisional_shipping_fee_idr: number;
  operating_days?: string[];
  operating_open_time?: string;
  operating_close_time?: string;
  product_grid_columns_mobile?: 1 | 2 | 3;
  product_grid_columns_desktop?: 2 | 3 | 4 | 5;
  updated_at?: string;
}

export interface ShoppingVenue {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  icon_name: string;
  sort_order: number;
  is_active: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  icon_name: string;
  venue_slug?: string;
  sort_order: number;
  is_active: boolean;
}

export interface ProductVariant {
  id: string;
  name: string;
  primary_value?: string;
  secondary_value?: string;
  image_url?: string;
  recommendation_note?: string;
  price_idr: number;
  cost_price_idr?: number;
  stock: number;
  sku?: string;
  is_active?: boolean;
}

export interface Product {
  id: string;
  seller_id?: string;
  category_id: string | null;
  category_name?: string;
  venue_slug?: string;
  name: string;
  slug: string;
  description: string;
  price_idr: number;
  cost_price_idr?: number;
  stock: number;
  weight_gram?: number;
  unit: string;
  image_paths?: string[];
  image_url: string;
  estimated_delivery_text?: string;
  variant_group_name?: string;
  variant_note?: string;
  variants?: ProductVariant[];
  is_featured: boolean;
  is_active: boolean;
  avg_rating?: number;
  review_count?: number;
  sold_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  role: 'buyer' | 'admin';
  created_at: string;
  updated_at: string;
}

export interface Address {
  id: string;
  user_id?: string;
  recipient_name: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  postal_code: string;
  address_detail: string;
  // Alias opsional kompatibel UI lama
  regency?: string;
  label?: string;
  village?: string;
  street_address?: string;
  house_number?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  is_primary?: boolean;
}

export interface CartItem {
  product: Product;
  variant?: ProductVariant | null;
  quantity: number;
}

export interface CheckoutQuoteResponse {
  subtotal_idr: number;
  route_distance_km: number | null;
  billed_distance_km: number | null;
  shipping_fee_idr: number;
  total_cod_idr: number;
  shipping_status: ShippingStatus;
  formula_explanation: string;
  message: string;
  out_of_radius: boolean;
  service_radius_km: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  qty?: number;
  variant_id?: string;
  variant_name_snapshot?: string;
  product_name_snapshot: string;
  product_image_snapshot?: string;
  unit_snapshot: string;
  price_idr_snapshot: number;
  cost_price_idr_snapshot?: number;
  quantity: number;
  subtotal_idr: number;
}

export interface OrderStatusHistory {
  id: string;
  order_id: string;
  old_status: string;
  new_status: string;
  actor_email: string;
  actor_role: 'buyer' | 'admin' | 'system';
  note: string;
  created_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  seller_id?: string;
  status: OrderStatus;
  tracking_number?: string | null;
  recipient_name: string;
  recipient_phone: string;
  province: string;
  regency: string;
  city?: string;
  district: string;
  village: string;
  postal_code?: string;
  street_address: string;
  address_detail?: string;
  house_number: string;
  landmark: string;
  latitude: number | null;
  longitude: number | null;
  courier_note: string;
  notes?: string;
  route_distance_km: number | null;
  shipping_status: ShippingStatus;
  shipping_note: string;
  subtotal_idr: number;
  shipping_fee_idr: number;
  total_cod_idr: number;
  cod_confirmed: boolean;
  cancel_reason: string;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
  order_items?: OrderItem[];
  history?: OrderStatusHistory[];
}

export interface AdminDashboardSummary {
  pending_orders_count: number;
  active_orders_count: number;
  today_orders_count?: number;
  unread_chats_count?: number;
  completed_sales_idr: number;
  completed_profit_idr?: number;
  low_stock_count: number;
}

export interface ProductReview {
  id: string;
  product_id: string;
  order_id?: string;
  user_id?: string;
  reviewer_name: string;
  rating: number;
  comment: string;
  image_paths?: string[];
  photos?: string[];
  verified_purchase: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductReviewSummary {
  average_rating: number;
  total_reviews: number;
  rating_counts: Record<string, number>;
}

export interface ProductReviewListResponse {
  summary: ProductReviewSummary;
  items: ProductReview[];
  has_more?: boolean;
  total_count?: number;
}

export interface ReviewEligibilityResponse {
  can_review: boolean;
  has_completed_order: boolean;
  eligible_order_id?: string;
  already_reviewed?: boolean;
  remaining_review_quota?: number;
  existing_review?: ProductReview;
  reason?: string;
}

export type ChatSenderRole = 'buyer' | 'admin';

export interface ChatOrderItemPreview {
  product_id: string;
  product_name: string;
  variant_name?: string;
  quantity: number;
  unit?: string;
  price_idr?: number;
  image_url?: string;
}

export interface ChatMessage {
  id: string;
  thread_id: string;
  sender_id?: string;
  sender_role: ChatSenderRole;
  sender_name: string;
  text: string;
  created_at: string;
  is_read?: boolean;
  read_at?: string;
}

export interface ChatThread {
  id: string;
  buyer_id: string;
  seller_id?: string | null;
  buyer_name: string;
  buyer_phone?: string;
  order_id?: string | null;
  order_number?: string;
  order_status?: OrderStatus;
  order_total_idr?: number;
  order_items?: ChatOrderItemPreview[];
  subject: string;
  last_message_text: string;
  last_message_at: string;
  last_sender_role: ChatSenderRole;
  unread_for_buyer: number;
  unread_for_admin: number;
  messages: ChatMessage[];
}
