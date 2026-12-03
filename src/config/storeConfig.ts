// Konfigurasi default tampilan toko yang mudah diganti lewat env var atau Dashboard Admin.
// Nilai ini dapat ditimpa oleh respons GET /api/store/config dari backend Go.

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

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export const IS_DEMO_MODE = API_BASE_URL === '';
