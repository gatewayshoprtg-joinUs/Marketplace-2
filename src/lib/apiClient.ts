import {
  Address,
  AdminDashboardSummary,
  Category,
  Order,
  OrderItem,
  OrderStatus,
  Product,
  ProductReview,
  ProductReviewListResponse,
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
import { getSupabaseClient, isSupabaseConfigured, translateSupabaseError } from './supabase';
import { mockStore } from './mockStore';
import { emitTransactionSyncEvent } from './externalNotifications';
import { DEFAULT_CLOSE_TIME, DEFAULT_OPEN_TIME, DEFAULT_OPERATING_DAYS } from './format';
import { DEFAULT_VENUES } from './venues';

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
  items: { product_id: string; variant_id?: string; quantity: number }[];
  address: {
    recipient_name: string;
    phone: string;
    province: string;
    city: string;
    district: string;
    postal_code: string;
    address_detail: string;
  };
  courier_note: string;
}

const DEFAULT_PUBLIC_CONFIG: PublicStoreConfig = {
  store_name: defaultStoreConfig.storeName,
  logo_text: defaultStoreConfig.logoText,
  logo_url: defaultStoreConfig.logoUrl,
  primary_color: defaultStoreConfig.primaryColor,
  whatsapp_number: defaultStoreConfig.whatsappNumber,
  store_address: defaultStoreConfig.storeAddress,
  regency_name: defaultStoreConfig.regencyName,
  store_coordinates_set: false,
  latitude: null,
  longitude: null,
  service_radius_km: 25,
  base_shipping_fee_idr: 0,
  per_km_fee_idr: 0,
  round_up_km: true,
  provisional_shipping_fee_idr: 0,
  routing_configured: true,
  operating_days: DEFAULT_OPERATING_DAYS,
  operating_open_time: DEFAULT_OPEN_TIME,
  operating_close_time: DEFAULT_CLOSE_TIME,
  product_grid_columns_mobile: 2,
  product_grid_columns_desktop: 4,
};

let inMemoryStoreSettings: StoreSettingsAdmin = {
  store_name: DEFAULT_PUBLIC_CONFIG.store_name,
  logo_text: DEFAULT_PUBLIC_CONFIG.logo_text,
  logo_url: DEFAULT_PUBLIC_CONFIG.logo_url,
  primary_color: DEFAULT_PUBLIC_CONFIG.primary_color,
  whatsapp_number: DEFAULT_PUBLIC_CONFIG.whatsapp_number,
  store_address: DEFAULT_PUBLIC_CONFIG.store_address,
  regency_name: DEFAULT_PUBLIC_CONFIG.regency_name,
  latitude: DEFAULT_PUBLIC_CONFIG.latitude ?? null,
  longitude: DEFAULT_PUBLIC_CONFIG.longitude ?? null,
  service_radius_km: DEFAULT_PUBLIC_CONFIG.service_radius_km,
  base_shipping_fee_idr: DEFAULT_PUBLIC_CONFIG.base_shipping_fee_idr,
  per_km_fee_idr: DEFAULT_PUBLIC_CONFIG.per_km_fee_idr,
  round_up_km: DEFAULT_PUBLIC_CONFIG.round_up_km,
  provisional_shipping_fee_idr: DEFAULT_PUBLIC_CONFIG.provisional_shipping_fee_idr,
  operating_days: DEFAULT_PUBLIC_CONFIG.operating_days,
  operating_open_time: DEFAULT_PUBLIC_CONFIG.operating_open_time,
  operating_close_time: DEFAULT_PUBLIC_CONFIG.operating_close_time,
  product_grid_columns_mobile: DEFAULT_PUBLIC_CONFIG.product_grid_columns_mobile,
  product_grid_columns_desktop: DEFAULT_PUBLIC_CONFIG.product_grid_columns_desktop,
};

let inMemoryVenues: ShoppingVenue[] = [...DEFAULT_VENUES];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const code = (e.code || '').toUpperCase();
  const msg = (e.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('column') && msg.includes('does not exist') ||
    msg.includes('could not find the') && msg.includes('column')
  );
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

function mapProductRow(
  row: Record<string, any>,
  categoryMap?: Map<string, Category>
): Product {
  const rawPaths: string[] = Array.isArray(row.image_paths)
    ? row.image_paths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];
  const primaryRelOrUrl = rawPaths[0] || (typeof row.image_url === 'string' ? row.image_url : '');
  const resolvedPrimary = resolveImageUrl(primaryRelOrUrl);
  const weightGram = Number(row.weight_gram ?? 0);
  const catId = row.category_id ? String(row.category_id) : null;
  const joinedCat = row.categories && typeof row.categories === 'object' ? row.categories : null;
  const fallbackCat = catId ? categoryMap?.get(catId) : undefined;

  return {
    id: String(row.id),
    seller_id: row.seller_id ? String(row.seller_id) : undefined,
    category_id: catId,
    category_name: String(joinedCat?.name || fallbackCat?.name || row.category_name || ''),
    venue_slug: row.venue_slug ? String(row.venue_slug) : fallbackCat?.venue_slug,
    name: String(row.name || ''),
    slug: String(row.slug || row.id || ''),
    description: String(row.description || ''),
    price_idr: Number(row.price ?? row.price_idr ?? 0),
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
    variants: Array.isArray(row.variants) ? row.variants : undefined,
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
  const qty = Number(row.qty ?? row.quantity ?? 1);
  const price = Number(
    row.price_snapshot ??
      row.price ??
      row.unit_price ??
      row.price_idr_snapshot ??
      0
  );
  const subtotal = Number(row.subtotal ?? row.subtotal_idr ?? price * qty);
  const rawImg = row.product_image_snapshot || row.image_path || '';
  return {
    id: String(row.id),
    order_id: String(row.order_id || ''),
    product_id: String(row.product_id || ''),
    qty,
    quantity: qty,
    variant_id: row.variant_id ? String(row.variant_id) : undefined,
    variant_name_snapshot: row.variant_name_snapshot
      ? String(row.variant_name_snapshot)
      : undefined,
    product_name_snapshot: String(
      row.product_name_snapshot || row.product_name || row.name || 'Produk'
    ),
    product_image_snapshot: rawImg ? resolveImageUrl(String(rawImg)) : undefined,
    unit_snapshot: String(row.unit_snapshot || row.unit || 'pcs'),
    price_idr_snapshot: price,
    cost_price_idr_snapshot:
      row.cost_price_idr_snapshot !== undefined && row.cost_price_idr_snapshot !== null
        ? Number(row.cost_price_idr_snapshot)
        : undefined,
    subtotal_idr: subtotal,
  };
}

function mapOrderRow(row: Record<string, any>): Order {
  const addrObj =
    row.address && typeof row.address === 'object' ? row.address : {};
  const rawItems = Array.isArray(row.order_items)
    ? row.order_items
    : Array.isArray(row.items)
    ? row.items
    : [];
  const mappedItems = rawItems.map((it: Record<string, any>) => mapOrderItemRow(it));

  const subtotalFromItems = mappedItems.reduce((s, it) => s + it.subtotal_idr, 0);
  const shippingFee = Number(row.shipping_fee ?? row.shipping_fee_idr ?? 0);
  const totalAmount = Number(
    row.total_amount ??
      row.total_price ??
      row.total_cod_idr ??
      subtotalFromItems + shippingFee
  );
  const subtotalAmount = Number(
    row.subtotal_amount ?? row.subtotal_idr ?? (subtotalFromItems || totalAmount - shippingFee)
  );

  const city = String(row.city || addrObj.city || row.regency || '');
  const addressDetail = String(
    row.address_detail || addrObj.address_detail || row.street_address || ''
  );
  const postalCode = String(row.postal_code || addrObj.postal_code || '');

  return {
    id: String(row.id),
    order_number: String(
      row.order_number || `ORD-${String(row.id).slice(0, 8).toUpperCase()}`
    ),
    user_id: String(row.user_id || row.buyer_id || ''),
    seller_id: row.seller_id ? String(row.seller_id) : undefined,
    status: normalizeOrderStatus(row.status),
    tracking_number: row.tracking_number ? String(row.tracking_number) : null,
    recipient_name: String(
      row.recipient_name || addrObj.recipient_name || 'Pembeli'
    ),
    recipient_phone: String(
      row.recipient_phone || addrObj.phone || row.phone || ''
    ),
    province: String(row.province || addrObj.province || ''),
    regency: city,
    city,
    district: String(row.district || addrObj.district || ''),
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
    courier_note: String(row.notes ?? row.courier_note ?? ''),
    notes: String(row.notes ?? row.courier_note ?? ''),
    route_distance_km: null,
    shipping_status: 'calculated',
    shipping_note: '',
    subtotal_idr: subtotalAmount,
    shipping_fee_idr: shippingFee,
    total_cod_idr: totalAmount,
    cod_confirmed: true,
    cancel_reason: String(row.cancel_reason || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || row.created_at || ''),
    items: mappedItems,
    order_items: mappedItems,
    history: Array.isArray(row.history) ? row.history : [],
  };
}

function mapReviewRow(row: Record<string, any>): ProductReview {
  const paths: string[] = Array.isArray(row.image_paths)
    ? row.image_paths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : Array.isArray(row.photos)
    ? row.photos.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];
  return {
    id: String(row.id),
    product_id: String(row.product_id || ''),
    order_id: row.order_id ? String(row.order_id) : undefined,
    user_id: row.user_id ? String(row.user_id) : undefined,
    reviewer_name: String(row.reviewer_name || 'Pembeli Terverifikasi'),
    rating: Math.min(5, Math.max(1, Number(row.rating || 5))),
    comment: String(row.comment || ''),
    image_paths: paths,
    photos: paths.map((p) => resolveImageUrl(p)).filter(Boolean),
    verified_purchase: true,
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || row.created_at || ''),
  };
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
  // === KONFIGURASI TAMPILAN TOKO ===
  async getPublicStoreConfig(): Promise<PublicStoreConfig> {
    return {
      ...DEFAULT_PUBLIC_CONFIG,
      store_name: inMemoryStoreSettings.store_name,
      logo_text: inMemoryStoreSettings.logo_text,
      logo_url: inMemoryStoreSettings.logo_url,
      primary_color: inMemoryStoreSettings.primary_color,
      whatsapp_number: inMemoryStoreSettings.whatsapp_number,
      store_address: inMemoryStoreSettings.store_address,
      regency_name: inMemoryStoreSettings.regency_name,
      operating_days: inMemoryStoreSettings.operating_days,
      operating_open_time: inMemoryStoreSettings.operating_open_time,
      operating_close_time: inMemoryStoreSettings.operating_close_time,
      product_grid_columns_mobile: inMemoryStoreSettings.product_grid_columns_mobile,
      product_grid_columns_desktop: inMemoryStoreSettings.product_grid_columns_desktop,
    };
  },

  async listVenues(): Promise<ShoppingVenue[]> {
    return inMemoryVenues.filter((v) => v.is_active);
  },

  // === KATEGORI ===
  async listCategories(): Promise<Category[]> {
    if (!isSupabaseConfigured) {
      return mockStore.listCategories();
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from('categories')
      .select('*')
      .order('name', { ascending: true });
    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, { fallback: 'Gagal memuat kategori produk.' })
      );
    }
    return (data || [])
      .map((row, idx) => mapCategoryRow(row as Record<string, any>, idx))
      .filter((c) => c.is_active);
  },

  // === PRODUK PUBLIK (is_active = true) ===
  async listProducts(categorySlug = '', search = ''): Promise<Product[]> {
    if (!isSupabaseConfigured) {
      return mockStore.listProducts(categorySlug, search);
    }
    const sb = getSupabaseClient();
    const categories = await this.listCategories().catch(() => [] as Category[]);
    const categoryMap = new Map(categories.map((c) => [c.id, c]));

    let targetCategoryId: string | null = null;
    if (categorySlug) {
      const matched = categories.find((c) => c.slug === categorySlug);
      if (!matched) return [];
      targetCategoryId = matched.id;
    }

    let query = sb
      .from('products')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (targetCategoryId) {
      query = query.eq('category_id', targetCategoryId);
    }

    const { data, error } = await query;
    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, { fallback: 'Gagal memuat katalog produk.' })
      );
    }

    let mapped = (data || []).map((row) =>
      mapProductRow(row as Record<string, any>, categoryMap)
    );

    const q = search.trim().toLowerCase();
    if (q) {
      mapped = mapped.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.category_name || '').toLowerCase().includes(q)
      );
    }
    return mapped;
  },

  // === PROFIL PENGGUNA (profiles: id, full_name, phone, role; retry max 3x @ 500ms) ===
  async getMe(): Promise<Profile | null> {
    if (!isSupabaseConfigured) {
      return mockStore.getMe();
    }
    const sb = getSupabaseClient();
    const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
    if (sessionErr) {
      throw new ApiError(401, translateSupabaseError(sessionErr));
    }
    const session = sessionData.session;
    if (!session?.user) return null;

    let profileRow: Record<string, any> | null = null;
    let lastError: unknown = null;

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
      profileRow.role === 'admin' ? 'admin' : 'buyer';

    return {
      id: String(profileRow.id),
      email: session.user.email || '',
      full_name: String(profileRow.full_name || ''),
      phone: String(profileRow.phone || ''),
      role: roleValue,
      created_at: String(profileRow.created_at || ''),
      updated_at: String(profileRow.updated_at || ''),
    };
  },

  // Hanya mengizinkan perubahan full_name & phone (JANGAN pernah menyentuh role)
  async updateMe(body: { full_name: string; phone: string }): Promise<Profile> {
    if (!isSupabaseConfigured) {
      try {
        return mockStore.updateMe(body);
      } catch (err) {
        throw new ApiError(401, err instanceof Error ? err.message : 'Gagal memperbarui profil.');
      }
    }
    const { sb, user } = await getActiveUser();
    const { data, error } = await sb
      .from('profiles')
      .update({
        full_name: body.full_name.trim(),
        phone: body.phone.trim(),
      })
      .eq('id', user.id)
      .select('id, full_name, phone, role')
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal memperbarui profil.' })
      );
    }

    return {
      id: String(data.id),
      email: user.email || '',
      full_name: String(data.full_name || ''),
      phone: String(data.phone || ''),
      role: data.role === 'admin' ? 'admin' : 'buyer',
      created_at: '',
      updated_at: '',
    };
  },

  // === ALAMAT PENGANTARAN (CRUD tabel addresses milik sendiri) ===
  async listAddresses(): Promise<Address[]> {
    if (!isSupabaseConfigured) {
      return mockStore.listAddresses();
    }
    const { sb, user } = await getActiveUser();
    const { data, error } = await sb
      .from('addresses')
      .select('id, user_id, recipient_name, phone, province, city, district, postal_code, address_detail')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      // Fallback jika kolom created_at tidak ada di tabel addresses
      if (isMissingColumnError(error)) {
        const retry = await sb
          .from('addresses')
          .select('id, user_id, recipient_name, phone, province, city, district, postal_code, address_detail')
          .eq('user_id', user.id);
        if (retry.error) {
          throw new ApiError(
            isPermissionDeniedError(retry.error) ? 403 : 500,
            translateSupabaseError(retry.error, { fallback: 'Gagal memuat alamat.' })
          );
        }
        return (retry.data || []).map((r) => mapAddressRow(r as Record<string, any>));
      }
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, { fallback: 'Gagal memuat daftar alamat.' })
      );
    }

    return (data || []).map((r) => mapAddressRow(r as Record<string, any>));
  },

  async createAddress(body: Omit<Address, 'id'>): Promise<Address> {
    if (!isSupabaseConfigured) {
      try {
        return mockStore.createAddress(body);
      } catch (err) {
        throw new ApiError(400, err instanceof Error ? err.message : 'Gagal menyimpan alamat baru.');
      }
    }
    const { sb, user } = await getActiveUser();
    const payload = {
      user_id: user.id,
      recipient_name: body.recipient_name.trim(),
      phone: body.phone.trim(),
      province: body.province.trim(),
      city: (body.city || body.regency || '').trim(),
      district: body.district.trim(),
      postal_code: (body.postal_code || '').trim(),
      address_detail: (body.address_detail || body.street_address || '').trim(),
    };

    const { data, error } = await sb
      .from('addresses')
      .insert(payload)
      .select('id, user_id, recipient_name, phone, province, city, district, postal_code, address_detail')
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
    if (!isSupabaseConfigured) {
      try {
        return mockStore.updateAddress(id, body);
      } catch (err) {
        throw new ApiError(400, err instanceof Error ? err.message : 'Gagal memperbarui alamat.');
      }
    }
    const { sb, user } = await getActiveUser();
    const payload = {
      recipient_name: body.recipient_name.trim(),
      phone: body.phone.trim(),
      province: body.province.trim(),
      city: (body.city || body.regency || '').trim(),
      district: body.district.trim(),
      postal_code: (body.postal_code || '').trim(),
      address_detail: (body.address_detail || body.street_address || '').trim(),
    };

    const { data, error } = await sb
      .from('addresses')
      .update(payload)
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id, user_id, recipient_name, phone, province, city, district, postal_code, address_detail')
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
    if (!isSupabaseConfigured) {
      mockStore.deleteAddress(id);
      return;
    }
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
    if (!isSupabaseConfigured) {
      try {
        return mockStore.createOrder(payload);
      } catch (err) {
        throw new ApiError(400, err instanceof Error ? err.message : 'Gagal membuat pesanan COD.');
      }
    }
    const { sb } = await getActiveUser();

    if (!payload.seller_id) {
      throw new ApiError(400, 'Penjual produk tidak ditemukan untuk pesanan ini.');
    }
    if (!payload.items || payload.items.length === 0) {
      throw new ApiError(400, 'Keranjang belanja masih kosong.');
    }

    const { data, error } = await sb.rpc('create_order', {
      p_seller_id: payload.seller_id,
      p_items: payload.items.map((it) => ({
        product_id: it.product_id,
        qty: it.quantity,
      })),
      p_address: {
        recipient_name: payload.address.recipient_name.trim(),
        phone: payload.address.phone.trim(),
        province: payload.address.province.trim(),
        city: payload.address.city.trim(),
        district: payload.address.district.trim(),
        postal_code: payload.address.postal_code.trim(),
        address_detail: payload.address.address_detail.trim(),
      },
      p_notes: payload.courier_note.trim(),
    });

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
    if (!finalOrder && data && typeof data === 'object' && !Array.isArray(data)) {
      finalOrder = mapOrderRow(data as Record<string, any>);
    }
    if (!finalOrder) {
      const latestOrders = await this.listMyOrders().catch(() => [] as Order[]);
      finalOrder = latestOrders[0] || null;
    }
    if (!finalOrder) {
      throw new ApiError(200, 'Pesanan berhasil dibuat, silakan periksa riwayat pesanan.');
    }

    emitTransactionSyncEvent({
      type: 'order_created',
      roleTarget: 'all',
      orderId: finalOrder.id,
      orderNumber: finalOrder.order_number,
    });
    return finalOrder;
  },

  async listMyOrders(): Promise<Order[]> {
    if (!isSupabaseConfigured) {
      return mockStore.listMyOrders();
    }
    const { sb, user } = await getActiveUser();
    const { data, error } = await sb
      .from('orders')
      .select('*, order_items(*)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, { fallback: 'Gagal memuat riwayat pesanan.' })
      );
    }

    return (data || []).map((row) => mapOrderRow(row as Record<string, any>));
  },

  async getMyOrder(id: string): Promise<Order> {
    if (!isSupabaseConfigured) {
      try {
        return mockStore.getMyOrder(id);
      } catch (err) {
        throw new ApiError(404, err instanceof Error ? err.message : 'Pesanan tidak ditemukan.');
      }
    }
    const { sb, user } = await getActiveUser();
    const { data, error } = await sb
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    if (error || !data) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 404,
        translateSupabaseError(error, { fallback: 'Pesanan tidak ditemukan.' })
      );
    }
    return mapOrderRow(data as Record<string, any>);
  },

  async cancelMyOrder(id: string): Promise<Order> {
    if (!isSupabaseConfigured) {
      try {
        return mockStore.cancelMyOrder(id);
      } catch (err) {
        throw new ApiError(400, err instanceof Error ? err.message : 'Gagal membatalkan pesanan.');
      }
    }
    const { sb } = await getActiveUser();
    const { error } = await sb.rpc('cancel_order', { p_order_id: id });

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

    emitTransactionSyncEvent({
      type: 'order_updated',
      roleTarget: 'all',
      orderId: updated.id,
      orderNumber: updated.order_number,
    });
    return updated;
  },

  // === ULASAN PRODUK (hanya pesanan status 'selesai', maks 3 path foto relatif) ===
  async listProductReviews(productId: string): Promise<ProductReviewListResponse> {
    if (!isSupabaseConfigured) {
      return mockStore.listProductReviews(productId);
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from('reviews')
      .select('*')
      .eq('product_id', productId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, { fallback: 'Gagal memuat ulasan produk.' })
      );
    }

    const items = (data || []).map((r) => mapReviewRow(r as Record<string, any>));
    const ratingCounts: Record<string, number> = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
    let sum = 0;
    for (const r of items) {
      const star = String(Math.min(5, Math.max(1, Math.round(r.rating))));
      ratingCounts[star] = (ratingCounts[star] || 0) + 1;
      sum += r.rating;
    }

    return {
      summary: {
        average_rating: items.length > 0 ? Math.round((sum / items.length) * 10) / 10 : 0,
        total_reviews: items.length,
        rating_counts: ratingCounts,
      },
      items,
    };
  },

  async getProductReviewEligibility(
    productId: string,
    specificOrderId?: string
  ): Promise<ReviewEligibilityResponse> {
    if (!isSupabaseConfigured) {
      return mockStore.getProductReviewEligibility(productId, specificOrderId);
    }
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

    const orders = await this.listMyOrders().catch(() => [] as Order[]);
    const completedOrders = orders.filter((ord) => {
      if (ord.status !== 'selesai') return false;
      if (specificOrderId && ord.id !== specificOrderId) return false;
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
      .select('*')
      .eq('product_id', productId)
      .in('order_id', orderIds);

    const existingList = (existingRows || []).map((r) =>
      mapReviewRow(r as Record<string, any>)
    );
    const reviewedOrderIds = new Set(existingList.map((r) => r.order_id));
    const unreviewedOrder = completedOrders.find((o) => !reviewedOrderIds.has(o.id));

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
    if (!isSupabaseConfigured) {
      return mockStore.getOrderReviewedProductIds(orderId);
    }
    const sb = getSupabaseClient();
    const { data: sessionData } = await sb.auth.getSession();
    if (!sessionData.session?.user) return [];

    const { data, error } = await sb
      .from('reviews')
      .select('product_id')
      .eq('order_id', orderId);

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
    if (!isSupabaseConfigured) {
      try {
        return mockStore.submitProductReview(productId, body);
      } catch (err) {
        throw new ApiError(400, err instanceof Error ? err.message : 'Gagal mengirim ulasan produk.');
      }
    }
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

    const basePayload = {
      order_id: targetOrderId,
      product_id: productId,
      rating: Math.min(5, Math.max(1, Math.round(body.rating))),
      comment: body.comment.trim(),
      image_paths: relativePaths,
    };

    let res = await sb
      .from('reviews')
      .insert({ ...basePayload, user_id: user.id })
      .select('*')
      .single();

    if (res.error && isMissingColumnError(res.error)) {
      res = await sb.from('reviews').insert(basePayload).select('*').single();
    }

    if (res.error || !res.data) {
      throw new ApiError(
        isPermissionDeniedError(res.error) ? 403 : 400,
        translateSupabaseError(res.error, {
          preserveBusinessMessage: true,
          fallback: 'Gagal mengirim ulasan produk.',
        })
      );
    }

    return mapReviewRow(res.data as Record<string, any>);
  },

  // === ADMIN CONSOLE ===
  async adminDashboard(): Promise<AdminDashboardSummary> {
    const [orders, products] = await Promise.all([
      this.adminListOrders(),
      this.adminListProducts(),
    ]);

    const pendingOrders = orders.filter((o) => o.status === 'baru');
    const activeOrders = orders.filter(
      (o) => o.status === 'dikonfirmasi' || o.status === 'diantar'
    );
    const completedOrders = orders.filter((o) => o.status === 'selesai');
    const completedSales = completedOrders.reduce(
      (sum, o) => sum + o.total_cod_idr,
      0
    );
    const lowStockCount = products.filter(
      (p) => p.is_active && p.stock <= 5
    ).length;

    return {
      pending_orders_count: pendingOrders.length,
      active_orders_count: activeOrders.length,
      completed_sales_idr: completedSales,
      completed_profit_idr: completedSales,
      low_stock_count: lowStockCount,
    };
  },

  async adminListOrders(): Promise<Order[]> {
    if (!isSupabaseConfigured) {
      return mockStore.adminListOrders();
    }
    const { sb } = await getActiveUser();
    const { data, error } = await sb
      .from('orders')
      .select('*, order_items(*)')
      .order('created_at', { ascending: false });

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, {
          fallback: 'Gagal memuat daftar pesanan masuk.',
        })
      );
    }

    return (data || []).map((row) => mapOrderRow(row as Record<string, any>));
  },

  // Admin hanya boleh mengubah kolom status dan tracking_number
  async adminUpdateOrderStatus(
    id: string,
    status: OrderStatus,
    trackingNumber?: string | null
  ): Promise<Order> {
    if (!isSupabaseConfigured) {
      try {
        return mockStore.adminUpdateOrderStatus(id, status, trackingNumber);
      } catch (err) {
        throw new ApiError(400, err instanceof Error ? err.message : 'Gagal memperbarui status pesanan.');
      }
    }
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
      .select('*, order_items(*)')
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

    const mapped = mapOrderRow(data as Record<string, any>);
    emitTransactionSyncEvent({
      type: 'order_updated',
      roleTarget: 'all',
      orderId: mapped.id,
      orderNumber: mapped.order_number,
    });
    return mapped;
  },

  async adminListProducts(): Promise<Product[]> {
    if (!isSupabaseConfigured) {
      return mockStore.adminListProducts();
    }
    const { sb, user } = await getActiveUser();
    const categories = await this.adminListCategories().catch(() => [] as Category[]);
    const categoryMap = new Map(categories.map((c) => [c.id, c]));

    const { data, error } = await sb
      .from('products')
      .select('*')
      .eq('seller_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, { fallback: 'Gagal memuat produk penjual.' })
      );
    }

    return (data || []).map((row) =>
      mapProductRow(row as Record<string, any>, categoryMap)
    );
  },

  async adminCreateProduct(p: ProductPayload): Promise<Product> {
    if (!isSupabaseConfigured) {
      return mockStore.adminCreateProduct(p);
    }
    const { sb, user } = await getActiveUser();
    const rawPaths =
      p.image_paths && p.image_paths.length > 0
        ? p.image_paths
        : p.image_url
        ? [p.image_url]
        : [];
    const relativePaths = rawPaths.map((x) => toRelativeImagePath(x)).filter(Boolean);

    const payload = {
      seller_id: user.id,
      name: p.name.trim(),
      description: (p.description || '').trim(),
      price: Math.max(0, Math.round(Number(p.price_idr) || 0)),
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      category_id: p.category_id || null,
      weight_gram: Math.max(0, Math.floor(Number(p.weight_gram) || 0)),
      image_paths: relativePaths,
      is_active: p.is_active !== false,
    };

    const { data, error } = await sb
      .from('products')
      .insert(payload)
      .select('*')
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
    if (!isSupabaseConfigured) {
      try {
        return mockStore.adminUpdateProduct(id, p);
      } catch (err) {
        throw new ApiError(400, err instanceof Error ? err.message : 'Gagal memperbarui data produk.');
      }
    }
    const { sb, user } = await getActiveUser();
    const rawPaths =
      p.image_paths && p.image_paths.length > 0
        ? p.image_paths
        : p.image_url
        ? [p.image_url]
        : [];
    const relativePaths = rawPaths.map((x) => toRelativeImagePath(x)).filter(Boolean);

    const payload = {
      name: p.name.trim(),
      description: (p.description || '').trim(),
      price: Math.max(0, Math.round(Number(p.price_idr) || 0)),
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      category_id: p.category_id || null,
      weight_gram: Math.max(0, Math.floor(Number(p.weight_gram) || 0)),
      image_paths: relativePaths,
      is_active: p.is_active !== false,
    };

    const { data, error } = await sb
      .from('products')
      .update(payload)
      .eq('id', id)
      .eq('seller_id', user.id)
      .select('*')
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
    if (!isSupabaseConfigured) {
      mockStore.adminDeleteProduct(id);
      return;
    }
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

  async adminListCategories(): Promise<Category[]> {
    if (!isSupabaseConfigured) {
      return mockStore.adminListCategories();
    }
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from('categories')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 500,
        translateSupabaseError(error, { fallback: 'Gagal memuat daftar kategori.' })
      );
    }
    return (data || []).map((row, idx) =>
      mapCategoryRow(row as Record<string, any>, idx)
    );
  },

  async adminCreateCategory(payload: Omit<Category, 'id'>): Promise<Category> {
    if (!isSupabaseConfigured) {
      return mockStore.adminCreateCategory(payload);
    }
    const { sb } = await getActiveUser();
    const fullPayload = {
      name: payload.name.trim(),
      slug: payload.slug.trim(),
      icon_name: payload.icon_name || 'package',
      sort_order: payload.sort_order || 1,
      is_active: payload.is_active !== false,
    };

    let res = await sb.from('categories').insert(fullPayload).select('*').single();
    if (res.error && isMissingColumnError(res.error)) {
      res = await sb
        .from('categories')
        .insert({ name: payload.name.trim(), slug: payload.slug.trim() })
        .select('*')
        .single();
    }

    if (res.error || !res.data) {
      throw new ApiError(
        isPermissionDeniedError(res.error) ? 403 : 400,
        translateSupabaseError(res.error, { fallback: 'Gagal menambahkan kategori.' })
      );
    }
    return mapCategoryRow(res.data as Record<string, any>);
  },

  async adminUpdateCategory(
    id: string,
    payload: Omit<Category, 'id'>
  ): Promise<Category> {
    if (!isSupabaseConfigured) {
      try {
        return mockStore.adminUpdateCategory(id, payload);
      } catch (err) {
        throw new ApiError(400, err instanceof Error ? err.message : 'Gagal memperbarui kategori.');
      }
    }
    const { sb } = await getActiveUser();
    const fullPayload = {
      name: payload.name.trim(),
      slug: payload.slug.trim(),
      icon_name: payload.icon_name || 'package',
      sort_order: payload.sort_order || 1,
      is_active: payload.is_active !== false,
    };

    let res = await sb
      .from('categories')
      .update(fullPayload)
      .eq('id', id)
      .select('*')
      .single();
    if (res.error && isMissingColumnError(res.error)) {
      res = await sb
        .from('categories')
        .update({ name: payload.name.trim(), slug: payload.slug.trim() })
        .eq('id', id)
        .select('*')
        .single();
    }

    if (res.error || !res.data) {
      throw new ApiError(
        isPermissionDeniedError(res.error) ? 403 : 400,
        translateSupabaseError(res.error, { fallback: 'Gagal memperbarui kategori.' })
      );
    }
    return mapCategoryRow(res.data as Record<string, any>);
  },

  async adminDeleteCategory(id: string): Promise<void> {
    if (!isSupabaseConfigured) {
      mockStore.adminDeleteCategory(id);
      return;
    }
    const { sb } = await getActiveUser();
    const { error } = await sb.from('categories').delete().eq('id', id);

    if (error) {
      throw new ApiError(
        isPermissionDeniedError(error) ? 403 : 400,
        translateSupabaseError(error, { fallback: 'Gagal menghapus kategori.' })
      );
    }
  },

  async adminListVenues(): Promise<ShoppingVenue[]> {
    return [...inMemoryVenues];
  },

  async adminCreateVenue(
    payload: Omit<ShoppingVenue, 'id'>
  ): Promise<ShoppingVenue> {
    const created: ShoppingVenue = {
      ...payload,
      id: `venue-${Date.now().toString(36)}`,
    };
    inMemoryVenues = [...inMemoryVenues, created];
    return created;
  },

  async adminUpdateVenue(
    id: string,
    payload: Omit<ShoppingVenue, 'id'>
  ): Promise<ShoppingVenue> {
    let updated: ShoppingVenue | null = null;
    inMemoryVenues = inMemoryVenues.map((v) => {
      if (v.id !== id) return v;
      updated = { ...payload, id };
      return updated;
    });
    return updated || { ...payload, id };
  },

  async adminDeleteVenue(id: string): Promise<void> {
    inMemoryVenues = inMemoryVenues.filter((v) => v.id !== id);
  },

  async adminGetStoreSettings(): Promise<StoreSettingsAdmin> {
    return { ...inMemoryStoreSettings };
  },

  async adminUpdateStoreSettings(
    payload: StoreSettingsAdmin
  ): Promise<StoreSettingsAdmin> {
    inMemoryStoreSettings = {
      ...inMemoryStoreSettings,
      ...payload,
      updated_at: new Date().toISOString(),
    };
    return { ...inMemoryStoreSettings };
  },
};
