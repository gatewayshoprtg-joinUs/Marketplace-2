import { isSupabaseConfigured, supabase } from '../lib/supabase';

// Konfigurasi default tampilan toko dan basis URL foto produk/ulasan.

export interface StoreAppearanceConfig {
  storeName: string;
  logoText: string;
  logoUrl: string;
  primaryColor: string;
  whatsappNumber: string;
  storeAddress: string;
  regencyName: string;
  mapTileUrl: string;
}

export const defaultStoreConfig: StoreAppearanceConfig = {
  storeName: import.meta.env.VITE_STORE_NAME || 'Pasar Lokal',
  logoText: import.meta.env.VITE_STORE_LOGO_TEXT || 'Pasar Lokal',
  logoUrl: import.meta.env.VITE_STORE_LOGO_URL || '',
  primaryColor: import.meta.env.VITE_STORE_PRIMARY_COLOR || '#356B65',
  whatsappNumber: import.meta.env.VITE_STORE_WHATSAPP || '',
  storeAddress: import.meta.env.VITE_STORE_ADDRESS || '',
  regencyName: 'Kabupaten Layanan',
  mapTileUrl:
    import.meta.env.VITE_MAP_TILE_URL ||
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
};

const SUPABASE_URL_CLEAN = (import.meta.env.VITE_SUPABASE_URL || '')
  .trim()
  .replace(/\/+$/, '');
const ENV_IMAGE_BASE_URL = (import.meta.env.VITE_IMAGE_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

/**
 * Basis URL publik bucket `images` di Supabase Storage (atau CDN custom via VITE_IMAGE_BASE_URL).
 */
export const IMAGE_BASE_URL =
  ENV_IMAGE_BASE_URL ||
  (SUPABASE_URL_CLEAN
    ? `${SUPABASE_URL_CLEAN}/storage/v1/object/public/images`
    : '');

export function normalizeRelativePath(rawPath?: string | null): string {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/^\/+/, '');
}

/**
 * Mengubah URL foto dari Supabase Storage / IMAGE_BASE_URL menjadi PATH relatif
 * untuk disimpan di database (`image_paths`).
 */
export function toRelativeImagePath(input?: string | null): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';
  if (/^(javascript|vbscript|data|blob):/i.test(trimmed)) {
    return '';
  }
  if (IMAGE_BASE_URL && trimmed.startsWith(`${IMAGE_BASE_URL}/`)) {
    return trimmed.slice(IMAGE_BASE_URL.length + 1).replace(/^\/+/, '');
  }
  const storageMarker = '/storage/v1/object/public/images/';
  const markerIdx = trimmed.indexOf(storageMarker);
  if (markerIdx !== -1) {
    return trimmed.slice(markerIdx + storageMarker.length).replace(/^\/+/, '');
  }
  return trimmed.replace(/^\/+/, '');
}

/**
 * Menggabungkan PATH relatif dari database dengan Supabase Storage `getPublicUrl`
 * (atau `VITE_IMAGE_BASE_URL` bila disetel) menjadi URL foto permanen untuk tag <img>.
 */
export function resolveImageUrl(pathOrUrl?: string | null): string {
  const trimmed = (pathOrUrl || '').trim();
  if (!trimmed) return '';

  // Tolak protokol berbahaya dan URL blob lokal sementara
  if (/^(javascript|vbscript|blob):/i.test(trimmed)) return '';
  if (
    trimmed.startsWith('data:') &&
    !/^data:image\/(png|jpeg|jpg|webp|gif);/i.test(trimmed)
  ) {
    return '';
  }

  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/')
  ) {
    return trimmed;
  }

  const normalizedRel = normalizeRelativePath(trimmed);
  if (!normalizedRel) return '';

  if (ENV_IMAGE_BASE_URL) {
    return `${ENV_IMAGE_BASE_URL}/${normalizedRel}`;
  }

  if (isSupabaseConfigured) {
    const { data } = supabase.storage.from('images').getPublicUrl(normalizedRel);
    return data.publicUrl || '';
  }

  return IMAGE_BASE_URL ? `${IMAGE_BASE_URL}/${normalizedRel}` : '';
}
