import { API_BASE_URL, IS_DEMO_MODE, defaultStoreConfig } from '../config/storeConfig';
import {
  Address,
  AdminDashboardSummary,
  Category,
  CheckoutQuoteResponse,
  Order,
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
  DEMO_ADDRESSES,
  DEMO_BUYER_PROFILE,
  DEMO_CATEGORIES,
  DEMO_ORDERS,
  DEMO_PRODUCTS,
  DEMO_REVIEWS,
  DEMO_STORE_SETTINGS,
} from './demoData';
import {
  DEFAULT_VENUES,
  DEFAULT_VENUE_SLUG,
  resolveCategoryVenueSlug,
  resolveProductVenueSlug,
} from './venues';
import {
  formatVariantDisplayLabel,
  getActiveVariants,
  getProductTotalStock,
  syncProductFromVariants,
} from './variants';
import {
  ImageUploadError,
  assertLocalStorageCapacity,
  isQuotaExceededError,
} from '../services/imageUploadService';
import {
  emitTransactionSyncEvent,
  notifyBuyerOrderCreated,
} from './externalNotifications';
import { compressDataUrlIfOversized } from './imageCompression';
import {
  normalizeDesktopGridColumns,
  normalizeMobileGridColumns,
} from './gridLayout';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const SESSION_ROLE_KEY = 'pasar_lokal_session_role';
const SESSION_USER_KEY = 'pasar_lokal_session_user';
const DEMO_BUYERS_REGISTRY_KEY = 'pasar_lokal_demo_buyers_v1';
const DEMO_ADMIN_EMAIL_KEY = 'pasar_lokal_demo_admin_email_v1';
const STORE_BRAND_STORAGE_KEY = 'pasar_lokal_store_brand_v1';
const STORE_SETTINGS_STORAGE_KEY = 'pasar_lokal_store_settings_v1';
const PRODUCTS_STORAGE_KEY = 'pasar_lokal_products_v1';
const CATEGORIES_STORAGE_KEY = 'pasar_lokal_categories_v1';
const VENUES_STORAGE_KEY = 'pasar_lokal_venues_v1';
const ORDERS_STORAGE_KEY = 'pasar_lokal_orders_v1';
const REVIEWS_STORAGE_KEY = 'pasar_lokal_reviews_v1';
const ADDRESSES_STORAGE_KEY = 'pasar_lokal_addresses_v1';
const CATALOG_SEED_VERSION_KEY = 'pasar_lokal_catalog_seed_version';
const CURRENT_CATALOG_SEED_VERSION = '2026-12-03-variants-examples-v6';

const THEME_SOFTEN_MIGRATION_KEY = 'pasar_lokal_theme_soften_v1';

function normalizeStoredHex(raw?: string, fallback = '#356B65'): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (/^#[0-9A-Fa-f]{6}$/.test(withHash)) return withHash.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function migrateLegacyDefaultColor(rawColor?: string): string | undefined {
  if (!rawColor || typeof window === 'undefined') return rawColor;
  try {
    if (window.localStorage.getItem(THEME_SOFTEN_MIGRATION_KEY) === '1') {
      return rawColor;
    }
    const norm = normalizeStoredHex(rawColor, '');
    if (norm === '#0F4C46') {
      return '#356B65';
    }
  } catch {
    // Abaikan
  }
  return rawColor;
}

function readStoredBrandOverride(): Partial<
  Pick<
    StoreSettingsAdmin,
    | 'store_name'
    | 'logo_text'
    | 'logo_url'
    | 'primary_color'
    | 'whatsapp_number'
    | 'product_grid_columns_mobile'
    | 'product_grid_columns_desktop'
  >
> {
  try {
    const raw = window.localStorage.getItem(STORE_BRAND_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<StoreSettingsAdmin>;
    if (parsed.primary_color) {
      const migrated = migrateLegacyDefaultColor(parsed.primary_color);
      if (migrated && migrated !== parsed.primary_color) {
        parsed.primary_color = migrated;
        window.localStorage.setItem(STORE_BRAND_STORAGE_KEY, JSON.stringify(parsed));
        window.localStorage.setItem(THEME_SOFTEN_MIGRATION_KEY, '1');
      }
    }
    return parsed;
  } catch {
    return {};
  }
}

function readStoredDemoSettings(): Partial<StoreSettingsAdmin> {
  try {
    const raw = window.localStorage.getItem(STORE_SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<StoreSettingsAdmin>;
    if (parsed.primary_color) {
      const migrated = migrateLegacyDefaultColor(parsed.primary_color);
      if (migrated && migrated !== parsed.primary_color) {
        parsed.primary_color = migrated;
        window.localStorage.setItem(STORE_SETTINGS_STORAGE_KEY, JSON.stringify(parsed));
        window.localStorage.setItem(THEME_SOFTEN_MIGRATION_KEY, '1');
      }
    }
    return parsed;
  } catch {
    return {};
  }
}

function saveStoredBrandOverride(settings: StoreSettingsAdmin): void {
  try {
    window.localStorage.setItem(
      STORE_BRAND_STORAGE_KEY,
      JSON.stringify({
        store_name: settings.store_name,
        logo_text: settings.logo_text,
        logo_url: settings.logo_url || '',
        primary_color: settings.primary_color,
        whatsapp_number: settings.whatsapp_number || '',
        product_grid_columns_mobile: normalizeMobileGridColumns(
          settings.product_grid_columns_mobile
        ),
        product_grid_columns_desktop: normalizeDesktopGridColumns(
          settings.product_grid_columns_desktop
        ),
      })
    );
    window.localStorage.setItem(
      STORE_SETTINGS_STORAGE_KEY,
      JSON.stringify(settings)
    );
  } catch {
    // Abaikan jika penyimpanan tidak tersedia
  }
}

function readStoredArray<T>(key: string): T[] | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

function saveStoredArray<T>(key: string, items: T[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Abaikan jika penyimpanan tidak tersedia / kuota penuh
  }
}

function saveStoredArrayStrict<T>(key: string, items: T[]): void {
  const serialized = JSON.stringify(items);
  try {
    const existingLen = (window.localStorage.getItem(key) || '').length;
    const delta = Math.max(0, serialized.length - existingLen);
    if (delta > 0) {
      assertLocalStorageCapacity(delta);
    }
    window.localStorage.setItem(key, serialized);
  } catch (err) {
    if (err instanceof ImageUploadError) {
      throw new ApiError(413, err.code, err.message);
    }
    if (isQuotaExceededError(err)) {
      throw new ApiError(
        413,
        'STORAGE_QUOTA_EXCEEDED',
        'Kapasitas penyimpanan lokal (localStorage) penuh. Kurangi jumlah foto ulasan agar dapat disimpan.'
      );
    }
    throw new ApiError(
      500,
      'STORAGE_ERROR',
      'Gagal menyimpan data ulasan ke penyimpanan browser.'
    );
  }
}

function readInitialDemoRole(): 'guest' | 'buyer' | 'admin' {
  try {
    const saved = window.localStorage.getItem(SESSION_ROLE_KEY);
    if (saved === 'buyer' || saved === 'admin') return saved;
  } catch {
    // Abaikan
  }
  return 'guest';
}

function readInitialBuyerProfile(): Profile {
  try {
    const raw = window.localStorage.getItem(SESSION_USER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Profile>;
      return { ...DEMO_BUYER_PROFILE, ...parsed };
    }
  } catch {
    // Abaikan
  }
  return { ...DEMO_BUYER_PROFILE };
}

// State in-memory khusus Mode Demo (aktif hanya jika VITE_API_BASE_URL kosong)
class DemoState {
  store: StoreSettingsAdmin = {
    ...DEMO_STORE_SETTINGS,
    logo_url: defaultStoreConfig.logoUrl || DEMO_STORE_SETTINGS.logo_url || '',
    ...readStoredBrandOverride(),
    ...readStoredDemoSettings(),
  };
  venues: ShoppingVenue[] =
    readStoredArray<ShoppingVenue>(VENUES_STORAGE_KEY) ||
    DEFAULT_VENUES.map((v) => ({ ...v }));
  categories: Category[] =
    readStoredArray<Category>(CATEGORIES_STORAGE_KEY) ||
    DEMO_CATEGORIES.map((c) => ({ ...c }));
  products: Product[] =
    readStoredArray<Product>(PRODUCTS_STORAGE_KEY) ||
    DEMO_PRODUCTS.map((p) => ({ ...p }));
  addresses: Address[] =
    readStoredArray<Address>(ADDRESSES_STORAGE_KEY) ||
    DEMO_ADDRESSES.map((a) => ({ ...a }));
  orders: Order[] =
    readStoredArray<Order>(ORDERS_STORAGE_KEY) ||
    DEMO_ORDERS.map((o) => ({ ...o }));
  reviews: (ProductReview & { user_id: string })[] =
    readStoredArray<ProductReview & { user_id: string }>(REVIEWS_STORAGE_KEY) ||
    DEMO_REVIEWS.map((r) => ({ ...r }));
  buyerProfile: Profile = readInitialBuyerProfile();
  demoRole: 'guest' | 'buyer' | 'admin' = readInitialDemoRole();
  demoRoutingSimulated = true;
}

const demo = new DemoState();

function normalizeLegacyVenueCatalog(
  cats: Category[],
  prods: Product[]
): { categories: Category[]; products: Product[]; migrated: boolean } {
  const hasVenueCats = cats.some((c) => Boolean(c.venue_slug));
  if (hasVenueCats) {
    return {
      categories: cats.map((c) => ({
        ...c,
        venue_slug: resolveCategoryVenueSlug(c),
      })),
      products: prods.map((p) => ({
        ...p,
        venue_slug: resolveProductVenueSlug(p, cats),
      })),
      migrated: false,
    };
  }

  const normalizedCats: Category[] = cats.map((c) => ({
    ...c,
    venue_slug: DEFAULT_VENUE_SLUG,
  }));
  const existingCatIds = new Set(normalizedCats.map((c) => c.id));
  DEMO_CATEGORIES.forEach((dc) => {
    if (!existingCatIds.has(dc.id) && dc.venue_slug !== DEFAULT_VENUE_SLUG) {
      normalizedCats.push({ ...dc });
    }
  });

  const normalizedProds: Product[] = prods.map((p) => ({
    ...p,
    venue_slug: resolveProductVenueSlug(p, normalizedCats),
  }));
  const existingProdIds = new Set(normalizedProds.map((p) => p.id));
  DEMO_PRODUCTS.forEach((dp) => {
    if (!existingProdIds.has(dp.id) && dp.venue_slug !== DEFAULT_VENUE_SLUG) {
      normalizedProds.push({ ...dp });
    }
  });

  return {
    categories: normalizedCats,
    products: normalizedProds,
    migrated: true,
  };
}

function ensureLatestDemoCatalogSeed(): void {
  try {
    const currentVersion = window.localStorage.getItem(CATALOG_SEED_VERSION_KEY);
    if (currentVersion === CURRENT_CATALOG_SEED_VERSION) {
      return;
    }

    let venuesChanged = false;
    const venueSlugs = new Set(demo.venues.map((v) => v.slug));
    DEFAULT_VENUES.forEach((dv) => {
      if (!venueSlugs.has(dv.slug)) {
        demo.venues.push({ ...dv });
        venuesChanged = true;
      }
    });

    let catsChanged = false;
    const catIds = new Set(demo.categories.map((c) => c.id));
    DEMO_CATEGORIES.forEach((dc) => {
      if (!catIds.has(dc.id)) {
        demo.categories.push({ ...dc });
        catsChanged = true;
      }
    });

    let prodsChanged = false;
    const demoProdById = new Map(DEMO_PRODUCTS.map((dp) => [dp.id, dp]));
    demo.products = demo.products.map((p) => {
      const seedMatch = demoProdById.get(p.id);
      if (!seedMatch) return p;

      let next = p;
      if (!p.image_url && seedMatch.image_url) {
        next = { ...next, image_url: seedMatch.image_url };
        prodsChanged = true;
      }
      const needsVariantUpgrade =
        Boolean(seedMatch.variants?.length) &&
        (!p.variants ||
          p.variants.length === 0 ||
          (seedMatch.variants!.some((sv) => sv.primary_value && sv.secondary_value) &&
            !p.variants.some((pv) => pv.primary_value && pv.secondary_value)));

      if (needsVariantUpgrade && seedMatch.variants) {
        next = syncProductFromVariants({
          ...next,
          variant_group_name: seedMatch.variant_group_name,
          variant_note: seedMatch.variant_note,
          sold_count: Math.max(next.sold_count || 0, seedMatch.sold_count || 0),
          is_featured: next.is_featured || seedMatch.is_featured,
          variants: seedMatch.variants.map((v) => ({ ...v })),
        });
        prodsChanged = true;
      }
      return next;
    });

    const prodIds = new Set(demo.products.map((p) => p.id));
    DEMO_PRODUCTS.forEach((dp) => {
      if (!prodIds.has(dp.id)) {
        demo.products.push({ ...dp });
        prodsChanged = true;
      }
    });

    if (venuesChanged) saveStoredArray(VENUES_STORAGE_KEY, demo.venues);
    if (catsChanged) saveStoredArray(CATEGORIES_STORAGE_KEY, demo.categories);
    if (prodsChanged) saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);

    window.localStorage.setItem(CATALOG_SEED_VERSION_KEY, CURRENT_CATALOG_SEED_VERSION);
  } catch {
    // Abaikan jika penyimpanan tidak tersedia
  }
}

function syncDemoStateFromStorage(): void {
  const storedVenues = readStoredArray<ShoppingVenue>(VENUES_STORAGE_KEY);
  if (storedVenues && storedVenues.length > 0) demo.venues = storedVenues;
  const storedCats = readStoredArray<Category>(CATEGORIES_STORAGE_KEY);
  if (storedCats) demo.categories = storedCats;
  const storedProds = readStoredArray<Product>(PRODUCTS_STORAGE_KEY);
  if (storedProds) demo.products = storedProds;
  if (storedCats || storedProds) {
    const res = normalizeLegacyVenueCatalog(demo.categories, demo.products);
    demo.categories = res.categories;
    demo.products = res.products;
    if (res.migrated) {
      saveStoredArray(CATEGORIES_STORAGE_KEY, demo.categories);
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
    }
  }
  ensureLatestDemoCatalogSeed();
  const storedOrders = readStoredArray<Order>(ORDERS_STORAGE_KEY);
  if (storedOrders) demo.orders = storedOrders;
  const storedReviews = readStoredArray<ProductReview & { user_id: string }>(
    REVIEWS_STORAGE_KEY
  );
  if (storedReviews) demo.reviews = storedReviews;
  const storedAddresses = readStoredArray<Address>(ADDRESSES_STORAGE_KEY);
  if (storedAddresses) demo.addresses = storedAddresses;
  const storedSettings = readStoredDemoSettings();
  const storedBrand = readStoredBrandOverride();
  if (Object.keys(storedSettings).length > 0 || Object.keys(storedBrand).length > 0) {
    demo.store = {
      ...demo.store,
      ...storedBrand,
      ...storedSettings,
    };
  }
}

function getDemoReviewQuotaForProduct(productId: string, userId: string) {
  const completedOrders = demo.orders
    .filter(
      (o) =>
        o.user_id === userId &&
        o.status === 'selesai' &&
        (o.items || []).some((it) => it.product_id === productId)
    )
    .sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

  const userReviews = demo.reviews
    .filter((r) => r.product_id === productId && r.user_id === userId)
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

  const reviewedOrderIds = new Set(
    userReviews
      .map((r) => r.order_id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  );
  const unreviewedById = completedOrders.filter((o) => !reviewedOrderIds.has(o.id));
  const legacyCount = userReviews.filter((r) => !r.order_id).length;
  const remainingOrders =
    legacyCount > 0 ? unreviewedById.slice(legacyCount) : unreviewedById;
  const latestReview = userReviews[0];

  return {
    completedOrders,
    userReviews,
    reviewedOrderIds,
    remainingOrders,
    latestReview,
  };
}

export function getDemoRole(): 'guest' | 'buyer' | 'admin' {
  return demo.demoRole;
}

export function setDemoRole(
  role: 'guest' | 'buyer' | 'admin',
  remember = false
): void {
  demo.demoRole = role;
  try {
    if (role === 'guest') {
      window.localStorage.removeItem(SESSION_ROLE_KEY);
      window.localStorage.removeItem(SESSION_USER_KEY);
      demo.buyerProfile = { ...DEMO_BUYER_PROFILE };
    } else if (remember) {
      window.localStorage.setItem(SESSION_ROLE_KEY, role);
    } else {
      window.localStorage.removeItem(SESSION_ROLE_KEY);
    }
  } catch {
    // Abaikan
  }
}

export const DEFAULT_DEMO_ADMIN_EMAIL = 'admin@pasarlokal.id';
const LEGACY_DEMO_ADMIN_EMAIL = 'admin.demo@example.com';

export function getDemoAdminEmail(): string {
  if (typeof window !== 'undefined') {
    try {
      const stored = (window.localStorage.getItem(DEMO_ADMIN_EMAIL_KEY) || '')
        .trim()
        .toLowerCase();
      if (stored) return stored;
    } catch {
      // Abaikan
    }
  }
  const configured = (import.meta.env.VITE_ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  return configured || DEFAULT_DEMO_ADMIN_EMAIL;
}

export function setDemoAdminEmail(email: string): void {
  const clean = email.trim().toLowerCase();
  if (typeof window === 'undefined') return;
  try {
    if (clean) {
      window.localStorage.setItem(DEMO_ADMIN_EMAIL_KEY, clean);
    } else {
      window.localStorage.removeItem(DEMO_ADMIN_EMAIL_KEY);
    }
  } catch {
    // Abaikan
  }
}

export function isDemoAdminEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  if (!clean) return false;
  const active = getDemoAdminEmail();
  if (clean === active) return true;
  // Jika belum ada override kustom/env, izinkan juga email demo bawaan lama
  const hasOverride =
    Boolean((import.meta.env.VITE_ADMIN_EMAIL || '').trim()) ||
    Boolean(
      typeof window !== 'undefined' &&
        window.localStorage.getItem(DEMO_ADMIN_EMAIL_KEY)?.trim()
    );
  return !hasOverride && clean === LEGACY_DEMO_ADMIN_EMAIL;
}

export function loginDemoAdminByEmail(email: string, remember = true): boolean {
  if (!IS_DEMO_MODE || !isDemoAdminEmail(email)) return false;
  setDemoRole('admin', remember);
  return true;
}

function resolveDemoBuyerId(email?: string): string {
  const clean = (email || '').trim().toLowerCase();
  if (!clean || clean === DEMO_BUYER_PROFILE.email.toLowerCase()) {
    return DEMO_BUYER_PROFILE.id;
  }
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `demo-buyer-${(hash >>> 0).toString(36)}`;
}

function readDemoBuyersRegistry(): Record<string, Profile> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DEMO_BUYERS_REGISTRY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Profile>) : {};
  } catch {
    return {};
  }
}

function saveDemoBuyerToRegistry(profile: Profile): void {
  if (typeof window === 'undefined') return;
  const clean = (profile.email || '').trim().toLowerCase();
  if (!clean) return;
  try {
    const reg = readDemoBuyersRegistry();
    reg[clean] = profile;
    window.localStorage.setItem(DEMO_BUYERS_REGISTRY_KEY, JSON.stringify(reg));
  } catch {
    // Abaikan jika penyimpanan tidak tersedia
  }
}

function isAddressOwnedByBuyer(addr: Address, buyerId: string): boolean {
  if (addr.user_id) return addr.user_id === buyerId;
  return buyerId === DEMO_BUYER_PROFILE.id;
}

export function findSavedDemoBuyerByEmail(email: string): Profile | null {
  const clean = email.trim().toLowerCase();
  if (!clean || typeof window === 'undefined') return null;
  const reg = readDemoBuyersRegistry();
  if (reg[clean]) {
    return reg[clean];
  }
  try {
    const raw = window.localStorage.getItem(SESSION_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Profile;
    if (parsed?.email && parsed.email.trim().toLowerCase() === clean) {
      return parsed;
    }
  } catch {
    // Abaikan
  }
  return null;
}

export function loginDemoBuyerWithGoogle(remember = true): void {
  const saved = findSavedDemoBuyerByEmail(DEMO_BUYER_PROFILE.email);
  const updatedProfile: Profile = saved
    ? { ...DEMO_BUYER_PROFILE, ...saved, id: DEMO_BUYER_PROFILE.id }
    : { ...DEMO_BUYER_PROFILE };
  demo.buyerProfile = updatedProfile;
  saveDemoBuyerToRegistry(updatedProfile);
  try {
    if (remember) {
      window.localStorage.setItem(
        SESSION_USER_KEY,
        JSON.stringify(updatedProfile)
      );
    }
  } catch {
    // Abaikan
  }
  setDemoRole('buyer', remember);
}

export function registerDemoBuyer(
  payload: { full_name: string; phone: string; email?: string },
  remember = true
): Profile {
  const cleanName = payload.full_name.trim();
  const cleanPhone = payload.phone.trim();
  const cleanEmail = (payload.email || '').trim().toLowerCase() || DEMO_BUYER_PROFILE.email;
  const buyerId = resolveDemoBuyerId(cleanEmail);
  const existing = findSavedDemoBuyerByEmail(cleanEmail);

  const updatedProfile: Profile = {
    ...DEMO_BUYER_PROFILE,
    ...(existing || {}),
    id: buyerId,
    full_name: cleanName || existing?.full_name || DEMO_BUYER_PROFILE.full_name,
    phone: cleanPhone || existing?.phone || DEMO_BUYER_PROFILE.phone,
    email: cleanEmail,
    role: 'buyer',
    updated_at: new Date().toISOString(),
  };
  demo.buyerProfile = updatedProfile;
  saveDemoBuyerToRegistry(updatedProfile);
  try {
    if (remember) {
      window.localStorage.setItem(
        SESSION_USER_KEY,
        JSON.stringify(updatedProfile)
      );
    }
  } catch {
    // Abaikan
  }
  setDemoRole('buyer', remember);
  return updatedProfile;
}

export function getDemoRoutingSimulated(): boolean {
  return demo.demoRoutingSimulated;
}

export function setDemoRoutingSimulated(enabled: boolean): void {
  demo.demoRoutingSimulated = enabled;
}

function haversineApproxRouteKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  // Khusus Mode Demo: estimasi jarak jalan sekitar 1.28x garis lurus agar simulasi rute terasa realistis.
  // Pada backend Go nyata, jarak dihitung oleh RouteDistanceProvider (OSRM / OpenRouteService / Google Routes).
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  const straight = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(straight * 1.28 * 100) / 100;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    cache: options.cache ?? 'no-store',
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errObj = data?.error || {};
    throw new ApiError(
      res.status,
      errObj.code || 'HTTP_ERROR',
      errObj.message || 'Terjadi kesalahan saat menghubungi server.'
    );
  }
  return data as T;
}

export const apiClient = {
  async getPublicStoreConfig(): Promise<PublicStoreConfig> {
    const brandOverride = readStoredBrandOverride();
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      return {
        store_name: demo.store.store_name,
        logo_text: demo.store.logo_text,
        logo_url: demo.store.logo_url || defaultStoreConfig.logoUrl || '',
        primary_color: demo.store.primary_color,
        whatsapp_number: demo.store.whatsapp_number,
        store_address: demo.store.store_address,
        regency_name: demo.store.regency_name,
        store_coordinates_set: demo.store.latitude !== null && demo.store.longitude !== null,
        latitude: demo.store.latitude,
        longitude: demo.store.longitude,
        service_radius_km: demo.store.service_radius_km,
        base_shipping_fee_idr: demo.store.base_shipping_fee_idr,
        per_km_fee_idr: demo.store.per_km_fee_idr,
        round_up_km: demo.store.round_up_km,
        provisional_shipping_fee_idr: demo.store.provisional_shipping_fee_idr,
        routing_configured: demo.demoRoutingSimulated,
        operating_days: demo.store.operating_days ?? DEMO_STORE_SETTINGS.operating_days,
        operating_open_time: demo.store.operating_open_time ?? DEMO_STORE_SETTINGS.operating_open_time,
        operating_close_time: demo.store.operating_close_time ?? DEMO_STORE_SETTINGS.operating_close_time,
        product_grid_columns_mobile: normalizeMobileGridColumns(
          demo.store.product_grid_columns_mobile
        ),
        product_grid_columns_desktop: normalizeDesktopGridColumns(
          demo.store.product_grid_columns_desktop
        ),
      };
    }
    const cfg = await request<PublicStoreConfig>('/api/store/config');
    return {
      ...cfg,
      store_name: brandOverride.store_name || cfg.store_name,
      logo_url: cfg.logo_url || brandOverride.logo_url || defaultStoreConfig.logoUrl || '',
      logo_text: brandOverride.logo_text || cfg.logo_text,
      primary_color: normalizeStoredHex(
        brandOverride.primary_color || cfg.primary_color,
        defaultStoreConfig.primaryColor
      ),
      whatsapp_number:
        brandOverride.whatsapp_number !== undefined
          ? brandOverride.whatsapp_number
          : cfg.whatsapp_number,
      operating_days: cfg.operating_days ?? DEMO_STORE_SETTINGS.operating_days,
      operating_open_time: cfg.operating_open_time ?? DEMO_STORE_SETTINGS.operating_open_time,
      operating_close_time: cfg.operating_close_time ?? DEMO_STORE_SETTINGS.operating_close_time,
      product_grid_columns_mobile: normalizeMobileGridColumns(
        cfg.product_grid_columns_mobile ?? brandOverride.product_grid_columns_mobile
      ),
      product_grid_columns_desktop: normalizeDesktopGridColumns(
        cfg.product_grid_columns_desktop ?? brandOverride.product_grid_columns_desktop
      ),
    };
  },

  async listVenues(): Promise<ShoppingVenue[]> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      return [...demo.venues]
        .filter((v) => v.is_active)
        .sort((a, b) => a.sort_order - b.sort_order);
    }
    const stored = readStoredArray<ShoppingVenue>(VENUES_STORAGE_KEY);
    if (stored && stored.length > 0) {
      return stored.filter((v) => v.is_active).sort((a, b) => a.sort_order - b.sort_order);
    }
    return DEFAULT_VENUES.filter((v) => v.is_active);
  },

  async listCategories(): Promise<Category[]> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      return demo.categories
        .filter((c) => c.is_active)
        .map((c) => ({ ...c, venue_slug: resolveCategoryVenueSlug(c) }));
    }
    const res = await request<{ items: Category[] }>('/api/categories');
    return (res.items || []).map((c) => ({
      ...c,
      venue_slug: resolveCategoryVenueSlug(c),
    }));
  },

  async listProducts(categorySlug = '', search = '', venueSlug = ''): Promise<Product[]> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      return demo.products
        .filter((p) => {
          if (!p.is_active || p.stock <= 0) return false;
          const resolvedVenue = resolveProductVenueSlug(p, demo.categories);
          if (venueSlug && resolvedVenue !== venueSlug) {
            return false;
          }
          if (categorySlug) {
            const cat = demo.categories.find((c) => c.slug === categorySlug);
            if (!cat || p.category_id !== cat.id) return false;
          }
          if (search) {
            const q = search.toLowerCase();
            return (
              p.name.toLowerCase().includes(q) ||
              p.description.toLowerCase().includes(q) ||
              (p.category_name || '').toLowerCase().includes(q)
            );
          }
          return true;
        })
        .map((p) => {
          const prodReviews = demo.reviews.filter((r) => r.product_id === p.id);
          const avg =
            prodReviews.length > 0
              ? Math.round(
                  (prodReviews.reduce((s, r) => s + r.rating, 0) / prodReviews.length) * 10
                ) / 10
              : 0;
          return {
            ...p,
            venue_slug: resolveProductVenueSlug(p, demo.categories),
            avg_rating: avg,
            review_count: prodReviews.length,
            sold_count: p.sold_count || 0,
          };
        });
    }
    const params = new URLSearchParams();
    if (categorySlug) params.set('category', categorySlug);
    if (venueSlug) params.set('venue', venueSlug);
    if (search) params.set('q', search);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await request<{ items: Product[] }>(`/api/products${qs}`);
    return res.items || [];
  },

  async listProductReviews(productId: string): Promise<ProductReviewListResponse> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      const items = demo.reviews
        .filter((r) => r.product_id === productId)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .map(({ user_id: _uid, ...rest }) => rest);
      const counts: Record<string, number> = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
      let sum = 0;
      items.forEach((r) => {
        sum += r.rating;
        const k = String(r.rating);
        counts[k] = (counts[k] || 0) + 1;
      });
      const avg = items.length > 0 ? Math.round((sum / items.length) * 10) / 10 : 0;
      return {
        summary: {
          average_rating: avg,
          total_reviews: items.length,
          rating_counts: counts,
        },
        items,
      };
    }
    return request<ProductReviewListResponse>(`/api/products/${productId}/reviews`);
  },

  async getProductReviewEligibility(
    productId: string,
    token?: string | null
  ): Promise<ReviewEligibilityResponse> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      if (demo.demoRole === 'guest') {
        return {
          can_review: false,
          has_completed_order: false,
          reason: 'Silakan masuk dengan Google untuk memberikan rating dan ulasan.',
        };
      }
      const userId = demo.buyerProfile.id;
      const { completedOrders, userReviews, remainingOrders, latestReview } =
        getDemoReviewQuotaForProduct(productId, userId);

      if (completedOrders.length === 0) {
        return {
          can_review: false,
          has_completed_order: false,
          reason:
            'Testimoni hanya dapat ditulis setelah Anda menerima pesanan yang berisi produk ini (status Selesai).',
        };
      }

      const strippedLatest = latestReview
        ? (() => {
            const { user_id: _uid, ...rest } = latestReview;
            return rest;
          })()
        : undefined;

      if (remainingOrders.length === 0) {
        return {
          can_review: false,
          has_completed_order: true,
          already_reviewed: true,
          remaining_review_quota: 0,
          existing_review: strippedLatest,
          reason:
            'Anda sudah memberikan ulasan untuk pembelian produk ini. Ulasan tidak dapat diedit, kecuali Anda membeli produk ini lagi dan pesanan selesai.',
        };
      }

      return {
        can_review: true,
        has_completed_order: true,
        already_reviewed: userReviews.length > 0,
        remaining_review_quota: remainingOrders.length,
        existing_review: strippedLatest,
      };
    }
    return request<ReviewEligibilityResponse>(
      `/api/products/${productId}/review-eligibility`,
      {},
      token
    );
  },

  async getOrderReviewedProductIds(
    order: Order,
    token?: string | null
  ): Promise<string[]> {
    const productIds = Array.from(
      new Set((order.items || []).map((it) => it.product_id).filter(Boolean))
    );
    if (productIds.length === 0) return [];

    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      if (demo.demoRole === 'guest') return [];
      const userId = demo.buyerProfile.id;
      return productIds.filter((pid) => {
        const { remainingOrders, reviewedOrderIds, userReviews } =
          getDemoReviewQuotaForProduct(pid, userId);
        if (reviewedOrderIds.has(order.id)) return true;
        // Jika seluruh pesanan selesai untuk produk ini sudah terulas (termasuk ulasan lama)
        return (
          order.status === 'selesai' &&
          userReviews.length > 0 &&
          remainingOrders.length === 0
        );
      });
    }

    const checks = await Promise.all(
      productIds.map(async (pid) => {
        try {
          const elig = await this.getProductReviewEligibility(pid, token);
          return !elig.can_review && (elig.already_reviewed || Boolean(elig.existing_review))
            ? pid
            : null;
        } catch {
          return null;
        }
      })
    );
    return checks.filter((pid): pid is string => Boolean(pid));
  },

  async submitProductReview(
    productId: string,
    payload: { rating: number; comment: string; photos?: string[]; order_id?: string },
    token?: string | null
  ): Promise<ProductReview> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      if (demo.demoRole === 'guest') {
        throw new ApiError(401, 'UNAUTHORIZED', 'Silakan login dengan Google terlebih dahulu.');
      }
      const trimmed = payload.comment.trim();
      if (payload.rating < 1 || payload.rating > 5) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Rating bintang harus antara 1 sampai 5.');
      }
      if (trimmed.length < 5 || trimmed.length > 500) {
        throw new ApiError(
          400,
          'VALIDATION_ERROR',
          'Ulasan singkat harus antara 5 sampai 500 karakter.'
        );
      }
      const userId = demo.buyerProfile.id;
      const { completedOrders, reviewedOrderIds, remainingOrders } =
        getDemoReviewQuotaForProduct(productId, userId);
      if (completedOrders.length === 0) {
        throw new ApiError(
          403,
          'REVIEW_NOT_ELIGIBLE',
          'Ulasan hanya dapat diberikan setelah pesanan berisi produk ini berstatus selesai.'
        );
      }
      if (payload.order_id && reviewedOrderIds.has(payload.order_id)) {
        throw new ApiError(
          409,
          'REVIEW_ALREADY_SUBMITTED',
          'Anda sudah memberikan ulasan untuk produk ini pada pesanan tersebut. Ulasan tidak dapat diedit.'
        );
      }
      if (remainingOrders.length === 0) {
        throw new ApiError(
          409,
          'REVIEW_ALREADY_SUBMITTED',
          'Anda sudah memberikan ulasan untuk pembelian produk ini. Ulasan tidak dapat diedit, kecuali Anda membeli produk ini lagi dan pesanan selesai.'
        );
      }

      const targetOrder = payload.order_id
        ? remainingOrders.find((o) => o.id === payload.order_id) || remainingOrders[0]
        : remainingOrders[0];

      const now = new Date().toISOString();
      const reviewerName =
        demo.demoRole === 'admin'
          ? 'Pemilik Toko'
          : demo.buyerProfile.full_name || 'Pembeli Lokal';
      const photosArr = (payload.photos || []).slice(0, 3);
      const created = {
        id: `rev-${Date.now()}`,
        product_id: productId,
        order_id: targetOrder.id,
        user_id: userId,
        reviewer_name: reviewerName,
        rating: payload.rating,
        comment: trimmed,
        photos: photosArr,
        verified_purchase: true,
        created_at: now,
        updated_at: now,
      };
      demo.reviews.unshift(created);
      try {
        saveStoredArrayStrict(REVIEWS_STORAGE_KEY, demo.reviews);
      } catch (err) {
        demo.reviews.shift();
        throw err;
      }
      const { user_id: _uid, ...rest } = created;
      return rest;
    }
    const apiBody: Record<string, unknown> = {
      rating: payload.rating,
      comment: payload.comment,
    };
    if (payload.photos && payload.photos.length > 0) {
      apiBody.photos = payload.photos;
    }
    if (payload.order_id) {
      apiBody.order_id = payload.order_id;
    }
    return request<ProductReview>(
      `/api/products/${productId}/reviews`,
      { method: 'POST', body: JSON.stringify(apiBody) },
      token
    );
  },

  async getMe(token?: string | null): Promise<Profile | null> {
    if (IS_DEMO_MODE) {
      if (demo.demoRole === 'guest') return null;
      return {
        ...demo.buyerProfile,
        email: demo.demoRole === 'admin' ? getDemoAdminEmail() : demo.buyerProfile.email,
        full_name: demo.demoRole === 'admin' ? 'Pemilik Toko' : demo.buyerProfile.full_name,
        role: demo.demoRole === 'admin' ? 'admin' : 'buyer',
      };
    }
    if (!token) return null;
    return request<Profile>('/api/me', {}, token);
  },

  async updateMe(
    payload: { full_name: string; phone: string },
    token?: string | null
  ): Promise<Profile> {
    if (IS_DEMO_MODE) {
      demo.buyerProfile = {
        ...demo.buyerProfile,
        full_name: payload.full_name,
        phone: payload.phone,
        updated_at: new Date().toISOString(),
      };
      try {
        window.localStorage.setItem(
          SESSION_USER_KEY,
          JSON.stringify(demo.buyerProfile)
        );
      } catch {
        // Abaikan
      }
      return demo.buyerProfile;
    }
    return request<Profile>(
      '/api/me',
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
  },

  async deleteMe(token?: string | null): Promise<void> {
    if (IS_DEMO_MODE) {
      demo.addresses = [];
      saveStoredArray(ADDRESSES_STORAGE_KEY, []);
      demo.demoRole = 'guest';
      return;
    }
    await request('/api/me', { method: 'DELETE' }, token);
  },

  async listAddresses(token?: string | null): Promise<Address[]> {
    if (IS_DEMO_MODE) {
      if (demo.demoRole === 'guest') return [];
      syncDemoStateFromStorage();
      const buyerId = demo.buyerProfile.id;
      return demo.addresses.filter((a) => isAddressOwnedByBuyer(a, buyerId));
    }
    const res = await request<{ items: Address[] }>('/api/addresses', {}, token);
    return res.items || [];
  },

  async createAddress(
    addr: Omit<Address, 'id'>,
    token?: string | null
  ): Promise<Address> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      const buyerId = demo.buyerProfile.id;
      const myAddrs = demo.addresses.filter((a) => isAddressOwnedByBuyer(a, buyerId));
      const shouldBePrimary = addr.is_primary || myAddrs.length === 0;
      if (shouldBePrimary) {
        demo.addresses = demo.addresses.map((a) =>
          isAddressOwnedByBuyer(a, buyerId) ? { ...a, is_primary: false } : a
        );
      }
      const created: Address = {
        ...addr,
        user_id: buyerId,
        is_primary: shouldBePrimary,
        id: `addr-${Date.now()}`,
      };
      demo.addresses.unshift(created);
      saveStoredArray(ADDRESSES_STORAGE_KEY, demo.addresses);
      return created;
    }
    return request<Address>(
      '/api/addresses',
      { method: 'POST', body: JSON.stringify(addr) },
      token
    );
  },

  async updateAddress(
    id: string,
    addr: Omit<Address, 'id'>,
    token?: string | null
  ): Promise<Address> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      const buyerId = demo.buyerProfile.id;
      const idx = demo.addresses.findIndex(
        (a) => a.id === id && isAddressOwnedByBuyer(a, buyerId)
      );
      if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Alamat tidak ditemukan.');
      const myAddrs = demo.addresses.filter((a) => isAddressOwnedByBuyer(a, buyerId));
      const shouldBePrimary = addr.is_primary || myAddrs.length === 1;
      if (shouldBePrimary) {
        demo.addresses = demo.addresses.map((a) =>
          isAddressOwnedByBuyer(a, buyerId) ? { ...a, is_primary: false } : a
        );
      }
      const updated: Address = {
        ...addr,
        user_id: buyerId,
        is_primary: shouldBePrimary,
        id,
      };
      demo.addresses[idx] = updated;
      const updatedMine = demo.addresses.filter((a) =>
        isAddressOwnedByBuyer(a, buyerId)
      );
      if (!updatedMine.some((a) => a.is_primary) && updatedMine.length > 0) {
        const firstIdx = demo.addresses.findIndex((a) => a.id === updatedMine[0].id);
        if (firstIdx !== -1) {
          demo.addresses[firstIdx] = { ...demo.addresses[firstIdx], is_primary: true };
        }
      }
      saveStoredArray(ADDRESSES_STORAGE_KEY, demo.addresses);
      return updated;
    }
    return request<Address>(
      `/api/addresses/${id}`,
      { method: 'PUT', body: JSON.stringify(addr) },
      token
    );
  },

  async setActiveAddress(
    id: string,
    currentAddresses: Address[],
    token?: string | null
  ): Promise<Address> {
    const target = currentAddresses.find((a) => a.id === id);
    if (!target) {
      throw new ApiError(404, 'NOT_FOUND', 'Alamat tidak ditemukan.');
    }
    const { id: _id, user_id: _uid, ...rest } = target;
    return this.updateAddress(id, { ...rest, is_primary: true }, token);
  },

  async deleteAddress(id: string, token?: string | null): Promise<void> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      const buyerId = demo.buyerProfile.id;
      demo.addresses = demo.addresses.filter(
        (a) => !(a.id === id && isAddressOwnedByBuyer(a, buyerId))
      );
      const remainingMine = demo.addresses.filter((a) =>
        isAddressOwnedByBuyer(a, buyerId)
      );
      if (remainingMine.length > 0 && !remainingMine.some((a) => a.is_primary)) {
        const firstIdx = demo.addresses.findIndex((a) => a.id === remainingMine[0].id);
        if (firstIdx !== -1) {
          demo.addresses[firstIdx] = { ...demo.addresses[firstIdx], is_primary: true };
        }
      }
      saveStoredArray(ADDRESSES_STORAGE_KEY, demo.addresses);
      return;
    }
    await request(`/api/addresses/${id}`, { method: 'DELETE' }, token);
  },

  async getCheckoutQuote(
    payload: {
      items: { product_id: string; variant_id?: string; quantity: number }[];
      latitude: number;
      longitude: number;
    },
    token?: string | null
  ): Promise<CheckoutQuoteResponse> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      if (!payload.items || payload.items.length === 0) {
        throw new ApiError(400, 'EMPTY_ITEMS', 'Keranjang belanja tidak boleh kosong.');
      }
      let subtotal = 0;
      const requestedQtyMap = new Map<string, number>();
      const itemTargets = payload.items.map((it) => {
        if (!Number.isFinite(it.quantity) || it.quantity <= 0) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'Jumlah pesanan minimal 1 unit.');
        }
        const p = demo.products.find((pr) => pr.id === it.product_id);
        if (!p || !p.is_active) {
          throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Produk tidak ditemukan atau nonaktif.');
        }
        const activeVariants = getActiveVariants(p);
        let variantId = it.variant_id || '';
        let unitPrice = p.price_idr;
        let availStock = p.stock;
        let label = p.name;

        if (variantId) {
          const variant = activeVariants.find((v) => v.id === variantId);
          if (!variant) {
            throw new ApiError(
              409,
              'INSUFFICIENT_STOCK',
              `Varian produk ${p.name} sudah tidak tersedia.`
            );
          }
          unitPrice = variant.price_idr;
          availStock = variant.stock;
          label = `${p.name} (${variant.name})`;
        } else if (activeVariants.length > 0) {
          const fallbackVar =
            activeVariants.find((v) => v.stock >= it.quantity) || activeVariants[0];
          if (!fallbackVar) {
            throw new ApiError(
              409,
              'INSUFFICIENT_STOCK',
              `Stok ${p.name} tidak mencukupi.`
            );
          }
          variantId = fallbackVar.id;
          unitPrice = fallbackVar.price_idr;
          availStock = fallbackVar.stock;
          label = `${p.name} (${fallbackVar.name})`;
        }

        const key = `${p.id}::${variantId}`;
        const accumulated = (requestedQtyMap.get(key) || 0) + it.quantity;
        requestedQtyMap.set(key, accumulated);
        subtotal += unitPrice * it.quantity;
        return { key, availStock, label };
      });

      for (const target of itemTargets) {
        const needed = requestedQtyMap.get(target.key) || 0;
        if (target.availStock < needed) {
          throw new ApiError(
            409,
            'INSUFFICIENT_STOCK',
            `Stok ${target.label} tidak mencukupi.`
          );
        }
      }

      if (
        !demo.demoRoutingSimulated ||
        demo.store.latitude === null ||
        demo.store.longitude === null
      ) {
        const prov = demo.store.provisional_shipping_fee_idr;
        return {
          subtotal_idr: subtotal,
          route_distance_km: null,
          billed_distance_km: null,
          shipping_fee_idr: prov,
          total_cod_idr: subtotal + prov,
          shipping_status: 'pending_confirmation',
          formula_explanation:
            'Layanan rute peta belum dikonfigurasi pada simulasi ini. Ongkir sementara menunggu konfirmasi admin.',
          message:
            'Ongkir perlu dikonfirmasi admin sebelum pesanan diteruskan. Anda akan melihat total final di halaman pesanan.',
          out_of_radius: false,
          service_radius_km: demo.store.service_radius_km,
        };
      }

      const rawKm = haversineApproxRouteKm(
        demo.store.latitude,
        demo.store.longitude,
        payload.latitude,
        payload.longitude
      );
      if (rawKm > demo.store.service_radius_km) {
        const q: CheckoutQuoteResponse = {
          subtotal_idr: subtotal,
          route_distance_km: rawKm,
          billed_distance_km: null,
          shipping_fee_idr: 0,
          total_cod_idr: subtotal,
          shipping_status: 'calculated',
          formula_explanation: `Jarak rute ${rawKm} km melebihi batas layanan ${demo.store.service_radius_km} km.`,
          message: `Maaf, alamat Anda berjarak ${rawKm} km dan di luar jangkauan layanan kami (maksimal ${demo.store.service_radius_km} km).`,
          out_of_radius: true,
          service_radius_km: demo.store.service_radius_km,
        };
        throw new ApiError(422, 'OUT_OF_SERVICE_RADIUS', q.message);
      }

      const billedKm = demo.store.round_up_km ? Math.max(1, Math.ceil(rawKm)) : rawKm;
      const fee =
        demo.store.base_shipping_fee_idr +
        Math.round(billedKm * demo.store.per_km_fee_idr);

      return {
        subtotal_idr: subtotal,
        route_distance_km: rawKm,
        billed_distance_km: billedKm,
        shipping_fee_idr: fee,
        total_cod_idr: subtotal + fee,
        shipping_status: 'calculated',
        formula_explanation: `Tarif dasar Rp${demo.store.base_shipping_fee_idr.toLocaleString('id-ID')} + (${billedKm} km × Rp${demo.store.per_km_fee_idr.toLocaleString('id-ID')}/km${demo.store.round_up_km ? ', dibulatkan ke atas' : ''})`,
        message: 'Estimasi ongkir berdasarkan rute jalan.',
        out_of_radius: false,
        service_radius_km: demo.store.service_radius_km,
      };
    }

    return request<CheckoutQuoteResponse>(
      '/api/checkout/quote',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  async createOrder(
    payload: {
      items: { product_id: string; variant_id?: string; quantity: number }[];
      recipient_name: string;
      phone: string;
      province: string;
      regency: string;
      district: string;
      village: string;
      street_address: string;
      house_number: string;
      landmark: string;
      latitude: number;
      longitude: number;
      courier_note: string;
      cod_confirmed: boolean;
    },
    token?: string | null
  ): Promise<Order> {
    if (IS_DEMO_MODE) {
      if (demo.demoRole === 'guest') {
        throw new ApiError(401, 'UNAUTHORIZED', 'Silakan login dengan Google terlebih dahulu sebelum checkout.');
      }
      if (!payload.cod_confirmed) {
        throw new ApiError(400, 'COD_CONFIRMATION_REQUIRED', 'Harap setujui pembayaran tunai COD.');
      }
      const quote = await this.getCheckoutQuote({
        items: payload.items,
        latitude: payload.latitude,
        longitude: payload.longitude,
      });

      const orderItems = payload.items.map((it, idx) => {
        const pIdx = demo.products.findIndex((pr) => pr.id === it.product_id);
        const p = demo.products[pIdx];
        const activeVariants = getActiveVariants(p);
        const matchedVariant = it.variant_id
          ? activeVariants.find((v) => v.id === it.variant_id)
          : activeVariants.length > 0
          ? activeVariants.find((v) => v.stock >= it.quantity) || activeVariants[0]
          : undefined;

        let unitPrice = p.price_idr;
        let unitCost = p.cost_price_idr ?? 0;
        let variantNameSnapshot: string | undefined;

        if (matchedVariant && Array.isArray(p.variants)) {
          unitPrice = matchedVariant.price_idr;
          unitCost = matchedVariant.cost_price_idr ?? p.cost_price_idr ?? 0;
          variantNameSnapshot = formatVariantDisplayLabel(
            p.variant_group_name,
            matchedVariant.name
          );
          const updatedVariants = p.variants.map((v) =>
            v.id === matchedVariant.id
              ? { ...v, stock: Math.max(0, v.stock - it.quantity) }
              : v
          );
          const nextProd = syncProductFromVariants({
            ...p,
            variants: updatedVariants,
          });
          demo.products[pIdx] = nextProd;
        } else {
          p.stock = Math.max(0, p.stock - it.quantity);
        }

        return {
          id: `oi-${Date.now()}-${idx}`,
          order_id: '',
          product_id: p.id,
          variant_id: matchedVariant?.id,
          variant_name_snapshot: variantNameSnapshot,
          product_name_snapshot: p.name,
          product_image_snapshot: matchedVariant?.image_url || p.image_url || '',
          unit_snapshot: p.unit,
          price_idr_snapshot: unitPrice,
          cost_price_idr_snapshot: unitCost,
          quantity: it.quantity,
          subtotal_idr: unitPrice * it.quantity,
        };
      });

      const now = new Date().toISOString();
      const newOrder: Order = {
        id: `ord-${Date.now()}`,
        order_number: `PL-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
        user_id: demo.buyerProfile.id,
        status: 'menunggu_konfirmasi',
        recipient_name: payload.recipient_name,
        recipient_phone: payload.phone,
        province: payload.province,
        regency: payload.regency,
        district: payload.district,
        village: payload.village,
        street_address: payload.street_address,
        house_number: payload.house_number,
        landmark: payload.landmark,
        latitude: payload.latitude,
        longitude: payload.longitude,
        courier_note: payload.courier_note,
        route_distance_km: quote.route_distance_km,
        shipping_status: quote.shipping_status,
        shipping_note: quote.formula_explanation,
        subtotal_idr: quote.subtotal_idr,
        shipping_fee_idr: quote.shipping_fee_idr,
        total_cod_idr: quote.total_cod_idr,
        cod_confirmed: true,
        cancel_reason: '',
        created_at: now,
        updated_at: now,
        items: orderItems,
        history: [
          {
            id: `hist-${Date.now()}`,
            order_id: '',
            old_status: '',
            new_status: 'menunggu_konfirmasi',
            actor_email: demo.buyerProfile.email,
            actor_role: 'buyer',
            note: 'Pesanan COD dibuat oleh pembeli',
            created_at: now,
          },
        ],
      };
      demo.orders.unshift(newOrder);
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
      saveStoredArray(ORDERS_STORAGE_KEY, demo.orders);
      void notifyBuyerOrderCreated(newOrder);
      emitTransactionSyncEvent({
        type: 'order_created',
        roleTarget: 'admin',
        orderId: newOrder.id,
        orderNumber: newOrder.order_number,
      });
      return newOrder;
    }

    const createdOrder = await request<Order>(
      '/api/orders',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
    void notifyBuyerOrderCreated(createdOrder);
    emitTransactionSyncEvent({
      type: 'order_created',
      roleTarget: 'admin',
      orderId: createdOrder.id,
      orderNumber: createdOrder.order_number,
    });
    return createdOrder;
  },

  async listMyOrders(token?: string | null): Promise<Order[]> {
    if (IS_DEMO_MODE) {
      if (demo.demoRole === 'guest') return [];
      syncDemoStateFromStorage();
      if (demo.demoRole === 'admin') {
        return [...demo.orders];
      }
      return demo.orders.filter((o) => o.user_id === demo.buyerProfile.id);
    }
    const res = await request<{ items: Order[] }>('/api/orders', {}, token);
    return res.items || [];
  },

  async getMyOrder(id: string, token?: string | null): Promise<Order> {
    if (IS_DEMO_MODE) {
      if (demo.demoRole === 'guest') {
        throw new ApiError(401, 'UNAUTHORIZED', 'Silakan masuk terlebih dahulu.');
      }
      syncDemoStateFromStorage();
      const o = demo.orders.find(
        (ord) =>
          ord.id === id &&
          (demo.demoRole === 'admin' || ord.user_id === demo.buyerProfile.id)
      );
      if (!o) throw new ApiError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
      return o;
    }
    return request<Order>(`/api/orders/${id}`, {}, token);
  },

  async cancelMyOrder(id: string, reason: string, token?: string | null): Promise<Order> {
    if (IS_DEMO_MODE) {
      if (demo.demoRole === 'guest') {
        throw new ApiError(401, 'UNAUTHORIZED', 'Silakan masuk terlebih dahulu.');
      }
      syncDemoStateFromStorage();
      const idx = demo.orders.findIndex(
        (o) =>
          o.id === id &&
          (demo.demoRole === 'admin' || o.user_id === demo.buyerProfile.id)
      );
      if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
      const ord = demo.orders[idx];
      if (ord.status !== 'menunggu_konfirmasi' && ord.status !== 'dikonfirmasi') {
        throw new ApiError(
          409,
          'CANCEL_NOT_ALLOWED',
          `Pesanan berstatus '${ord.status}' tidak dapat dibatalkan karena barang sudah disiapkan atau sedang dikirim.`
        );
      }
      // Kembalikan stok (termasuk stok varian bila ada)
      ord.items?.forEach((it) => {
        const pIdx = demo.products.findIndex((pr) => pr.id === it.product_id);
        if (pIdx === -1) return;
        const p = demo.products[pIdx];
        if (it.variant_id && Array.isArray(p.variants) && p.variants.length > 0) {
          const updatedVariants = p.variants.map((v) =>
            v.id === it.variant_id ? { ...v, stock: v.stock + it.quantity } : v
          );
          demo.products[pIdx] = syncProductFromVariants({
            ...p,
            variants: updatedVariants,
          });
        } else {
          p.stock += it.quantity;
        }
      });
      const updated: Order = {
        ...ord,
        status: 'dibatalkan',
        cancel_reason: reason || 'Dibatalkan oleh pembeli',
        updated_at: new Date().toISOString(),
        history: [
          ...(ord.history || []),
          {
            id: `hist-${Date.now()}`,
            order_id: ord.id,
            old_status: ord.status,
            new_status: 'dibatalkan',
            actor_email: demo.buyerProfile.email,
            actor_role: 'buyer',
            note: reason || 'Dibatalkan oleh pembeli',
            created_at: new Date().toISOString(),
          },
        ],
      };
      demo.orders[idx] = updated;
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
      saveStoredArray(ORDERS_STORAGE_KEY, demo.orders);
      emitTransactionSyncEvent({
        type: 'order_updated',
        roleTarget: 'all',
        orderId: updated.id,
        orderNumber: updated.order_number,
      });
      return updated;
    }
    const cancelledOrder = await request<Order>(
      `/api/orders/${id}/cancel`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      token
    );
    emitTransactionSyncEvent({
      type: 'order_updated',
      roleTarget: 'all',
      orderId: cancelledOrder.id,
      orderNumber: cancelledOrder.order_number,
    });
    return cancelledOrder;
  },

  // --- ADMIN API ---
  async adminDashboard(token?: string | null): Promise<AdminDashboardSummary> {
    if (IS_DEMO_MODE) {
      if (demo.demoRole !== 'admin') {
        throw new ApiError(403, 'FORBIDDEN', 'Akses ditolak. Khusus admin toko.');
      }
      syncDemoStateFromStorage();
      const productCostMap: Record<string, number> = {};
      demo.products.forEach((p) => {
        productCostMap[p.id] = p.cost_price_idr ?? 0;
      });
      const completedOrders = demo.orders.filter((o) => o.status === 'selesai');
      const completedProfitIdr = completedOrders.reduce((acc, ord) => {
        const orderProfit = (ord.items || []).reduce((itemAcc, it) => {
          const unitCost =
            it.cost_price_idr_snapshot ?? productCostMap[it.product_id] ?? 0;
          return itemAcc + (it.price_idr_snapshot - unitCost) * it.quantity;
        }, 0);
        return acc + orderProfit;
      }, 0);
      return {
        pending_orders_count: demo.orders.filter((o) => o.status === 'menunggu_konfirmasi').length,
        active_orders_count: demo.orders.filter((o) =>
          ['dikonfirmasi', 'disiapkan', 'dalam_pengantaran'].includes(o.status)
        ).length,
        completed_sales_idr: completedOrders.reduce((acc, o) => acc + o.total_cod_idr, 0),
        completed_profit_idr: completedProfitIdr,
        low_stock_count: demo.products.filter(
          (p) => p.is_active && getProductTotalStock(p) <= 5
        ).length,
      };
    }
    return request<AdminDashboardSummary>('/api/admin/dashboard', {}, token);
  },

  async adminListProducts(token?: string | null): Promise<Product[]> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      return [...demo.products];
    }
    const res = await request<{ items: Product[] }>('/api/admin/products', {}, token);
    return res.items || [];
  },

  async adminCreateProduct(
    p: Omit<Product, 'id' | 'created_at' | 'updated_at'>,
    token?: string | null
  ): Promise<Product> {
    const compressedImageUrl = await compressDataUrlIfOversized(p.image_url || '');
    const normalizedPayload = syncProductFromVariants({
      ...p,
      image_url: compressedImageUrl,
    });
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      const now = new Date().toISOString();
      const cat = demo.categories.find((c) => c.id === normalizedPayload.category_id);
      const created: Product = {
        ...normalizedPayload,
        id: `prod-${Date.now()}`,
        category_name: cat?.name || '',
        venue_slug:
          normalizedPayload.venue_slug ||
          (cat ? resolveCategoryVenueSlug(cat) : DEFAULT_VENUE_SLUG),
        created_at: now,
        updated_at: now,
      };
      demo.products.unshift(created);
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
      return created;
    }
    return request<Product>(
      '/api/admin/products',
      { method: 'POST', body: JSON.stringify(normalizedPayload) },
      token
    );
  },

  async adminUpdateProduct(
    id: string,
    p: Omit<Product, 'id' | 'created_at' | 'updated_at'>,
    token?: string | null
  ): Promise<Product> {
    const compressedImageUrl = await compressDataUrlIfOversized(p.image_url || '');
    const normalizedPayload = syncProductFromVariants({
      ...p,
      image_url: compressedImageUrl,
    });
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      const idx = demo.products.findIndex((x) => x.id === id);
      if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Produk tidak ditemukan.');
      const cat = demo.categories.find((c) => c.id === normalizedPayload.category_id);
      const updated: Product = {
        ...demo.products[idx],
        ...normalizedPayload,
        category_name: cat?.name || '',
        venue_slug:
          normalizedPayload.venue_slug ||
          (cat ? resolveCategoryVenueSlug(cat) : DEFAULT_VENUE_SLUG),
        updated_at: new Date().toISOString(),
      };
      demo.products[idx] = updated;
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
      return updated;
    }
    return request<Product>(
      `/api/admin/products/${id}`,
      { method: 'PUT', body: JSON.stringify(normalizedPayload) },
      token
    );
  },

  async adminDeleteProduct(id: string, token?: string | null): Promise<void> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      demo.products = demo.products.filter((p) => p.id !== id);
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
      return;
    }
    await request(`/api/admin/products/${id}`, { method: 'DELETE' }, token);
  },

  async adminListVenues(_token?: string | null): Promise<ShoppingVenue[]> {
    syncDemoStateFromStorage();
    return [...demo.venues].sort((a, b) => a.sort_order - b.sort_order);
  },

  async adminCreateVenue(
    v: Omit<ShoppingVenue, 'id'>
  ): Promise<ShoppingVenue> {
    syncDemoStateFromStorage();
    const slugClean =
      v.slug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `tujuan-${Date.now()}`;
    const created: ShoppingVenue = {
      ...v,
      slug: slugClean,
      id: `venue-${Date.now()}`,
    };
    demo.venues.push(created);
    saveStoredArray(VENUES_STORAGE_KEY, demo.venues);
    return created;
  },

  async adminUpdateVenue(
    id: string,
    v: Omit<ShoppingVenue, 'id'>
  ): Promise<ShoppingVenue> {
    syncDemoStateFromStorage();
    const idx = demo.venues.findIndex((x) => x.id === id);
    if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Tujuan belanja tidak ditemukan.');
    const oldSlug = demo.venues[idx].slug;
    const updated: ShoppingVenue = { ...v, id };
    demo.venues[idx] = updated;
    if (oldSlug !== updated.slug) {
      demo.categories = demo.categories.map((c) =>
        c.venue_slug === oldSlug ? { ...c, venue_slug: updated.slug } : c
      );
      demo.products = demo.products.map((p) =>
        p.venue_slug === oldSlug ? { ...p, venue_slug: updated.slug } : p
      );
      saveStoredArray(CATEGORIES_STORAGE_KEY, demo.categories);
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
    }
    saveStoredArray(VENUES_STORAGE_KEY, demo.venues);
    return updated;
  },

  async adminDeleteVenue(id: string): Promise<void> {
    syncDemoStateFromStorage();
    demo.venues = demo.venues.filter((v) => v.id !== id);
    saveStoredArray(VENUES_STORAGE_KEY, demo.venues);
  },

  async adminListCategories(token?: string | null): Promise<Category[]> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      return [...demo.categories].map((c) => ({
        ...c,
        venue_slug: resolveCategoryVenueSlug(c),
      }));
    }
    const res = await request<{ items: Category[] }>('/api/admin/categories', {}, token);
    return (res.items || []).map((c) => ({
      ...c,
      venue_slug: resolveCategoryVenueSlug(c),
    }));
  },

  async adminCreateCategory(
    c: Omit<Category, 'id'>,
    token?: string | null
  ): Promise<Category> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      const targetVenue = c.venue_slug || DEFAULT_VENUE_SLUG;
      let nextSlug =
        (c.slug || '').trim().toLowerCase() || `kategori-${Date.now()}`;
      if (demo.categories.some((x) => x.slug === nextSlug)) {
        nextSlug = `${nextSlug}-${targetVenue}`;
      }
      const created: Category = {
        ...c,
        slug: nextSlug,
        venue_slug: targetVenue,
        id: `cat-${Date.now()}`,
      };
      demo.categories.push(created);
      saveStoredArray(CATEGORIES_STORAGE_KEY, demo.categories);
      return created;
    }
    return request<Category>(
      '/api/admin/categories',
      { method: 'POST', body: JSON.stringify(c) },
      token
    );
  },

  async adminUpdateCategory(
    id: string,
    c: Omit<Category, 'id'>,
    token?: string | null
  ): Promise<Category> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      const idx = demo.categories.findIndex((x) => x.id === id);
      if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Kategori tidak ditemukan.');
      const targetVenue = c.venue_slug || DEFAULT_VENUE_SLUG;
      let nextSlug =
        (c.slug || '').trim().toLowerCase() || demo.categories[idx].slug;
      if (demo.categories.some((x) => x.id !== id && x.slug === nextSlug)) {
        nextSlug = `${nextSlug}-${targetVenue}`;
      }
      const updated: Category = {
        ...c,
        slug: nextSlug,
        venue_slug: targetVenue,
        id,
      };
      demo.categories[idx] = updated;
      demo.products = demo.products.map((p) =>
        p.category_id === id
          ? { ...p, category_name: updated.name, venue_slug: updated.venue_slug }
          : p
      );
      saveStoredArray(CATEGORIES_STORAGE_KEY, demo.categories);
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
      return updated;
    }
    return request<Category>(
      `/api/admin/categories/${id}`,
      { method: 'PUT', body: JSON.stringify(c) },
      token
    );
  },

  async adminDeleteCategory(id: string, token?: string | null): Promise<void> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      demo.categories = demo.categories.filter((c) => c.id !== id);
      demo.products = demo.products.map((p) =>
        p.category_id === id
          ? { ...p, category_id: null, category_name: '' }
          : p
      );
      saveStoredArray(CATEGORIES_STORAGE_KEY, demo.categories);
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
      return;
    }
    await request(`/api/admin/categories/${id}`, { method: 'DELETE' }, token);
  },

  async adminListOrders(token?: string | null): Promise<Order[]> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      return [...demo.orders];
    }
    const res = await request<{ items: Order[] }>('/api/admin/orders', {}, token);
    return res.items || [];
  },

  async adminSetOrderShipping(
    id: string,
    shippingFeeIDR: number,
    note: string,
    token?: string | null
  ): Promise<Order> {
    if (IS_DEMO_MODE) {
      const idx = demo.orders.findIndex((o) => o.id === id);
      if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
      const ord = demo.orders[idx];
      const updated: Order = {
        ...ord,
        shipping_fee_idr: shippingFeeIDR,
        total_cod_idr: ord.subtotal_idr + shippingFeeIDR,
        shipping_status: 'confirmed_by_admin',
        shipping_note: note || 'Ongkir final ditetapkan admin',
        updated_at: new Date().toISOString(),
        history: [
          ...(ord.history || []),
          {
            id: `hist-${Date.now()}`,
            order_id: ord.id,
            old_status: ord.status,
            new_status: ord.status,
            actor_email: getDemoAdminEmail(),
            actor_role: 'admin',
            note: `Admin menetapkan ongkir final Rp${shippingFeeIDR.toLocaleString('id-ID')}`,
            created_at: new Date().toISOString(),
          },
        ],
      };
      demo.orders[idx] = updated;
      saveStoredArray(ORDERS_STORAGE_KEY, demo.orders);
      emitTransactionSyncEvent({
        type: 'order_updated',
        roleTarget: 'buyer',
        orderId: updated.id,
        orderNumber: updated.order_number,
      });
      return updated;
    }
    const updatedShippingOrder = await request<Order>(
      `/api/admin/orders/${id}/shipping`,
      {
        method: 'PUT',
        body: JSON.stringify({ shipping_fee_idr: shippingFeeIDR, note }),
      },
      token
    );
    emitTransactionSyncEvent({
      type: 'order_updated',
      roleTarget: 'buyer',
      orderId: updatedShippingOrder.id,
      orderNumber: updatedShippingOrder.order_number,
    });
    return updatedShippingOrder;
  },

  async adminUpdateOrderStatus(
    id: string,
    status: OrderStatus,
    note: string,
    token?: string | null
  ): Promise<Order> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      const idx = demo.orders.findIndex((o) => o.id === id);
      if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
      const ord = demo.orders[idx];
      if (status === 'dibatalkan' && ord.status !== 'dibatalkan') {
        ord.items?.forEach((it) => {
          const pIdx = demo.products.findIndex((pr) => pr.id === it.product_id);
          if (pIdx === -1) return;
          const p = demo.products[pIdx];
          if (it.variant_id && Array.isArray(p.variants) && p.variants.length > 0) {
            const updatedVariants = p.variants.map((v) =>
              v.id === it.variant_id ? { ...v, stock: v.stock + it.quantity } : v
            );
            demo.products[pIdx] = syncProductFromVariants({
              ...p,
              variants: updatedVariants,
            });
          } else {
            p.stock += it.quantity;
          }
        });
      }
      if (status === 'selesai' && ord.status !== 'selesai') {
        ord.items?.forEach((it) => {
          const p = demo.products.find((pr) => pr.id === it.product_id);
          if (p) p.sold_count = (p.sold_count || 0) + it.quantity;
        });
      }
      const updated: Order = {
        ...ord,
        status,
        shipping_status:
          status === 'dikonfirmasi' && ord.shipping_status === 'pending_confirmation'
            ? 'confirmed_by_admin'
            : ord.shipping_status,
        cancel_reason: status === 'dibatalkan' ? note : ord.cancel_reason,
        updated_at: new Date().toISOString(),
        history: [
          ...(ord.history || []),
          {
            id: `hist-${Date.now()}`,
            order_id: ord.id,
            old_status: ord.status,
            new_status: status,
            actor_email: getDemoAdminEmail(),
            actor_role: 'admin',
            note: note || `Status diubah menjadi ${status}`,
            created_at: new Date().toISOString(),
          },
        ],
      };
      demo.orders[idx] = updated;
      saveStoredArray(PRODUCTS_STORAGE_KEY, demo.products);
      saveStoredArray(ORDERS_STORAGE_KEY, demo.orders);
      emitTransactionSyncEvent({
        type: 'order_updated',
        roleTarget: 'buyer',
        orderId: updated.id,
        orderNumber: updated.order_number,
      });
      return updated;
    }
    const updatedStatusOrder = await request<Order>(
      `/api/admin/orders/${id}/status`,
      { method: 'PUT', body: JSON.stringify({ status, note }) },
      token
    );
    emitTransactionSyncEvent({
      type: 'order_updated',
      roleTarget: 'buyer',
      orderId: updatedStatusOrder.id,
      orderNumber: updatedStatusOrder.order_number,
    });
    return updatedStatusOrder;
  },

  async adminGetStoreSettings(token?: string | null): Promise<StoreSettingsAdmin> {
    if (IS_DEMO_MODE) {
      syncDemoStateFromStorage();
      return { ...demo.store };
    }
    return request<StoreSettingsAdmin>('/api/admin/store-settings', {}, token);
  },

  async adminUpdateStoreSettings(
    settings: StoreSettingsAdmin,
    token?: string | null
  ): Promise<StoreSettingsAdmin> {
    const compressedLogo = await compressDataUrlIfOversized(
      (settings.logo_url || '').trim(),
      90_000
    );
    const normalizedSettings: StoreSettingsAdmin = {
      ...settings,
      store_name: settings.store_name.trim(),
      logo_text: settings.logo_text.trim(),
      logo_url: compressedLogo,
      primary_color: normalizeStoredHex(
        settings.primary_color,
        defaultStoreConfig.primaryColor
      ),
      whatsapp_number: (settings.whatsapp_number || '').replace(/\s+/g, ' ').trim(),
      store_address: (settings.store_address || '').trim(),
      regency_name: (settings.regency_name || '').trim(),
      product_grid_columns_mobile: normalizeMobileGridColumns(
        settings.product_grid_columns_mobile
      ),
      product_grid_columns_desktop: normalizeDesktopGridColumns(
        settings.product_grid_columns_desktop
      ),
    };
    if (IS_DEMO_MODE) {
      demo.store = {
        ...normalizedSettings,
        updated_at: new Date().toISOString(),
      };
      saveStoredBrandOverride(demo.store);
      return demo.store;
    }
    saveStoredBrandOverride(normalizedSettings);
    return request<StoreSettingsAdmin>(
      '/api/admin/store-settings',
      { method: 'PUT', body: JSON.stringify(normalizedSettings) },
      token
    );
  },
};
