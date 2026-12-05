import {
  Address,
  AdminDashboardSummary,
  Category,
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusHistory,
  Product,
  ProductReview,
  ProductReviewListResponse,
  ProductVariant,
  Profile,
  PublicStoreConfig,
  ReviewEligibilityResponse,
  ShoppingVenue,
  StoreSettingsAdmin,
} from '../types/marketplace';
import {
  defaultStoreConfig,
  resolveImageUrl,
  toRelativeImagePath,
} from '../config/storeConfig';
import { getSupabaseClient, translateSupabaseError } from './supabase';
import {
  DEFAULT_CLOSE_TIME,
  DEFAULT_OPEN_TIME,
  DEFAULT_OPERATING_DAYS,
  getStartOfTodayWibIso,
} from './format';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

export interface ProductPayload {
  category_id: string | null;
  venue_slug?: string;
  name: string;
  slug?: string;
  description: string;
  price_idr: number;
  cost_price_idr?: number;
  stock: number;
  weight_gram?: number;
  unit?: string;
  image_paths?: string[];
  image_url?: string;
  estimated_delivery_text?: string;
  is_featured?: boolean;
  is_active: boolean;
  variant_group_name?: string;
  variant_note?: string;
  variants?: Product['variants'];
}

export interface CreateOrderPayload {
  seller_id: string;
  items: {
    product_id: string;
    variant_id?: string;
    variant_name?: string;
    quantity: number;
  }[];
  address: {
    recipient_name: string;
    phone: string;
    province: string;
    city: string;
    district: string;
    postal_code: string;
    address_detail: string;
    latitude?: number | null;
    longitude?: number | null;
  };
  courier_note: string;
  route_distance_km?: number | null;
  shipping_status?: string | null;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  hasMore: boolean;
  page: number;
  pageSize: number;
}

export interface ProductPageQuery {
  page?: number;
  pageSize?: number;
  categoryId?: string | null;
  categorySlug?: string;
  venueSlug?: string;
  search?: string;
}

export interface AdminProductPageQuery {
  page?: number;
  pageSize?: number;
  categoryId?: string;
  venueSlug?: string;
  stockFilter?: 'all' | 'low' | 'out' | 'inactive';
  search?: string;
}

export interface AdminOrderPageQuery {
  page?: number;
  pageSize?: number;
  status?: 'all' | OrderStatus;
  search?: string;
}

const DEFAULT_PRODUCTS_PAGE_SIZE = 24;
const DEFAULT_ORDERS_PAGE_SIZE = 20;
const DEFAULT_REVIEWS_PAGE_SIZE = 20;
const PUBLIC_CACHE_TTL_MS = 60_000;

// === Daftar Kolom Eksplisit (terverifikasi dari schema Supabase rmstore) ===
const STORE_SETTINGS_COLS =
  'id,store_name,logo_text,logo_url,primary_color,whatsapp_number,store_address,regency_name,operating_days,operating_open_time,operating_close_time,product_grid_columns_mobile,product_grid_columns_desktop,latitude,longitude,service_radius_km,base_shipping_fee_idr,per_km_fee_idr,round_up_km,provisional_shipping_fee_idr,updated_at';

const VENUE_COLS = 'id,slug,name,subtitle,icon_name,sort_order,is_active';

const CATEGORY_COLS = 'id,name,slug,icon_name,venue_slug,sort_order,is_active';

// Harga modal (cost_price_idr) TIDAK dimasukkan di query pembeli
const PRODUCT_BUYER_LIST_COLS =
  'id,seller_id,name,slug,price,stock,unit,image_paths,venue_slug,category_id,is_featured,avg_rating,review_count,sold_count,variants,variant_group_name,variant_note,estimated_delivery_text,weight_gram,created_at';

const PRODUCT_BUYER_DETAIL_COLS = `${PRODUCT_BUYER_LIST_COLS},description,is_active,updated_at`;

const PRODUCT_ADMIN_COLS =
  'id,seller_id,category_id,venue_slug,name,slug,description,price,cost_price_idr,stock,weight_gram,unit,image_paths,estimated_delivery_text,variant_group_name,variant_note,variants,is_featured,is_active,avg_rating,review_count,sold_count,created_at,updated_at';

const ADDRESS_COLS =
  'id,user_id,recipient_name,phone,province,regency,city,district,postal_code,street_address,address_detail,latitude,longitude';

const ORDER_BUYER_LIST_COLS =
  'id,order_number,status,buyer_id,seller_id,recipient_name,recipient_phone,subtotal_idr,shipping_fee_idr,total_cod_idr,shipping_status,route_distance_km,cancel_reason,tracking_number,created_at,updated_at,order_items(id,order_id,product_id,qty,product_name_snapshot,product_image_snapshot,unit_snapshot,variant_id,variant_name_snapshot,price_idr_snapshot,subtotal_idr)';

const ORDER_BUYER_DETAIL_COLS =
  'id,order_number,status,buyer_id,seller_id,recipient_name,recipient_phone,province,city,regency,district,village,postal_code,address_detail,street_address,house_number,landmark,latitude,longitude,notes,courier_note,subtotal_idr,shipping_fee_idr,total_cod_idr,shipping_status,route_distance_km,shipping_note,cod_confirmed,cancel_reason,tracking_number,payment_method,delivery_method,created_at,updated_at,order_items(id,order_id,product_id,qty,product_name_snapshot,product_image_snapshot,unit_snapshot,variant_id,variant_name_snapshot,price_idr_snapshot,subtotal_idr),order_status_history(id,order_id,old_status,new_status,actor_role,note,created_at)';

const ORDER_ADMIN_COLS =
  'id,order_number,status,buyer_id,seller_id,recipient_name,recipient_phone,province,city,regency,district,village,postal_code,address_detail,street_address,house_number,landmark,latitude,longitude,notes,courier_note,subtotal_idr,shipping_fee_idr,total_cod_idr,shipping_status,route_distance_km,shipping_note,cod_confirmed,cancel_reason,tracking_number,created_at,updated_at,order_items(id,order_id,product_id,qty,product_name_snapshot,product_image_snapshot,unit_snapshot,variant_id,variant_name_snapshot,price_idr_snapshot,cost_price_idr_snapshot,subtotal_idr),order_status_history(id,order_id,old_status,new_status,actor_role,note,created_at)';

const REVIEW_COLS =
  'id,product_id,order_id,buyer_id,reviewer_name,rating,comment,image_paths,verified_purchase,created_at,updated_at';

// === Cache Memori Sesi (TTL 60 detik) + Deduplikasi Request In-Flight ===
interface MemoryCacheEntry<T> {
  value: T;
  expiresAt: number;
}

let storeSettingsCache: MemoryCacheEntry<StoreSettingsAdmin> | null = null;
let venuesCache: MemoryCacheEntry<ShoppingVenue[]> | null = null;
let adminVenuesCache: MemoryCacheEntry<ShoppingVenue[]> | null = null;
let categoriesCache: MemoryCacheEntry<Category[]> | null = null;
let adminCategoriesCache: MemoryCacheEntry<Category[]> | null = null;
const inflightRequests = new Map<string, Promise<unknown>>();

function dedupeInflight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = Promise.resolve()
    .then(fn)
    .finally(() => {
      if (inflightRequests.get(key) === promise) {
        inflightRequests.delete(key);
      }
    });
  inflightRequests.set(key, promise);
  return promise;
}

function readCache<T>(entry: MemoryCacheEntry<T> | null): T | null {
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) return null;
  return entry.value;
}

function writeCache<T>(value: T): MemoryCacheEntry<T> {
  return {
    value,
    expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS,
  };
}

function invalidateStoreSettingsCache(): void {
  storeSettingsCache = null;
  inflightRequests.delete('public:store_settings');
  inflightRequests.delete('admin:store_settings');
}

function invalidateVenuesCache(): void {
  venuesCache = null;
  adminVenuesCache = null;
  inflightRequests.delete('public:venues');
  inflightRequests.delete('admin:venues');
}

function invalidateCategoriesCache(): void {
  categoriesCache = null;
  adminCategoriesCache = null;
  inflightRequests.delete('public:categories');
  inflightRequests.delete('admin:categories');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const code = (e.code || '').toUpperCase();
  const msg = (e.message || '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('permission denied') ||
    msg.includes('row-level security') ||
    msg.includes('insufficient privilege')
  );
}

function normalizeGridMobile(raw: unknown): 1 | 2 | 3 {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3) return n;
  return 2;
}

function normalizeGridDesktop(raw: unknown): 2 | 3 | 4 | 5 {
  const n = Number(raw);
  if (n === 2 || n === 3 || n === 4 || n === 5) return n;
  return 4;
}

function mapStoreSettingsRow(row: Record<string, any>): StoreSettingsAdmin {
  const opDays = Array.isArray(row.operating_days)
    ? row.operating_days.filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
    : DEFAULT_OPERATING_DAYS;

  return {
    store_name: String(row.store_name || defaultStoreConfig.storeName),
    logo_text: String(row.logo_text || defaultStoreConfig.logoText),
    logo_url: row.logo_url ? resolveImageUrl(String(row.logo_url)) : '',
    primary_color: String(row.primary_color || defaultStoreConfig.primaryColor),
    whatsapp_number: String(row.whatsapp_number || ''),
    store_address: String(row.store_address || ''),
    regency_name: String(row.regency_name || ''),
    latitude:
      row.latitude !== null && row.latitude !== undefined && Number.isFinite(Number(row.latitude))
        ? Number(row.latitude)
        : null,
    longitude:
      row.longitude !== null && row.longitude !== undefined && Number.isFinite(Number(row.longitude))
        ? Number(row.longitude)
        : null,
    service_radius_km: Number(row.service_radius_km ?? 15),
    base_shipping_fee_idr: Number(row.base_shipping_fee_idr ?? 0),
    per_km_fee_idr: Number(row.per_km_fee_idr ?? 0),
    round_up_km: row.round_up_km !== false,
    provisional_shipping_fee_idr: Number(row.provisional_shipping_fee_idr ?? 0),
    operating_days: opDays.length > 0 ? opDays : DEFAULT_OPERATING_DAYS,
    operating_open_time: String(row.operating_open_time || DEFAULT_OPEN_TIME),
    operating_close_time: String(row.operating_close_time || DEFAULT_CLOSE_TIME),
    product_grid_columns_mobile: normalizeGridMobile(row.product_grid_columns_mobile),
    product_grid_columns_desktop: normalizeGridDesktop(row.product_grid_columns_desktop),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function toPublicStoreConfig(admin: StoreSettingsAdmin): PublicStoreConfig {
  const coordsSet =
    admin.latitude !== null &&
    admin.longitude !== null &&
    Number.isFinite(admin.latitude) &&
    Number.isFinite(admin.longitude);

  return {
    ...admin,
    store_coordinates_set: coordsSet,
    routing_configured: coordsSet,
  };
}

function mapVenueRow(row: Record<string, any>, idx = 0): ShoppingVenue {
  return {
    id: String(row.id),
    slug: String(row.slug || ''),
    name: String(row.name || ''),
    subtitle: String(row.subtitle || ''),
    icon_name: String(row.icon_name || 'store'),
    sort_order: typeof row.sort_order === 'number' ? row.sort_order : idx + 1,
    is_active: row.is_active !== false,
  };
}

function mapCategoryRow(row: Record<string, any>, idx = 0): Category {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    slug: String(row.slug || row.id || ''),
    icon_name: String(row.icon_name || 'package'),
    venue_slug: row.venue_slug ? String(row.venue_slug) : 'pasar-inpres',
    sort_order: typeof row.sort_order === 'number' ? row.sort_order : idx + 1,
    is_active: row.is_active !== false,
  };
}

function mapVariantsArray(raw: unknown): ProductVariant[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.map((item: Record<string, any>) => ({
    id: String(item.id || ''),
    name: String(item.name || ''),
    primary_value: item.primary_value ? String(item.primary_value) : undefined,
    secondary_value: item.secondary_value ? String(item.secondary_value) : undefined,
    image_url: item.image_url ? resolveImageUrl(String(item.image_url)) : undefined,
    recommendation_note: item.recommendation_note
      ? String(item.recommendation_note)
      : undefined,
    price_idr: Number(item.price_idr ?? item.price ?? 0),
    cost_price_idr:
      item.cost_price_idr !== undefined && item.cost_price_idr !== null
        ? Number(item.cost_price_idr)
        : undefined,
    stock: Number(item.stock ?? 0),
    sku: item.sku ? String(item.sku) : undefined,
    is_active: item.is_active !== false,
  }));
}

function mapProductRow(
  row: Record<string, any>,
  categoryMap?: Map<string, Category>
): Product {
  const rawPaths: string[] = Array.isArray(row.image_paths)
    ? row.image_paths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];
  const primaryRel = rawPaths[0] || '';
  const resolvedPrimary = primaryRel ? resolveImageUrl(primaryRel) : '';
  const weightGram = Number(row.weight_gram ?? 0);
  const catId = row.category_id ? String(row.category_id) : null;
  const fallbackCat = catId ? categoryMap?.get(catId) : undefined;

  return {
    id: String(row.id),
    seller_id: row.seller_id ? String(row.seller_id) : undefined,
    category_id: catId,
    category_name: fallbackCat?.name || '',
    venue_slug: row.venue_slug ? String(row.venue_slug) : fallbackCat?.venue_slug,
    name: String(row.name || ''),
    slug: String(row.slug || row.id || ''),
    description: String(row.description || ''),
    price_idr: Number(row.price ?? 0),
    cost_price_idr:
      row.cost_price_idr !== undefined && row.cost_price_idr !== null
        ? Number(row.cost_price_idr)
        : undefined,
    stock: Number(row.stock ?? 0),
    weight_gram: weightGram,
    unit: row.unit ? String(row.unit) : weightGram > 0 ? `${weightGram} gr` : 'pcs',
    image_paths: rawPaths,
    image_url: resolvedPrimary,
    estimated_delivery_text: row.estimated_delivery_text
      ? String(row.estimated_delivery_text)
      : undefined,
    variant_group_name: row.variant_group_name
      ? String(row.variant_group_name)
      : undefined,
    variant_note: row.variant_note ? String(row.variant_note) : undefined,
    variants: mapVariantsArray(row.variants),
    is_featured: Boolean(row.is_featured),
    is_active: row.is_active !== false,
    avg_rating:
      row.avg_rating !== undefined && row.avg_rating !== null
        ? Number(row.avg_rating)
        : undefined,
    review_count:
      row.review_count !== undefined && row.review_count !== null
        ? Number(row.review_count)
        : undefined,
    sold_count:
      row.sold_count !== undefined && row.sold_count !== null
        ? Number(row.sold_count)
        : 0,
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || row.created_at || ''),
  };
}

function mapAddressRow(row: Record<string, any>): Address {
  const city = String(row.city || row.regency || '');
  const detail = String(row.address_detail || row.street_address || '');
  const lat =
    row.latitude !== null && row.latitude !== undefined && Number.isFinite(Number(row.latitude))
      ? Number(row.latitude)
      : undefined;
  const lng =
    row.longitude !== null && row.longitude !== undefined && Number.isFinite(Number(row.longitude))
      ? Number(row.longitude)
      : undefined;
  return {
    id: String(row.id),
    user_id: row.user_id ? String(row.user_id) : undefined,
    recipient_name: String(row.recipient_name || ''),
    phone: String(row.phone || ''),
    province: String(row.province || ''),
    city,
    district: String(row.district || ''),
    postal_code: String(row.postal_code || ''),
    address_detail: detail,
    regency: city,
    street_address: detail,
    latitude: lat,
    longitude: lng,
  };
}

function normalizeOrderStatus(raw: unknown): OrderStatus {
  const val = String(raw || '').toLowerCase();
  if (
    val === 'baru' ||
    val === 'dikonfirmasi' ||
    val === 'diantar' ||
    val === 'selesai' ||
    val === 'dibatalkan'
  ) {
    return val;
  }
  return 'baru';
}

function mapOrderItemRow(row: Record<string, any>): OrderItem {
  const qty = Number(row.qty ?? 1);
  const price = Number(row.price_idr_snapshot ?? 0);
  const subtotal = Number(row.subtotal_idr ?? price * qty);
  const rawImg = row.product_image_snapshot ? String(row.product_image_snapshot) : '';
  return {
    id: String(row.id),
    order_id: String(row.order_id || ''),
    product_id: row.product_id ? String(row.product_id) : '',
    qty,
    quantity: qty,
    variant_id: row.variant_id ? String(row.variant_id) : undefined,
    variant_name_snapshot: row.variant_name_snapshot
      ? String(row.variant_name_snapshot)
      : undefined,
    product_name_snapshot: String(row.product_name_snapshot || 'Produk'),
    product_image_snapshot: rawImg ? resolveImageUrl(rawImg) : undefined,
    unit_snapshot: String(row.unit_snapshot || 'pcs'),
    price_idr_snapshot: price,
    cost_price_idr_snapshot:
      row.cost_price_idr_snapshot !== undefined && row.cost_price_idr_snapshot !== null
        ? Number(row.cost_price_idr_snapshot)
        : undefined,
    subtotal_idr: subtotal,
  };
}

function mapOrderHistoryRow(row: Record<string, any>): OrderStatusHistory {
  const roleRaw = String(row.actor_role || 'system');
  const actorRole: 'buyer' | 'admin' | 'system' =
    roleRaw === 'buyer' || roleRaw === 'admin' ? roleRaw : 'system';
  return {
    id: String(row.id),
    order_id: String(row.order_id || ''),
    old_status: String(row.old_status || ''),
    new_status: String(row.new_status || ''),
    actor_email: String(row.actor_email || ''),
    actor_role: actorRole,
    note: String(row.note || ''),
    created_at: String(row.created_at || ''),
  };
}

function mapOrderRow(row: Record<string, any>): Order {
  const rawItems = Array.isArray(row.order_items) ? row.order_items : [];
  const mappedItems = rawItems.map((it: Record<string, any>) => mapOrderItemRow(it));

  const rawHistory = Array.isArray(row.order_status_history)
    ? row.order_status_history
    : [];
  const mappedHistory = rawHistory
    .map((h: Record<string, any>) => mapOrderHistoryRow(h))
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  const subtotalFromItems = mappedItems.reduce((s, it) => s + it.subtotal_idr, 0);
  const shippingFee = Number(row.shipping_fee_idr ?? 0);
  const subtotalAmount = Number(row.subtotal_idr ?? subtotalFromItems);
  const totalAmount = Number(row.total_cod_idr ?? subtotalAmount + shippingFee);

  const city = String(row.city || row.regency || '');
  const addressDetail = String(row.address_detail || row.street_address || '');
  const postalCode = String(row.postal_code || '');
  const shippingStatusRaw = String(row.shipping_status || 'calculated');
  const shippingStatus =
    shippingStatusRaw === 'pending_confirmation' ||
    shippingStatusRaw === 'confirmed_by_admin'
      ? shippingStatusRaw
      : 'calculated';

  return {
    id: String(row.id),
    order_number: String(
      row.order_number || `ORD-${String(row.id).slice(0, 8).toUpperCase()}`
    ),
    user_id: String(row.buyer_id || ''),
    seller_id: row.seller_id ? String(row.seller_id) : undefined,
    status: normalizeOrderStatus(row.status),
    tracking_number: row.tracking_number ? String(row.tracking_number) : null,
    recipient_name: String(row.recipient_name || 'Pembeli'),
    recipient_phone: String(row.recipient_phone || ''),
    province: String(row.province || ''),
    regency: city,
    city,
    district: String(row.district || ''),
    village: String(row.village || postalCode || ''),
    postal_code: postalCode,
    street_address: addressDetail,
    address_detail: addressDetail,
    house_number: String(row.house_number || ''),
    landmark: String(row.landmark || ''),
    latitude:
      row.latitude !== undefined && row.latitude !== null
        ? Number(row.latitude)
        : null,
    longitude:
      row.longitude !== undefined && row.longitude !== null
        ? Number(row.longitude)
        : null,
    courier_note: String(row.notes || row.courier_note || ''),
    notes: String(row.notes || row.courier_note || ''),
    route_distance_km:
      row.route_distance_km !== undefined && row.route_distance_km !== null
        ? Number(row.route_distance_km)
        : null,
    shipping_status: shippingStatus,
    shipping_note: String(row.shipping_note || ''),
    subtotal_idr: subtotalAmount,
    shipping_fee_idr: shippingFee,
    total_cod_idr: totalAmount,
    cod_confirmed: row.cod_confirmed !== false,
    cancel_reason: String(row.cancel_reason || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || row.created_at || ''),
    items: mappedItems,
    order_items: mappedItems,
    history: mappedHistory,
  };
}

function mapReviewRow(row: Record<string, any>): ProductReview {
  const paths: string[] = Array.isArray(row.image_paths)
    ? row.image_paths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];
  return {
    id: String(row.id),
    product_id: String(row.product_id || ''),
    order_id: row.order_id ? String(row.order_id) : undefined,
    user_id: row.buyer_id ? String(row.buyer_id) : undefined,
    reviewer_name: String(row.reviewer_name || 'Pembeli Terverifikasi'),
    rating: Math.min(5, Math.max(1, Number(row.rating || 5))),
    comment: String(row.comment || ''),
    image_paths: paths,
    photos: paths.map((p) => resolveImageUrl(p)).filter(Boolean),
    verified_purchase: row.verified_purchase !== false,
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || row.created_at || ''),
  };
}

function sanitizeVariantsForWrite(variants?: Product['variants']): Record<string, unknown>[] {
  if (!Array.isArray(variants) || variants.length === 0) return [];
  return variants.map((v) => ({
    id: v.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `var-${Date.now()}`),
    name: (v.name || '').trim(),
    ...(v.primary_value ? { primary_value: v.primary_value.trim() } : {}),
    ...(v.secondary_value ? { secondary_value: v.secondary_value.trim() } : {}),
    ...(v.image_url ? { image_url: toRelativeImagePath(v.image_url) || v.image_url } : {}),
    ...(v.recommendation_note ? { recommendation_note: v.recommendation_note.trim() } : {}),
    price_idr: Math.max(0, Math.round(Number(v.price_idr) || 0)),
    cost_price_idr: Math.max(0, Math.round(Number(v.cost_price_idr) || 0)),
    stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
    ...(v.sku ? { sku: v.sku.trim() } : {}),
    is_active: v.is_active !== false,
  }));
}

async function getActiveUser() {
  const sb = getSupabaseClient();
  const { data, error } = await sb.auth.getSession();
  if (error) {
    throw new ApiError(401, translateSupabaseError(error));
  }
  const user = data.session?.user || null;
  if (!user) {
    throw new ApiError(401, 'Silakan masuk terlebih dahulu untuk melanjutkan.');
  }
  return { sb, user, session: data.session };
}

export const apiClient = {
  // === KONFIGURASI TAMPILAN TOKO (tabel store_settings id = 1, cache 60 detik) ===
  async getPublicStoreConfig(forceRefresh = false): Promise<PublicStoreConfig> {
    if (!forceRefresh) {
      const cached = readCache(storeSettingsCache);
      if (cached) return toPublicStoreConfig(cached);
    }

    return dedupeInflight('public:store_settings', async () => {
      if (!forceRefresh) {
        const cached = readCache(storeSettingsCache);
        if (cached) return toPublicStoreConfig(cached);
      }

      const sb = getSupabaseClient();
      const { data, error } = await sb
        .from('store_settings')
        .select(STORE_SETTINGS_COLS)
        .eq('id', 1)
        .single();

      if (error || !data) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, { fallback: 'Gagal memuat pengaturan toko.' })
        );
      }

      const mapped = mapStoreSettingsRow(data as Record<string, any>);
      storeSettingsCache = writeCache(mapped);
      return toPublicStoreConfig(mapped);
    });
  },

  // === TUJUAN BELANJA (tabel shopping_venues, cache 60 detik) ===
  async listVenues(forceRefresh = false): Promise<ShoppingVenue[]> {
    if (!forceRefresh) {
      const cached = readCache(venuesCache);
      if (cached) return cached.filter((v) => v.is_active);
    }

    return dedupeInflight('public:venues', async () => {
      if (!forceRefresh) {
        const cached = readCache(venuesCache);
        if (cached) return cached.filter((v) => v.is_active);
      }

      const sb = getSupabaseClient();
      const { data, error } = await sb
        .from('shopping_venues')
        .select(VENUE_COLS)
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (error) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, { fallback: 'Gagal memuat daftar tujuan belanja.' })
        );
      }

      const mapped = (data || []).map((row, idx) =>
        mapVenueRow(row as Record<string, any>, idx)
      );
      venuesCache = writeCache(mapped);
      return mapped.filter((v) => v.is_active);
    });
  },

  // === KATEGORI (tabel categories, cache 60 detik) ===
  async listCategories(forceRefresh = false): Promise<Category[]> {
    if (!forceRefresh) {
      const cached = readCache(categoriesCache);
      if (cached) return cached.filter((c) => c.is_active);
    }

    return dedupeInflight('public:categories', async () => {
      if (!forceRefresh) {
        const cached = readCache(categoriesCache);
        if (cached) return cached.filter((c) => c.is_active);
      }

      const sb = getSupabaseClient();
      const { data, error } = await sb
        .from('categories')
        .select(CATEGORY_COLS)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true });

      if (error) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, { fallback: 'Gagal memuat kategori produk.' })
        );
      }

      const mapped = (data || []).map((row, idx) =>
        mapCategoryRow(row as Record<string, any>, idx)
      );
      categoriesCache = writeCache(mapped);
      return mapped.filter((c) => c.is_active);
    });
  },

  // === PRODUK PUBLIK (is_active = true, paginasi .range() maks 24 per halaman) ===
  async listProductsPage(
    params: ProductPageQuery = {}
  ): Promise<PaginatedResult<Product>> {
    const page = Math.max(0, params.page ?? 0);
    const pageSize = Math.min(30, Math.max(1, params.pageSize ?? DEFAULT_PRODUCTS_PAGE_SIZE));
    const from = page * pageSize;
    const to = from + pageSize - 1;

    const sb = getSupabaseClient();
    const categories = await this.listCategories().catch(() => [] as Category[]);
    const categoryMap = new Map(categories.map((c) => [c.id, c]));

    let targetCategoryId: string | null = params.categoryId ?? null;
    if (!targetCategoryId && params.categorySlug) {
      const matched = categories.find((c) => c.slug === params.categorySlug);
      if (!matched) {
        return { items: [], total: 0, hasMore: false, page, pageSize };
      }
      targetCategoryId = matched.id;
    }

    let query = sb
      .from('products')
      .select(PRODUCT_BUYER_LIST_COLS, { count: 'exact' })
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (params.venueSlug) {
      query = query.eq('venue_slug', params.venueSlug);
    }
    if (targetCategoryId) {
      query = query.eq('category_id', targetCategoryId);
    }
    const cleanSearch = (params.search || '').trim();
    if (cleanSearch) {
      const safeTerm = cleanSearch.replace(/[%_,]/g, ' ').trim();
      if (safeTerm) {
        query = query.ilike('name', `%${safeTerm}%`);
      }
    }

    const { data, count, error } = await query;
    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, { fallback: 'Gagal memuat katalog produk.' })
      );
    }

    const items = (data || []).map((row) =>
      mapProductRow(row as Record<string, any>, categoryMap)
    );
    const total = typeof count === 'number' ? count : from + items.length;
    const hasMore = from + items.length < total;

    return { items, total, hasMore, page, pageSize };
  },

  async listProducts(categorySlug = '', search = ''): Promise<Product[]> {
    const res = await this.listProductsPage({
      page: 0,
      pageSize: DEFAULT_PRODUCTS_PAGE_SIZE,
      categorySlug,
      search,
    });
    return res.items;
  },

  async getProductById(productId: string): Promise<Product> {
    const sb = getSupabaseClient();
    const [categories, prodRes] = await Promise.all([
      this.listCategories().catch(() => [] as Category[]),
      sb
        .from('products')
        .select(PRODUCT_BUYER_DETAIL_COLS)
        .eq('id', productId)
        .maybeSingle(),
    ]);

    if (prodRes.error || !prodRes.data) {
      throw new ApiError(
        isPermissionDeniedError(prodRes.error) ? 403 : 404,
        translateSupabaseError(prodRes.error, {
          fallback: 'Detail produk tidak ditemukan.',
        })
      );
    }

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    return mapProductRow(prodRes.data as Record<string, any>, categoryMap);
  },

  // === PROFIL PENGGUNA (profiles dibuat trigger DB, role ditentukan DB & RPC is_admin()) ===
  async getMe(): Promise<Profile | null> {
    return dedupeInflight('auth:getMe', async () => {
      const sb = getSupabaseClient();
      const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
      if (sessionErr) {
        throw new ApiError(401, translateSupabaseError(sessionErr));
      }
      const session = sessionData.session;
      if (!session?.user) return null;

      let profileRow: Record<string, any> | null = null;
      let lastError: unknown = null;
      let isAdminFromRpc: boolean | null = null;

      const isAdminPromise = Promise.resolve(sb.rpc('is_admin'))
        .then((res) => (typeof res.data === 'boolean' && !res.error ? res.data : null))
        .catch(() => null);

      for (let attempt = 0; attempt <= 3; attempt++) {
        const { data, error } = await sb
          .from('profiles')
          .select('id, full_name, phone, role')
          .eq('id', session.user.id)
          .maybeSingle();

        if (error) {
          lastError = error;
          if (isPermissionDeniedError(error)) {
            throw new ApiError(403, translateSupabaseError(error));
          }
        } else if (data) {
          profileRow = data as Record<string, any>;
          break;
        }

        if (attempt < 3) {
          await sleep(500);
        }
      }

      isAdminFromRpc = await isAdminPromise;

      if (lastError && !profileRow) {
        throw new ApiError(
          500,
          translateSupabaseError(lastError, {
            fallback: 'Gagal memuat data profil akun.',
          })
        );
      }

      if (!profileRow) {
        throw new ApiError(
          404,
          'Profil akun belum siap di server. Tunggu sebentar lalu muat ulang halaman.'
        );
      }

      const roleValue: 'buyer' | 'admin' =
        isAdminFromRpc !== null
          ? isAdminFromRpc
            ? 'admin'
            : 'buyer'
          : profileRow.role === 'admin'
          ? 'admin'
          : 'buyer';

      const fallbackMetaName =
        typeof session.user.user_metadata?.full_name === 'string' &&
        session.user.user_metadata.full_name.trim()
          ? session.user.user_metadata.full_name.trim()
          : typeof session.user.user_metadata?.name === 'string' &&
            session.user.user_metadata.name.trim()
          ? session.user.user_metadata.name.trim()
          : '';

      return {
        id: String(profileRow.id),
        email: session.user.email || '',
        full_name: String(profileRow.full_name || fallbackMetaName || ''),
        phone: String(profileRow.phone || ''),
        role: roleValue,
        created_at: String(profileRow.created_at || ''),
        updated_at: String(profileRow.updated_at || ''),
      };
    });
  },

  // Hanya mengizinkan perubahan full_name & phone (JANGAN pernah menyentuh role)
  async updateMe(body: { full_name: string; phone: string }): Promise<Profile> {
    const { sb, user } = await getActiveUser();
    const [{ data, error }, isAdminFromRpc] = await Promise.all([
      sb
        .from('profiles')
        .update({
          full_name: body.full_name.trim(),
          phone: body.phone.trim(),
        })
        .eq('id', user.id)
        .select('id, full_name, phone, role')
        .single(),
      Promise.resolve(sb.rpc('is_admin'))
        .then((res) => (typeof res.data === 'boolean' && !res.error ? res.data : null))
        .catch(() => null),
    ]);

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal memperbarui profil.' })
      );
    }

    const roleValue: 'buyer' | 'admin' =
      isAdminFromRpc !== null
        ? isAdminFromRpc
          ? 'admin'
          : 'buyer'
        : data.role === 'admin'
        ? 'admin'
        : 'buyer';

    return {
      id: String(data.id),
      email: user.email || '',
      full_name: String(data.full_name || ''),
      phone: String(data.phone || ''),
      role: roleValue,
      created_at: '',
      updated_at: '',
    };
  },

  // === ALAMAT PENGANTARAN (CRUD tabel addresses milik sendiri) ===
  async listAddresses(): Promise<Address[]> {
    return dedupeInflight('auth:addresses', async () => {
      const { sb, user } = await getActiveUser();
      const { data, error } = await sb
        .from('addresses')
        .select(ADDRESS_COLS)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .range(0, 29);

      if (error) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, { fallback: 'Gagal memuat daftar alamat.' })
        );
      }

      return (data || []).map((r) => mapAddressRow(r as Record<string, any>));
    });
  },

  async createAddress(body: Omit<Address, 'id'>): Promise<Address> {
    const { sb, user } = await getActiveUser();
    const cleanCity = (body.city || body.regency || '').trim();
    const cleanDetail = (body.address_detail || body.street_address || '').trim();
    const hasLat = typeof body.latitude === 'number' && Number.isFinite(body.latitude);
    const hasLng = typeof body.longitude === 'number' && Number.isFinite(body.longitude);
    const payload = {
      user_id: user.id,
      recipient_name: body.recipient_name.trim(),
      phone: body.phone.trim(),
      province: body.province.trim(),
      city: cleanCity,
      regency: cleanCity,
      district: body.district.trim(),
      postal_code: (body.postal_code || '').trim(),
      address_detail: cleanDetail,
      street_address: cleanDetail,
      ...(hasLat && hasLng ? { latitude: body.latitude, longitude: body.longitude } : {}),
    };

    const { data, error } = await sb
      .from('addresses')
      .insert(payload)
      .select(ADDRESS_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menyimpan alamat baru.' })
      );
    }
    return mapAddressRow(data as Record<string, any>);
  },

  async updateAddress(id: string, body: Omit<Address, 'id'>): Promise<Address> {
    const { sb, user } = await getActiveUser();
    const cleanCity = (body.city || body.regency || '').trim();
    const cleanDetail = (body.address_detail || body.street_address || '').trim();
    const hasLat = typeof body.latitude === 'number' && Number.isFinite(body.latitude);
    const hasLng = typeof body.longitude === 'number' && Number.isFinite(body.longitude);
    const payload = {
      recipient_name: body.recipient_name.trim(),
      phone: body.phone.trim(),
      province: body.province.trim(),
      city: cleanCity,
      regency: cleanCity,
      district: body.district.trim(),
      postal_code: (body.postal_code || '').trim(),
      address_detail: cleanDetail,
      street_address: cleanDetail,
      latitude: hasLat ? body.latitude : null,
      longitude: hasLng ? body.longitude : null,
    };

    const { data, error } = await sb
      .from('addresses')
      .update(payload)
      .eq('id', id)
      .eq('user_id', user.id)
      .select(ADDRESS_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal memperbarui alamat.' })
      );
    }
    return mapAddressRow(data as Record<string, any>);
  },

  async deleteAddress(id: string): Promise<void> {
    const { sb, user } = await getActiveUser();
    const { error } = await sb
      .from('addresses')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menghapus alamat.' })
      );
    }
  },

  // === PESANAN COD PEMBELI (wajib via RPC create_order & cancel_order) ===
  async createOrder(payload: CreateOrderPayload): Promise<Order> {
    const { sb } = await getActiveUser();

    if (!payload.seller_id) {
      throw new ApiError(400, 'Penjual produk tidak ditemukan untuk pesanan ini.');
    }
    if (!payload.items || payload.items.length === 0) {
      throw new ApiError(400, 'Keranjang belanja masih kosong.');
    }

    const cleanCity = payload.address.city.trim();
    const cleanDetail = payload.address.address_detail.trim();
    const hasCoords =
      typeof payload.address.latitude === 'number' &&
      Number.isFinite(payload.address.latitude) &&
      typeof payload.address.longitude === 'number' &&
      Number.isFinite(payload.address.longitude);
    const rpcArgs: Record<string, unknown> = {
      p_seller_id: payload.seller_id,
      p_items: payload.items.map((it) => ({
        product_id: it.product_id,
        ...(it.variant_id ? { variant_id: it.variant_id } : {}),
        ...(it.variant_name ? { variant_name: it.variant_name } : {}),
        quantity: it.quantity,
      })),
      p_address: {
        recipient_name: payload.address.recipient_name.trim(),
        recipient_phone: payload.address.phone.trim(),
        phone: payload.address.phone.trim(),
        province: payload.address.province.trim(),
        city: cleanCity,
        regency: cleanCity,
        district: payload.address.district.trim(),
        postal_code: payload.address.postal_code.trim(),
        address_detail: cleanDetail,
        street_address: cleanDetail,
        ...(hasCoords
          ? {
              latitude: payload.address.latitude,
              longitude: payload.address.longitude,
            }
          : {}),
      },
      p_notes: payload.courier_note.trim(),
    };

    if (
      typeof payload.route_distance_km === 'number' &&
      Number.isFinite(payload.route_distance_km)
    ) {
      rpcArgs.p_route_distance_km = payload.route_distance_km;
    }
    if (payload.shipping_status) {
      rpcArgs.p_shipping_status = payload.shipping_status;
    }

    const { data, error } = await sb.rpc('create_order', rpcArgs);

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, {
          preserveBusinessMessage: true,
          fallback: 'Gagal membuat pesanan COD.',
        })
      );
    }

    const returnedOrderId =
      typeof data === 'string'
        ? data
        : data && typeof data === 'object' && 'id' in data
        ? String((data as { id: string }).id)
        : data && typeof data === 'object' && 'order_id' in data
        ? String((data as { order_id: string }).order_id)
        : null;

    let finalOrder: Order | null = null;
    if (returnedOrderId) {
      finalOrder = await this.getMyOrder(returnedOrderId).catch(() => null);
    }
    if (!finalOrder) {
      const latestOrders = await this.listMyOrders().catch(() => [] as Order[]);
      finalOrder = latestOrders[0] || null;
    }
    if (!finalOrder) {
      throw new ApiError(
        200,
        'Pesanan berhasil dibuat, silakan periksa riwayat pesanan.'
      );
    }

    return finalOrder;
  },

  async listMyOrdersPage(
    page = 0,
    pageSize = DEFAULT_ORDERS_PAGE_SIZE
  ): Promise<PaginatedResult<Order>> {
    const safePage = Math.max(0, page);
    const safeSize = Math.min(30, Math.max(1, pageSize));
    const from = safePage * safeSize;
    const to = from + safeSize - 1;

    return dedupeInflight(`orders:my:${safePage}:${safeSize}`, async () => {
      const { sb, user } = await getActiveUser();
      const { data, count, error } = await sb
        .from('orders')
        .select(ORDER_BUYER_LIST_COLS, { count: 'exact' })
        .eq('buyer_id', user.id)
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, { fallback: 'Gagal memuat riwayat pesanan.' })
        );
      }

      const items = (data || []).map((row) => mapOrderRow(row as Record<string, any>));
      const total = typeof count === 'number' ? count : from + items.length;
      return {
        items,
        total,
        hasMore: from + items.length < total,
        page: safePage,
        pageSize: safeSize,
      };
    });
  },

  async listMyOrders(): Promise<Order[]> {
    const res = await this.listMyOrdersPage(0, DEFAULT_ORDERS_PAGE_SIZE);
    return res.items;
  },

  async getMyOrder(id: string): Promise<Order> {
    const { sb, user } = await getActiveUser();
    const { data, error } = await sb
      .from('orders')
      .select(ORDER_BUYER_DETAIL_COLS)
      .eq('id', id)
      .eq('buyer_id', user.id)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 404,
        translateSupabaseError(error, { fallback: 'Pesanan tidak ditemukan.' })
      );
    }
    return mapOrderRow(data as Record<string, any>);
  },

  async cancelMyOrder(id: string, reason?: string): Promise<Order> {
    const { sb } = await getActiveUser();
    const cleanReason = reason?.trim() || null;
    const { error } = await sb.rpc('cancel_order', {
      p_order_id: id,
      p_reason: cleanReason,
    });

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, {
          preserveBusinessMessage: true,
          fallback: 'Gagal membatalkan pesanan.',
        })
      );
    }

    const updated = await this.getMyOrder(id).catch(
      () =>
        ({
          id,
          order_number: id,
          status: 'dibatalkan',
        }) as Order
    );

    return updated;
  },

  // === ULASAN PRODUK (hanya pesanan status 'selesai', maks 3 path foto relatif) ===
  async listProductReviews(
    productId: string,
    page = 0,
    pageSize = DEFAULT_REVIEWS_PAGE_SIZE
  ): Promise<ProductReviewListResponse> {
    const safePage = Math.max(0, page);
    const safeSize = Math.min(30, Math.max(1, pageSize));
    const from = safePage * safeSize;
    const to = from + safeSize - 1;

    const sb = getSupabaseClient();
    const { data, count, error } = await sb
      .from('reviews')
      .select(REVIEW_COLS, { count: 'exact' })
      .eq('product_id', productId)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, { fallback: 'Gagal memuat ulasan produk.' })
      );
    }

    const items = (data || []).map((r) => mapReviewRow(r as Record<string, any>));
    const totalCount = typeof count === 'number' ? count : from + items.length;
    const ratingCounts: Record<string, number> = {
      '5': 0,
      '4': 0,
      '3': 0,
      '2': 0,
      '1': 0,
    };
    let sum = 0;
    for (const r of items) {
      const star = String(Math.min(5, Math.max(1, Math.round(r.rating))));
      ratingCounts[star] = (ratingCounts[star] || 0) + 1;
      sum += r.rating;
    }

    return {
      summary: {
        average_rating:
          items.length > 0 ? Math.round((sum / items.length) * 10) / 10 : 0,
        total_reviews: totalCount,
        rating_counts: ratingCounts,
      },
      items,
      has_more: from + items.length < totalCount,
      total_count: totalCount,
    };
  },

  async getProductReviewEligibility(
    productId: string,
    specificOrderId?: string
  ): Promise<ReviewEligibilityResponse> {
    const sb = getSupabaseClient();
    const { data: sessionData } = await sb.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) {
      return {
        can_review: false,
        has_completed_order: false,
        reason: 'Masuk terlebih dahulu untuk menulis ulasan.',
      };
    }

    // Ambil hanya pesanan selesai milik buyer ini yang relevan (paginasi terbatasi)
    let ordQuery = sb
      .from('orders')
      .select(
        'id,status,created_at,order_items(id,order_id,product_id)'
      )
      .eq('buyer_id', user.id)
      .eq('status', 'selesai')
      .order('created_at', { ascending: false })
      .range(0, 29);

    if (specificOrderId) {
      ordQuery = ordQuery.eq('id', specificOrderId);
    }

    const { data: orderRows, error: ordErr } = await ordQuery;
    if (ordErr) {
      return {
        can_review: false,
        has_completed_order: false,
        reason: translateSupabaseError(ordErr, {
          fallback: 'Gagal memeriksa riwayat pesanan Anda.',
        }),
      };
    }

    const completedOrders = (orderRows || [])
      .map((row) => mapOrderRow(row as Record<string, any>))
      .filter((ord) => {
        const items = ord.items || ord.order_items || [];
        return items.some((it) => it.product_id === productId);
      });

    if (completedOrders.length === 0) {
      return {
        can_review: false,
        has_completed_order: false,
        reason: 'Ulasan hanya dapat ditulis setelah pesanan berstatus selesai.',
      };
    }

    const orderIds = completedOrders.map((o) => o.id);
    const { data: existingRows } = await sb
      .from('reviews')
      .select(REVIEW_COLS)
      .eq('product_id', productId)
      .eq('buyer_id', user.id)
      .in('order_id', orderIds);

    const existingList = (existingRows || []).map((r) =>
      mapReviewRow(r as Record<string, any>)
    );
    const reviewedOrderIds = new Set(existingList.map((r) => r.order_id));
    const unreviewedOrder = completedOrders.find(
      (o) => !reviewedOrderIds.has(o.id)
    );

    if (!unreviewedOrder) {
      return {
        can_review: false,
        has_completed_order: true,
        already_reviewed: true,
        remaining_review_quota: 0,
        existing_review: existingList[0],
        reason: 'Anda sudah memberikan ulasan untuk pesanan selesai produk ini.',
      };
    }

    return {
      can_review: true,
      has_completed_order: true,
      eligible_order_id: unreviewedOrder.id,
      already_reviewed: existingList.length > 0,
      remaining_review_quota: completedOrders.length - existingList.length,
    };
  },

  async getOrderReviewedProductIds(orderId: string): Promise<string[]> {
    const sb = getSupabaseClient();
    const { data: sessionData } = await sb.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) return [];

    const { data, error } = await sb
      .from('reviews')
      .select('product_id')
      .eq('order_id', orderId)
      .eq('buyer_id', user.id);

    if (error || !data) return [];
    return Array.from(
      new Set(data.map((r: { product_id: string }) => String(r.product_id)))
    );
  },

  async submitProductReview(
    productId: string,
    body: {
      order_id?: string;
      rating: number;
      comment: string;
      image_paths?: string[];
      photos?: string[];
    }
  ): Promise<ProductReview> {
    const { sb, user } = await getActiveUser();

    let targetOrderId = body.order_id;
    if (!targetOrderId) {
      const elig = await this.getProductReviewEligibility(productId);
      if (!elig.can_review || !elig.eligible_order_id) {
        throw new ApiError(
          400,
          elig.reason || 'Ulasan hanya tersedia untuk pesanan berstatus selesai.'
        );
      }
      targetOrderId = elig.eligible_order_id;
    }

    const rawPaths = body.image_paths || body.photos || [];
    const relativePaths = rawPaths
      .map((item) => toRelativeImagePath(item))
      .filter(Boolean)
      .slice(0, 3);

    const reviewerNameRaw =
      typeof user.user_metadata?.full_name === 'string' &&
      user.user_metadata.full_name.trim()
        ? user.user_metadata.full_name.trim()
        : user.email?.split('@')[0] || 'Pembeli';

    const insertPayload = {
      order_id: targetOrderId,
      product_id: productId,
      buyer_id: user.id,
      reviewer_name: reviewerNameRaw,
      rating: Math.min(5, Math.max(1, Math.round(body.rating))),
      comment: body.comment.trim(),
      image_paths: relativePaths,
      verified_purchase: true,
    };

    const { data, error } = await sb
      .from('reviews')
      .insert(insertPayload)
      .select(REVIEW_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, {
          preserveBusinessMessage: true,
          fallback:
            'Gagal mengirim ulasan. Hanya pesanan berstatus selesai yang dapat diulas.',
        })
      );
    }

    return mapReviewRow(data as Record<string, any>);
  },

  // === ADMIN CONSOLE ===
  async adminDashboard(): Promise<AdminDashboardSummary> {
    return dedupeInflight('admin:dashboard', async () => {
      const { sb, user } = await getActiveUser();
      const todayStartWibIso = getStartOfTodayWibIso();

      const [
        pendingRes,
        activeRes,
        todayOrdersRes,
        unreadChatsRes,
        lowStockRes,
        completedRes,
      ] = await Promise.all([
        sb
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'baru'),
        sb
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .in('status', ['dikonfirmasi', 'diantar']),
        sb
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', todayStartWibIso),
        sb
          .from('chat_threads')
          .select('unread_for_admin')
          .gt('unread_for_admin', 0),
        sb
          .from('products')
          .select('id', { count: 'exact', head: true })
          .eq('seller_id', user.id)
          .eq('is_active', true)
          .lte('stock', 5),
        sb
          .from('orders')
          .select('total_cod_idr,subtotal_idr,order_items(qty,cost_price_idr_snapshot)')
          .eq('status', 'selesai')
          .order('created_at', { ascending: false })
          .range(0, 29),
      ]);

      const firstError =
        pendingRes.error ||
        activeRes.error ||
        todayOrdersRes.error ||
        lowStockRes.error ||
        completedRes.error;
      if (firstError) {
        throw new ApiError(
          isPermissionDeniedError(firstError) ? 403 : 500,
          translateSupabaseError(firstError, {
            fallback: 'Gagal memuat ringkasan dashboard penjual.',
          })
        );
      }

      const unreadChatsCount =
        !unreadChatsRes.error && Array.isArray(unreadChatsRes.data)
          ? (unreadChatsRes.data as { unread_for_admin?: number | null }[]).reduce(
              (sum, row) => sum + Math.max(0, Number(row.unread_for_admin ?? 0)),
              0
            )
          : 0;

      let completedSales = 0;
      let completedProfit = 0;
      for (const row of completedRes.data || []) {
        const r = row as {
          total_cod_idr?: number | null;
          subtotal_idr?: number | null;
          order_items?: { qty?: number | null; cost_price_idr_snapshot?: number | null }[];
        };
        completedSales += Number(r.total_cod_idr ?? 0);
        const rev = Number(r.subtotal_idr ?? 0);
        const itemCost = Array.isArray(r.order_items)
          ? r.order_items.reduce(
              (acc, it) =>
                acc + Number(it.cost_price_idr_snapshot ?? 0) * Number(it.qty ?? 0),
              0
            )
          : 0;
        completedProfit += rev - itemCost;
      }

      return {
        pending_orders_count: pendingRes.count ?? 0,
        active_orders_count: activeRes.count ?? 0,
        today_orders_count: todayOrdersRes.count ?? 0,
        unread_chats_count: unreadChatsCount,
        completed_sales_idr: completedSales,
        completed_profit_idr: completedProfit,
        low_stock_count: lowStockRes.count ?? 0,
      };
    });
  },

  async adminListOrdersPage(
    params: AdminOrderPageQuery = {}
  ): Promise<PaginatedResult<Order>> {
    const page = Math.max(0, params.page ?? 0);
    const pageSize = Math.min(30, Math.max(1, params.pageSize ?? 25));
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const statusKey = params.status || 'all';
    const cleanSearch = (params.search || '').trim();
    const dedupeKey = `admin:orders:${page}:${pageSize}:${statusKey}:${cleanSearch}`;

    return dedupeInflight(dedupeKey, async () => {
      const { sb } = await getActiveUser();
      let query = sb
        .from('orders')
        .select(ORDER_ADMIN_COLS, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to);

      if (params.status && params.status !== 'all') {
        query = query.eq('status', params.status);
      }
      if (cleanSearch) {
        const safeTerm = cleanSearch.replace(/[%_,]/g, ' ').trim();
        if (safeTerm) {
          query = query.or(
            `order_number.ilike.%${safeTerm}%,recipient_name.ilike.%${safeTerm}%,recipient_phone.ilike.%${safeTerm}%,tracking_number.ilike.%${safeTerm}%`
          );
        }
      }

      const { data, count, error } = await query;
      if (error) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, {
            fallback: 'Gagal memuat daftar pesanan masuk.',
          })
        );
      }

      const items = (data || []).map((row) => mapOrderRow(row as Record<string, any>));
      const total = typeof count === 'number' ? count : from + items.length;
      return {
        items,
        total,
        hasMore: from + items.length < total,
        page,
        pageSize,
      };
    });
  },

  async adminListOrders(): Promise<Order[]> {
    const res = await this.adminListOrdersPage({ page: 0, pageSize: 25 });
    return res.items;
  },

  // Admin hanya boleh mengubah kolom status dan tracking_number
  async adminUpdateOrderStatus(
    id: string,
    status: OrderStatus,
    trackingNumber?: string | null
  ): Promise<Order> {
    const { sb } = await getActiveUser();
    const updatePatch: { status: OrderStatus; tracking_number?: string | null } = {
      status,
    };
    if (trackingNumber !== undefined) {
      updatePatch.tracking_number = trackingNumber ? trackingNumber.trim() : null;
    }

    const { data, error } = await sb
      .from('orders')
      .update(updatePatch)
      .eq('id', id)
      .select(ORDER_ADMIN_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, {
          preserveBusinessMessage: true,
          fallback: 'Gagal memperbarui status pesanan.',
        })
      );
    }

    return mapOrderRow(data as Record<string, any>);
  },

  async adminListProductsPage(
    params: AdminProductPageQuery = {}
  ): Promise<PaginatedResult<Product>> {
    const page = Math.max(0, params.page ?? 0);
    const pageSize = Math.min(30, Math.max(1, params.pageSize ?? DEFAULT_PRODUCTS_PAGE_SIZE));
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const cleanSearch = (params.search || '').trim();
    const dedupeKey = `admin:products:${page}:${pageSize}:${params.venueSlug || 'all'}:${params.categoryId || 'all'}:${params.stockFilter || 'all'}:${cleanSearch}`;

    return dedupeInflight(dedupeKey, async () => {
      const { sb, user } = await getActiveUser();
      const categories = await this.adminListCategories().catch(() => [] as Category[]);
      const categoryMap = new Map(categories.map((c) => [c.id, c]));

      let query = sb
        .from('products')
        .select(PRODUCT_ADMIN_COLS, { count: 'exact' })
        .eq('seller_id', user.id)
        .order('created_at', { ascending: false })
        .range(from, to);

      if (params.venueSlug && params.venueSlug !== 'all') {
        query = query.eq('venue_slug', params.venueSlug);
      }
      if (params.categoryId && params.categoryId !== 'all') {
        query = query.eq('category_id', params.categoryId);
      }
      if (params.stockFilter === 'low') {
        query = query.eq('is_active', true).gt('stock', 0).lte('stock', 5);
      } else if (params.stockFilter === 'out') {
        query = query.lte('stock', 0);
      } else if (params.stockFilter === 'inactive') {
        query = query.eq('is_active', false);
      }
      if (cleanSearch) {
        const safeTerm = cleanSearch.replace(/[%_,]/g, ' ').trim();
        if (safeTerm) {
          query = query.ilike('name', `%${safeTerm}%`);
        }
      }

      const { data, count, error } = await query;
      if (error) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, { fallback: 'Gagal memuat produk penjual.' })
        );
      }

      const items = (data || []).map((row) =>
        mapProductRow(row as Record<string, any>, categoryMap)
      );
      const total = typeof count === 'number' ? count : from + items.length;
      return {
        items,
        total,
        hasMore: from + items.length < total,
        page,
        pageSize,
      };
    });
  },

  async adminListProducts(): Promise<Product[]> {
    const res = await this.adminListProductsPage({
      page: 0,
      pageSize: DEFAULT_PRODUCTS_PAGE_SIZE,
    });
    return res.items;
  },

  async adminCreateProduct(p: ProductPayload): Promise<Product> {
    const { sb, user } = await getActiveUser();
    const rawPaths =
      p.image_paths && p.image_paths.length > 0
        ? p.image_paths
        : p.image_url
        ? [p.image_url]
        : [];
    const relativePaths = rawPaths.map((x) => toRelativeImagePath(x)).filter(Boolean);
    const variantsJsonb = sanitizeVariantsForWrite(p.variants);

    const payload = {
      seller_id: user.id,
      category_id: p.category_id || null,
      venue_slug: p.venue_slug || 'pasar-inpres',
      name: p.name.trim(),
      slug:
        (p.slug || '').trim() ||
        `${p.name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')}-${Date.now().toString(36)}`,
      description: (p.description || '').trim(),
      price: Math.max(0, Math.round(Number(p.price_idr) || 0)),
      cost_price_idr: Math.max(0, Math.round(Number(p.cost_price_idr) || 0)),
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      weight_gram: Math.max(0, Math.floor(Number(p.weight_gram) || 0)),
      unit: (p.unit || 'pcs').trim() || 'pcs',
      image_paths: relativePaths,
      estimated_delivery_text: (p.estimated_delivery_text || '').trim() || null,
      is_featured: Boolean(p.is_featured),
      is_active: p.is_active !== false,
      variant_group_name: variantsJsonb.length > 0 ? p.variant_group_name?.trim() || 'Varian' : null,
      variant_note: variantsJsonb.length > 0 ? p.variant_note?.trim() || null : null,
      variants: variantsJsonb,
    };

    const { data, error } = await sb
      .from('products')
      .insert(payload)
      .select(PRODUCT_ADMIN_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menambahkan produk baru.' })
      );
    }
    return mapProductRow(data as Record<string, any>);
  },

  async adminUpdateProduct(id: string, p: ProductPayload): Promise<Product> {
    const { sb, user } = await getActiveUser();
    const rawPaths =
      p.image_paths && p.image_paths.length > 0
        ? p.image_paths
        : p.image_url
        ? [p.image_url]
        : [];
    const relativePaths = rawPaths.map((x) => toRelativeImagePath(x)).filter(Boolean);
    const variantsJsonb = sanitizeVariantsForWrite(p.variants);

    const payload = {
      category_id: p.category_id || null,
      venue_slug: p.venue_slug || 'pasar-inpres',
      name: p.name.trim(),
      ...(p.slug ? { slug: p.slug.trim() } : {}),
      description: (p.description || '').trim(),
      price: Math.max(0, Math.round(Number(p.price_idr) || 0)),
      cost_price_idr: Math.max(0, Math.round(Number(p.cost_price_idr) || 0)),
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      weight_gram: Math.max(0, Math.floor(Number(p.weight_gram) || 0)),
      unit: (p.unit || 'pcs').trim() || 'pcs',
      image_paths: relativePaths,
      estimated_delivery_text: (p.estimated_delivery_text || '').trim() || null,
      is_featured: Boolean(p.is_featured),
      is_active: p.is_active !== false,
      variant_group_name: variantsJsonb.length > 0 ? p.variant_group_name?.trim() || 'Varian' : null,
      variant_note: variantsJsonb.length > 0 ? p.variant_note?.trim() || null : null,
      variants: variantsJsonb,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await sb
      .from('products')
      .update(payload)
      .eq('id', id)
      .eq('seller_id', user.id)
      .select(PRODUCT_ADMIN_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal memperbarui data produk.' })
      );
    }
    return mapProductRow(data as Record<string, any>);
  },

  async adminDeleteProduct(id: string): Promise<void> {
    const { sb, user } = await getActiveUser();
    const { error } = await sb
      .from('products')
      .delete()
      .eq('id', id)
      .eq('seller_id', user.id);

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menghapus produk.' })
      );
    }
  },

  async adminListCategories(forceRefresh = false): Promise<Category[]> {
    if (!forceRefresh) {
      const cached = readCache(adminCategoriesCache);
      if (cached) return cached;
    }

    return dedupeInflight('admin:categories', async () => {
      if (!forceRefresh) {
        const cached = readCache(adminCategoriesCache);
        if (cached) return cached;
      }

      const sb = getSupabaseClient();
      const { data, error } = await sb
        .from('categories')
        .select(CATEGORY_COLS)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true });

      if (error) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, { fallback: 'Gagal memuat daftar kategori.' })
        );
      }
      const mapped = (data || []).map((row, idx) =>
        mapCategoryRow(row as Record<string, any>, idx)
      );
      adminCategoriesCache = writeCache(mapped);
      categoriesCache = writeCache(mapped.filter((c) => c.is_active));
      return mapped;
    });
  },

  async adminCreateCategory(payload: Omit<Category, 'id'>): Promise<Category> {
    const { sb } = await getActiveUser();
    const insertPayload = {
      name: payload.name.trim(),
      slug: payload.slug.trim(),
      icon_name: payload.icon_name || 'package',
      venue_slug: payload.venue_slug || 'pasar-inpres',
      sort_order: Math.max(1, Math.floor(Number(payload.sort_order) || 1)),
      is_active: payload.is_active !== false,
    };

    const { data, error } = await sb
      .from('categories')
      .insert(insertPayload)
      .select(CATEGORY_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menambahkan kategori.' })
      );
    }
    invalidateCategoriesCache();
    return mapCategoryRow(data as Record<string, any>);
  },

  async adminUpdateCategory(
    id: string,
    payload: Omit<Category, 'id'>
  ): Promise<Category> {
    const { sb } = await getActiveUser();
    const updatePayload = {
      name: payload.name.trim(),
      slug: payload.slug.trim(),
      icon_name: payload.icon_name || 'package',
      venue_slug: payload.venue_slug || 'pasar-inpres',
      sort_order: Math.max(1, Math.floor(Number(payload.sort_order) || 1)),
      is_active: payload.is_active !== false,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await sb
      .from('categories')
      .update(updatePayload)
      .eq('id', id)
      .select(CATEGORY_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal memperbarui kategori.' })
      );
    }
    invalidateCategoriesCache();
    return mapCategoryRow(data as Record<string, any>);
  },

  async adminDeleteCategory(id: string): Promise<void> {
    const { sb } = await getActiveUser();
    const { error } = await sb.from('categories').delete().eq('id', id);

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menghapus kategori.' })
      );
    }
    invalidateCategoriesCache();
  },

  async adminListVenues(forceRefresh = false): Promise<ShoppingVenue[]> {
    if (!forceRefresh) {
      const cached = readCache(adminVenuesCache);
      if (cached) return cached;
    }

    return dedupeInflight('admin:venues', async () => {
      if (!forceRefresh) {
        const cached = readCache(adminVenuesCache);
        if (cached) return cached;
      }

      const sb = getSupabaseClient();
      const { data, error } = await sb
        .from('shopping_venues')
        .select(VENUE_COLS)
        .order('sort_order', { ascending: true });

      if (error) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, { fallback: 'Gagal memuat tujuan belanja.' })
        );
      }
      const mapped = (data || []).map((row, idx) =>
        mapVenueRow(row as Record<string, any>, idx)
      );
      adminVenuesCache = writeCache(mapped);
      venuesCache = writeCache(mapped.filter((v) => v.is_active));
      return mapped;
    });
  },

  async adminCreateVenue(
    payload: Omit<ShoppingVenue, 'id'>
  ): Promise<ShoppingVenue> {
    const { sb } = await getActiveUser();
    const insertPayload = {
      slug: payload.slug.trim(),
      name: payload.name.trim(),
      subtitle: payload.subtitle.trim(),
      icon_name: payload.icon_name || 'store',
      sort_order: Math.max(1, Math.floor(Number(payload.sort_order) || 1)),
      is_active: payload.is_active !== false,
    };

    const { data, error } = await sb
      .from('shopping_venues')
      .insert(insertPayload)
      .select(VENUE_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menambahkan tujuan belanja.' })
      );
    }
    invalidateVenuesCache();
    return mapVenueRow(data as Record<string, any>);
  },

  async adminUpdateVenue(
    id: string,
    payload: Omit<ShoppingVenue, 'id'>
  ): Promise<ShoppingVenue> {
    const { sb } = await getActiveUser();
    const updatePayload = {
      slug: payload.slug.trim(),
      name: payload.name.trim(),
      subtitle: payload.subtitle.trim(),
      icon_name: payload.icon_name || 'store',
      sort_order: Math.max(1, Math.floor(Number(payload.sort_order) || 1)),
      is_active: payload.is_active !== false,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await sb
      .from('shopping_venues')
      .update(updatePayload)
      .eq('id', id)
      .select(VENUE_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal memperbarui tujuan belanja.' })
      );
    }
    invalidateVenuesCache();
    return mapVenueRow(data as Record<string, any>);
  },

  async adminDeleteVenue(id: string): Promise<void> {
    const { sb } = await getActiveUser();
    const { error } = await sb.from('shopping_venues').delete().eq('id', id);

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menghapus tujuan belanja.' })
      );
    }
    invalidateVenuesCache();
  },

  async adminGetStoreSettings(forceRefresh = false): Promise<StoreSettingsAdmin> {
    const { sb } = await getActiveUser();
    if (!forceRefresh) {
      const cached = readCache(storeSettingsCache);
      if (cached) return cached;
    }

    return dedupeInflight('admin:store_settings', async () => {
      if (!forceRefresh) {
        const cached = readCache(storeSettingsCache);
        if (cached) return cached;
      }

      const { data, error } = await sb
        .from('store_settings')
        .select(STORE_SETTINGS_COLS)
        .eq('id', 1)
        .single();

      if (error || !data) {
        throw new ApiError(
          isPermissionDeniedError(error) ? 403 : 500,
          translateSupabaseError(error, { fallback: 'Gagal memuat pengaturan toko.' })
        );
      }
      const mapped = mapStoreSettingsRow(data as Record<string, any>);
      storeSettingsCache = writeCache(mapped);
      return mapped;
    });
  },

  async adminUpdateStoreSettings(
    payload: StoreSettingsAdmin
  ): Promise<StoreSettingsAdmin> {
    const { sb } = await getActiveUser();
    const relLogo = payload.logo_url
      ? toRelativeImagePath(payload.logo_url) || payload.logo_url.trim()
      : null;
    const opDays =
      Array.isArray(payload.operating_days) && payload.operating_days.length > 0
        ? payload.operating_days
        : DEFAULT_OPERATING_DAYS;

    const updatePayload = {
      store_name: payload.store_name.trim(),
      logo_text: payload.logo_text.trim(),
      logo_url: relLogo,
      primary_color: payload.primary_color.trim(),
      whatsapp_number: (payload.whatsapp_number || '').trim(),
      store_address: (payload.store_address || '').trim(),
      regency_name: (payload.regency_name || '').trim(),
      operating_days: opDays,
      operating_open_time: (payload.operating_open_time || DEFAULT_OPEN_TIME).trim(),
      operating_close_time: (payload.operating_close_time || DEFAULT_CLOSE_TIME).trim(),
      product_grid_columns_mobile: normalizeGridMobile(payload.product_grid_columns_mobile),
      product_grid_columns_desktop: normalizeGridDesktop(payload.product_grid_columns_desktop),
      latitude: payload.latitude,
      longitude: payload.longitude,
      service_radius_km: Number(payload.service_radius_km ?? 15),
      base_shipping_fee_idr: Math.max(0, Math.round(Number(payload.base_shipping_fee_idr ?? 0))),
      per_km_fee_idr: Math.max(0, Math.round(Number(payload.per_km_fee_idr ?? 0))),
      round_up_km: payload.round_up_km !== false,
      provisional_shipping_fee_idr: Math.max(
        0,
        Math.round(Number(payload.provisional_shipping_fee_idr ?? 0))
      ),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await sb
      .from('store_settings')
      .update(updatePayload)
      .eq('id', 1)
      .select(STORE_SETTINGS_COLS)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menyimpan pengaturan toko.' })
      );
    }

    const mapped = mapStoreSettingsRow(data as Record<string, any>);
    storeSettingsCache = writeCache(mapped);
    return mapped;
  },
};
