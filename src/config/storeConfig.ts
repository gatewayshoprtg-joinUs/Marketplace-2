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

/**
 * Satu variabel basis URL gambar untuk menggabungkan kolom path (`image_paths`) dari Supabase
 * menjadi URL foto utuh (Cloudflare R2 / CDN akan diarahkan ke variabel ini).
 */
export const IMAGE_BASE_URL = (
  import.meta.env.VITE_IMAGE_BASE_URL ||
  'https://cymrdsmgbzvvajfsnjcc.supabase.co/storage/v1/object/public/images'
).replace(/\/+$/, '');

// Cache preview sementara di memori untuk file yang baru diunggah via uploadImage(file) sebelum R2 terhubung
const tempImagePreviewMap = new Map<string, string>();

export function registerTempImagePreview(relativePath: string, previewUrl: string): void {
  const clean = normalizeRelativePath(relativePath);
  if (clean && previewUrl) {
    tempImagePreviewMap.set(clean, previewUrl);
  }
}

export function normalizeRelativePath(rawPath?: string | null): string {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/^\/+/, '');
}

/**
 * Mengubah URL foto (jika berasal dari IMAGE_BASE_URL) atau blob preview menjadi PATH relatif saja
 * untuk disimpan di database Supabase (`image_paths`).
 */
export function toRelativeImagePath(input?: string | null): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';
  if (
    /^(javascript|vbscript|data):/i.test(trimmed) ||
    trimmed.startsWith('blob:')
  ) {
    for (const [relPath, previewUrl] of tempImagePreviewMap.entries()) {
      if (previewUrl === trimmed) return relPath;
    }
    return '';
  }
  if (IMAGE_BASE_URL && trimmed.startsWith(`${IMAGE_BASE_URL}/`)) {
    return trimmed.slice(IMAGE_BASE_URL.length + 1).replace(/^\/+/, '');
  }
  return trimmed.replace(/^\/+/, '');
}

/**
 * Menggabungkan PATH relatif dari database dengan IMAGE_BASE_URL menjadi URL foto aman untuk tag <img>.
 */
export function resolveImageUrl(pathOrUrl?: string | null): string {
  const trimmed = (pathOrUrl || '').trim();
  if (!trimmed) return '';

  // Tolak protokol berbahaya selain gambar standar
  if (/^(javascript|vbscript):/i.test(trimmed)) return '';
  if (trimmed.startsWith('data:') && !/^data:image\/(png|jpeg|jpg|webp|gif);/i.test(trimmed)) {
    return '';
  }

  const normalizedRel = normalizeRelativePath(trimmed);
  const inMemoryPreview = tempImagePreviewMap.get(normalizedRel);
  if (inMemoryPreview) {
    return inMemoryPreview;
  }

  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/')
  ) {
    return trimmed;
  }

  return `${IMAGE_BASE_URL}/${normalizedRel}`;
}
