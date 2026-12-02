export interface RegionItem {
  id: string;
  name: string;
}

export interface RegencyWithProvince extends RegionItem {
  provinceId: string;
  provinceName: string;
}

const EMSIFA_BASE = 'https://www.emsifa.com/api-wilayah-indonesia/api';
const CACHE_PREFIX = 'pasar_lokal_wilayah_v1_';

const memoryCache = new Map<string, unknown>();

const UPPERCASE_TOKENS = new Set(['DKI', 'DI', 'NAD', 'II', 'III', 'IV']);

export function formatRegionName(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((word) => {
      const upper = word.toUpperCase();
      if (UPPERCASE_TOKENS.has(upper)) return upper;
      if (word.includes('-')) {
        return word
          .split('-')
          .map((part) =>
            part
              ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
              : ''
          )
          .join('-');
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export function normalizeRegionText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripRegencyPrefix(value: string): string {
  return normalizeRegionText(value)
    .replace(/^(kabupaten|kab|kota administrasi|kota)\s+/i, '')
    .trim();
}

export function stripStoreDemoSuffix(value: string): string {
  return value.replace(/\s*\(Data demo\)\s*/gi, '').trim();
}

function readCache<T>(key: string): T | null {
  if (memoryCache.has(key)) {
    return memoryCache.get(key) as T;
  }
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, value: T): void {
  memoryCache.set(key, value);
  try {
    window.localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Abaikan apabila penyimpanan penuh atau mode privat
  }
}

// Fallback wilayah lokal agar pengisian otomatis tetap responsif meski offline
const FALLBACK_PROVINCES: RegionItem[] = [
  { id: '11', name: 'Aceh' },
  { id: '12', name: 'Sumatera Utara' },
  { id: '13', name: 'Sumatera Barat' },
  { id: '14', name: 'Riau' },
  { id: '15', name: 'Jambi' },
  { id: '16', name: 'Sumatera Selatan' },
  { id: '17', name: 'Bengkulu' },
  { id: '18', name: 'Lampung' },
  { id: '19', name: 'Kepulauan Bangka Belitung' },
  { id: '21', name: 'Kepulauan Riau' },
  { id: '31', name: 'DKI Jakarta' },
  { id: '32', name: 'Jawa Barat' },
  { id: '33', name: 'Jawa Tengah' },
  { id: '34', name: 'DI Yogyakarta' },
  { id: '35', name: 'Jawa Timur' },
  { id: '36', name: 'Banten' },
  { id: '51', name: 'Bali' },
  { id: '52', name: 'Nusa Tenggara Barat' },
  { id: '53', name: 'Nusa Tenggara Timur' },
  { id: '61', name: 'Kalimantan Barat' },
  { id: '62', name: 'Kalimantan Tengah' },
  { id: '63', name: 'Kalimantan Selatan' },
  { id: '64', name: 'Kalimantan Timur' },
  { id: '65', name: 'Kalimantan Utara' },
  { id: '71', name: 'Sulawesi Utara' },
  { id: '72', name: 'Sulawesi Tengah' },
  { id: '73', name: 'Sulawesi Selatan' },
  { id: '74', name: 'Sulawesi Tenggara' },
  { id: '75', name: 'Gorontalo' },
  { id: '76', name: 'Sulawesi Barat' },
  { id: '81', name: 'Maluku' },
  { id: '82', name: 'Maluku Utara' },
  { id: '91', name: 'Papua Barat' },
  { id: '92', name: 'Papua Barat Daya' },
  { id: '94', name: 'Papua' },
  { id: '95', name: 'Papua Tengah' },
  { id: '96', name: 'Papua Pegunungan' },
  { id: '97', name: 'Papua Selatan' },
];

const FALLBACK_REGENCIES_BY_PROVINCE: Record<string, RegionItem[]> = {
  '34': [
    { id: '3401', name: 'Kabupaten Kulon Progo' },
    { id: '3402', name: 'Kabupaten Bantul' },
    { id: '3403', name: 'Kabupaten Gunung Kidul' },
    { id: '3404', name: 'Kabupaten Sleman' },
    { id: '3471', name: 'Kota Yogyakarta' },
  ],
  '33': [
    { id: '3301', name: 'Kabupaten Cilacap' },
    { id: '3302', name: 'Kabupaten Banyumas' },
    { id: '3310', name: 'Kabupaten Klaten' },
    { id: '3311', name: 'Kabupaten Sukoharjo' },
    { id: '3322', name: 'Kabupaten Semarang' },
    { id: '3371', name: 'Kota Magelang' },
    { id: '3372', name: 'Kota Surakarta' },
    { id: '3374', name: 'Kota Semarang' },
  ],
  '32': [
    { id: '3201', name: 'Kabupaten Bogor' },
    { id: '3204', name: 'Kabupaten Bandung' },
    { id: '3216', name: 'Kabupaten Bekasi' },
    { id: '3271', name: 'Kota Bogor' },
    { id: '3273', name: 'Kota Bandung' },
    { id: '3275', name: 'Kota Bekasi' },
    { id: '3276', name: 'Kota Depok' },
  ],
  '31': [
    { id: '3171', name: 'Kota Jakarta Selatan' },
    { id: '3172', name: 'Kota Jakarta Timur' },
    { id: '3173', name: 'Kota Jakarta Pusat' },
    { id: '3174', name: 'Kota Jakarta Barat' },
    { id: '3175', name: 'Kota Jakarta Utara' },
  ],
  '35': [
    { id: '3507', name: 'Kabupaten Malang' },
    { id: '3515', name: 'Kabupaten Sidoarjo' },
    { id: '3573', name: 'Kota Malang' },
    { id: '3578', name: 'Kota Surabaya' },
  ],
  '36': [
    { id: '3603', name: 'Kabupaten Tangerang' },
    { id: '3671', name: 'Kota Tangerang' },
    { id: '3674', name: 'Kota Tangerang Selatan' },
  ],
  '51': [
    { id: '5103', name: 'Kabupaten Badung' },
    { id: '5104', name: 'Kabupaten Gianyar' },
    { id: '5171', name: 'Kota Denpasar' },
  ],
};

const FALLBACK_DISTRICTS_BY_REGENCY: Record<string, RegionItem[]> = {
  '3404': [
    { id: '3404010', name: 'Moyudan' },
    { id: '3404020', name: 'Minggir' },
    { id: '3404030', name: 'Seyegan' },
    { id: '3404040', name: 'Godean' },
    { id: '3404050', name: 'Gamping' },
    { id: '3404060', name: 'Mlati' },
    { id: '3404070', name: 'Depok' },
    { id: '3404080', name: 'Berbah' },
    { id: '3404090', name: 'Prambanan' },
    { id: '3404100', name: 'Kalasan' },
    { id: '3404110', name: 'Ngemplak' },
    { id: '3404120', name: 'Ngaglik' },
    { id: '3404130', name: 'Sleman' },
    { id: '3404140', name: 'Tempel' },
    { id: '3404150', name: 'Turi' },
    { id: '3404160', name: 'Pakem' },
    { id: '3404170', name: 'Cangkringan' },
  ],
  '3402': [
    { id: '3402010', name: 'Srandakan' },
    { id: '3402020', name: 'Sanden' },
    { id: '3402030', name: 'Kretek' },
    { id: '3402040', name: 'Pundong' },
    { id: '3402050', name: 'Bambang Lipuro' },
    { id: '3402060', name: 'Pandak' },
    { id: '3402070', name: 'Bantul' },
    { id: '3402080', name: 'Jetis' },
    { id: '3402090', name: 'Imogiri' },
    { id: '3402100', name: 'Dlingo' },
    { id: '3402110', name: 'Pleret' },
    { id: '3402120', name: 'Piyungan' },
    { id: '3402130', name: 'Banguntapan' },
    { id: '3402140', name: 'Sewon' },
    { id: '3402150', name: 'Kasihan' },
    { id: '3402160', name: 'Pajangan' },
    { id: '3402170', name: 'Sedayu' },
  ],
  '3471': [
    { id: '3471010', name: 'Mantrijeron' },
    { id: '3471020', name: 'Kraton' },
    { id: '3471030', name: 'Mergangsan' },
    { id: '3471040', name: 'Umbulharjo' },
    { id: '3471050', name: 'Kotagede' },
    { id: '3471060', name: 'Gondokusuman' },
    { id: '3471070', name: 'Danurejan' },
    { id: '3471080', name: 'Pakualaman' },
    { id: '3471090', name: 'Gondomanan' },
    { id: '3471100', name: 'Ngampilan' },
    { id: '3471110', name: 'Wirobrajan' },
    { id: '3471120', name: 'Gedong Tengen' },
    { id: '3471130', name: 'Jetis' },
    { id: '3471140', name: 'Tegalrejo' },
  ],
};

const FALLBACK_VILLAGES_BY_DISTRICT: Record<string, RegionItem[]> = {
  '3404070': [
    { id: '3404070001', name: 'Caturtunggal' },
    { id: '3404070002', name: 'Maguwoharjo' },
    { id: '3404070003', name: 'Condongcatur' },
  ],
  '3404060': [
    { id: '3404060001', name: 'Sinduadi' },
    { id: '3404060002', name: 'Sendangadi' },
    { id: '3404060003', name: 'Tlogoadi' },
    { id: '3404060004', name: 'Tirtoadi' },
    { id: '3404060005', name: 'Sumberadi' },
  ],
  '3404050': [
    { id: '3404050001', name: 'Balecatur' },
    { id: '3404050002', name: 'Ambarketawang' },
    { id: '3404050003', name: 'Banyuraden' },
    { id: '3404050004', name: 'Nogotirto' },
    { id: '3404050005', name: 'Trihanggo' },
  ],
  '3404120': [
    { id: '3404120001', name: 'Sariharjo' },
    { id: '3404120002', name: 'Minomartani' },
    { id: '3404120003', name: 'Sinduharjo' },
    { id: '3404120004', name: 'Sukoharjo' },
    { id: '3404120005', name: 'Sardonoharjo' },
    { id: '3404120006', name: 'Donoharjo' },
  ],
  '3404130': [
    { id: '3404130001', name: 'Caturharjo' },
    { id: '3404130002', name: 'Triharjo' },
    { id: '3404130003', name: 'Tridadi' },
    { id: '3404130004', name: 'Pandowoharjo' },
    { id: '3404130005', name: 'Trimulyo' },
  ],
  '3404100': [
    { id: '3404100001', name: 'Purwomartani' },
    { id: '3404100002', name: 'Tirtomartani' },
    { id: '3404100003', name: 'Tamanmartani' },
    { id: '3404100004', name: 'Selomartani' },
  ],
};

async function fetchRegionList(path: string, cacheKey: string): Promise<RegionItem[] | null> {
  const cached = readCache<RegionItem[]>(cacheKey);
  if (cached && cached.length > 0) return cached;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${EMSIFA_BASE}/${path}`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as Array<{ id: string; name: string }>;
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const formatted = raw.map((item) => ({
      id: String(item.id),
      name: formatRegionName(item.name),
    }));
    writeCache(cacheKey, formatted);
    return formatted;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function getProvinces(): Promise<RegionItem[]> {
  const live = await fetchRegionList('provinces.json', 'provinces');
  return live ?? FALLBACK_PROVINCES;
}

export async function getRegenciesByProvince(provinceId: string): Promise<RegionItem[]> {
  if (!provinceId) return [];
  const live = await fetchRegionList(
    `regencies/${provinceId}.json`,
    `regencies_${provinceId}`
  );
  return live ?? FALLBACK_REGENCIES_BY_PROVINCE[provinceId] ?? [];
}

export async function getDistrictsByRegency(regencyId: string): Promise<RegionItem[]> {
  if (!regencyId) return [];
  const live = await fetchRegionList(
    `districts/${regencyId}.json`,
    `districts_${regencyId}`
  );
  return live ?? FALLBACK_DISTRICTS_BY_REGENCY[regencyId] ?? [];
}

export async function getVillagesByDistrict(districtId: string): Promise<RegionItem[]> {
  if (!districtId) return [];
  const live = await fetchRegionList(
    `villages/${districtId}.json`,
    `villages_${districtId}`
  );
  return live ?? FALLBACK_VILLAGES_BY_DISTRICT[districtId] ?? [];
}

let allRegenciesPromise: Promise<RegencyWithProvince[]> | null = null;

export function getFallbackAllRegencies(): RegencyWithProvince[] {
  const provMap = new Map(FALLBACK_PROVINCES.map((p) => [p.id, p.name]));
  const result: RegencyWithProvince[] = [];
  for (const [provinceId, list] of Object.entries(FALLBACK_REGENCIES_BY_PROVINCE)) {
    const provinceName = provMap.get(provinceId) || '';
    for (const r of list) {
      result.push({ ...r, provinceId, provinceName });
    }
  }
  return result;
}

export async function getAllRegencies(): Promise<RegencyWithProvince[]> {
  const cached = readCache<RegencyWithProvince[]>('all_regencies');
  if (cached && cached.length > 0) return cached;

  if (allRegenciesPromise) return allRegenciesPromise;

  allRegenciesPromise = (async () => {
    try {
      const provinces = await getProvinces();
      const collected: RegencyWithProvince[] = [];
      const batchSize = 6;
      for (let i = 0; i < provinces.length; i += batchSize) {
        const batch = provinces.slice(i, i + batchSize);
        const results = await Promise.all(
          batch.map(async (prov) => {
            const regs = await getRegenciesByProvince(prov.id);
            return regs.map((r) => ({
              ...r,
              provinceId: prov.id,
              provinceName: prov.name,
            }));
          })
        );
        results.forEach((items) => collected.push(...items));
      }
      if (collected.length > 0) {
        writeCache('all_regencies', collected);
        return collected;
      }
      return getFallbackAllRegencies();
    } catch {
      return getFallbackAllRegencies();
    } finally {
      allRegenciesPromise = null;
    }
  })();

  return allRegenciesPromise;
}

function compactRegionText(value: string): string {
  return normalizeRegionText(value).replace(/\s+/g, '');
}

const ADMIN_PREFIX_REGEX =
  /^(kecamatan|kec\.?|kapanewon|kemantren|distrik|kelurahan|kel\.?|kalurahan|desa|kampung|nagari|gampong|pekon|lembang)\s+/i;

function stripAdminPrefix(value: string): string {
  return value.trim().replace(ADMIN_PREFIX_REGEX, '').trim();
}

export function findBestRegionMatch<T extends { name: string }>(
  items: T[],
  targetName: string,
  allowStrippedRegency = false
): T | undefined {
  const normTarget = normalizeRegionText(targetName);
  if (!normTarget) return undefined;

  const exact = items.find((it) => normalizeRegionText(it.name) === normTarget);
  if (exact) return exact;

  const compactTarget = normTarget.replace(/\s+/g, '');
  const compactMatch = items.find(
    (it) => compactRegionText(it.name) === compactTarget
  );
  if (compactMatch) return compactMatch;

  if (allowStrippedRegency) {
    const strippedTarget = stripRegencyPrefix(targetName);
    if (!strippedTarget) return undefined;
    const strippedExact = items.find(
      (it) => stripRegencyPrefix(it.name) === strippedTarget
    );
    if (strippedExact) return strippedExact;

    const compactStrippedTarget = strippedTarget.replace(/\s+/g, '');
    return items.find(
      (it) =>
        stripRegencyPrefix(it.name).replace(/\s+/g, '') === compactStrippedTarget
    );
  }
  return undefined;
}

export interface AccurateGpsPosition {
  lat: number;
  lng: number;
  accuracy: number;
}

export interface DetectedGpsLocation {
  lat: number;
  lng: number;
  accuracy: number;
  address: ResolvedIndonesiaAddress | null;
}

export type GpsPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export async function checkGpsPermissionState(): Promise<GpsPermissionState> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return 'unsupported';
  }
  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    return 'prompt';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'geolocation' as PermissionName,
    });
    if (status.state === 'granted' || status.state === 'denied') {
      return status.state;
    }
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export function isGeolocationBlockedByPolicy(err?: unknown): boolean {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '').toLowerCase()
      : '';
  if (
    msg.includes('permissions policy') ||
    msg.includes('disabled in this document') ||
    msg.includes('feature policy')
  ) {
    return true;
  }
  if (typeof document !== 'undefined') {
    const docPolicy = document as unknown as {
      permissionsPolicy?: { allowsFeature?: (f: string) => boolean };
      featurePolicy?: { allowsFeature?: (f: string) => boolean };
    };
    const checker = docPolicy.permissionsPolicy || docPolicy.featurePolicy;
    if (checker && typeof checker.allowsFeature === 'function') {
      try {
        if (!checker.allowsFeature('geolocation')) return true;
      } catch {
        // Abaikan jika browser tidak mengizinkan inspeksi policy
      }
    }
  }
  return false;
}

export type GpsErrorKind =
  | 'gps_off'
  | 'permission_denied'
  | 'timeout'
  | 'insecure'
  | 'unsupported'
  | 'unknown';

export interface GeolocationErrorInfo {
  kind: GpsErrorKind;
  title: string;
  message: string;
  steps: string[];
  canRetry: boolean;
}

export function tryTriggerNativeGpsBridge(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Android?: {
      openLocationSettings?: () => void;
      requestEnableGps?: () => void;
      enableGps?: () => void;
      requestLocationPermission?: () => void;
    };
    Capacitor?: {
      Plugins?: {
        Geolocation?: {
          requestPermissions?: () => Promise<unknown>;
        };
      };
    };
  };

  let triggered = false;
  try {
    if (typeof win.Android?.requestEnableGps === 'function') {
      win.Android.requestEnableGps();
      triggered = true;
    } else if (typeof win.Android?.enableGps === 'function') {
      win.Android.enableGps();
      triggered = true;
    } else if (typeof win.Android?.requestLocationPermission === 'function') {
      win.Android.requestLocationPermission();
      triggered = true;
    } else if (typeof win.Android?.openLocationSettings === 'function') {
      win.Android.openLocationSettings();
      triggered = true;
    }
  } catch {
    // Abaikan jika bridge native tidak tersedia
  }

  try {
    const capGeo = win.Capacitor?.Plugins?.Geolocation;
    if (typeof capGeo?.requestPermissions === 'function') {
      void capGeo.requestPermissions();
      triggered = true;
    }
  } catch {
    // Abaikan jika Capacitor tidak tersedia
  }

  return triggered;
}

export function analyzeGeolocationError(err: unknown): GeolocationErrorInfo {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return {
      kind: 'insecure',
      title: 'Koneksi Harus Menggunakan HTTPS',
      message:
        'Deteksi GPS membutuhkan koneksi HTTPS (atau localhost). Buka aplikasi lewat tautan HTTPS untuk memakai GPS.',
      steps: ['Buka aplikasi melalui alamat HTTPS yang aman lalu ketuk Isi via GPS lagi.'],
      canRetry: false,
    };
  }

  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '').toLowerCase()
      : '';
  const code =
    err && typeof err === 'object' && 'code' in err
      ? Number((err as GeolocationPositionError).code)
      : 0;

  if (msg === 'unsupported' || (typeof navigator !== 'undefined' && !navigator.geolocation)) {
    return {
      kind: 'unsupported',
      title: 'Perangkat Tidak Mendukung GPS Browser',
      message: 'Perangkat atau browser Anda tidak mendukung deteksi lokasi GPS.',
      steps: [
        'Gunakan kolom pencarian nama jalan/desa pada peta di bawah atau pilih wilayah secara manual.',
      ],
      canRetry: false,
    };
  }

  if (msg.includes('secure origin')) {
    return {
      kind: 'insecure',
      title: 'Koneksi Harus Menggunakan HTTPS',
      message: 'Deteksi GPS membutuhkan koneksi HTTPS agar izin lokasi browser dapat bekerja.',
      steps: ['Buka aplikasi lewat alamat HTTPS lalu coba deteksi GPS lagi.'],
      canRetry: false,
    };
  }

  if (code === 1) {
    return {
      kind: 'permission_denied',
      title: 'Izin Lokasi / GPS Perangkat Belum Aktif',
      message:
        'Akses lokasi GPS ditolak atau Lokasi HP sedang mati. Aktifkan Lokasi (GPS) perangkat dan izinkan akses lokasi agar alamat terisi otomatis.',
      steps: [
        'Pastikan sakelar Lokasi (GPS) di panel cepat HP Anda dalam keadaan ON / Nyala.',
        'Jika memakai aplikasi HP: buka Setelan HP → Aplikasi → Izin → Lokasi → Izinkan.',
        'Jika memakai browser: ketuk ikon gembok/setelan di bilah alamat → Izin Lokasi → Izinkan, lalu ketuk "Aktifkan & Deteksi GPS".',
      ],
      canRetry: true,
    };
  }

  if (code === 2) {
    return {
      kind: 'gps_off',
      title: 'GPS Perangkat Anda Masih Nonaktif (OFF)',
      message:
        'Lokasi GPS HP belum aktif atau tidak terbaca oleh sistem perangkat. Nyalakan sakelar Lokasi/GPS di HP Anda lalu coba lagi.',
      steps: [
        'Usap layar HP dari atas ke bawah untuk membuka Panel Cepat, lalu nyalakan ikon Lokasi / GPS.',
        'Atau buka Setelan HP → Lokasi → aktifkan Layanan Lokasi (mode Akurasi Tinggi).',
        'Setelah GPS menyala, kembali ke layar ini — atau ketuk "Aktifkan & Deteksi GPS" di bawah.',
      ],
      canRetry: true,
    };
  }

  if (code === 3) {
    return {
      kind: 'timeout',
      title: 'Sinyal GPS Belum Merespons',
      message:
        'Waktu deteksi GPS habis. Pastikan Lokasi/GPS HP sudah menyala (ON) lalu ketuk tombol di bawah untuk mencoba lagi.',
      steps: [
        'Periksa panel cepat HP dan pastikan sakelar Lokasi (GPS) sudah menyala.',
        'Jika berada di dalam ruangan tertutup, dekati jendela/area terbuka lalu ketuk "Aktifkan & Deteksi GPS".',
      ],
      canRetry: true,
    };
  }

  return {
    kind: 'unknown',
    title: 'Gagal Mendeteksi Lokasi GPS',
    message:
      'Gagal mendeteksi lokasi GPS. Pastikan Lokasi/GPS HP aktif, atau cari nama jalan/desa di peta.',
    steps: [
      'Pastikan Lokasi/GPS perangkat menyala (ON) dan izin lokasi sudah diberikan.',
      'Ketuk "Aktifkan & Deteksi GPS" untuk meminta akses lokasi ke sistem perangkat.',
    ],
    canRetry: true,
  };
}

export function describeGeolocationError(err: unknown): string {
  return analyzeGeolocationError(err).message;
}

export interface GetGpsOptions {
  fresh?: boolean;
}

export function getAccurateGpsCoordinates(
  options: GetGpsOptions = {}
): Promise<AccurateGpsPosition> {
  const { fresh = false } = options;

  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('UNSUPPORTED'));
      return;
    }

    let best: AccurateGpsPosition | null = null;
    let watchId: number | null = null;
    let refineTimer: number | null = null;
    let hardGuardTimer: number | null = null;
    let settled = false;

    const cleanup = () => {
      if (watchId !== null) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch {
          // Abaikan jika sudah dibersihkan
        }
        watchId = null;
      }
      if (refineTimer !== null) {
        window.clearTimeout(refineTimer);
        refineTimer = null;
      }
      if (hardGuardTimer !== null) {
        window.clearTimeout(hardGuardTimer);
        hardGuardTimer = null;
      }
    };

    const finish = (pos: AccurateGpsPosition) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(pos);
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    // Guard agar promise tidak pernah menggantung selamanya di WebView/browser HP
    // Beri jeda cukup bagi pengguna mengetuk dialog izin/aktivasi lokasi perangkat
    hardGuardTimer = window.setTimeout(() => {
      if (best) {
        finish(best);
      } else {
        fail({ code: 3, message: 'Timeout' });
      }
    }, fresh ? 18000 : 24000);

    const toSample = (p: GeolocationPosition): AccurateGpsPosition => ({
      lat: Number(p.coords.latitude.toFixed(6)),
      lng: Number(p.coords.longitude.toFixed(6)),
      accuracy: Math.round(p.coords.accuracy || 0),
    });

    const handleInitialSuccess = (initialPos: GeolocationPosition) => {
      if (settled) return;
      const sample = toSample(initialPos);
      best = sample;

      // Jika akurasi sudah presisi (<= 100 m), langsung pakai
      if (sample.accuracy > 0 && sample.accuracy <= 100) {
        finish(sample);
        return;
      }

      // Jika akurasi awal masih lebar (cell-tower/Wi-Fi), dengarkan GPS hingga 1.2 detik
      if (typeof navigator.geolocation.watchPosition === 'function') {
        try {
          watchId = navigator.geolocation.watchPosition(
            (nextPos) => {
              const nextSample = toSample(nextPos);
              if (
                !best ||
                (nextSample.accuracy > 0 &&
                  (best.accuracy === 0 || nextSample.accuracy < best.accuracy))
              ) {
                best = nextSample;
              }
              if (nextSample.accuracy > 0 && nextSample.accuracy <= 50) {
                finish(best);
              }
            },
            () => {
              if (best) finish(best);
            },
            { enableHighAccuracy: true, timeout: 3500, maximumAge: 0 }
          );

          refineTimer = window.setTimeout(() => {
            finish(best || sample);
          }, 1200);
        } catch {
          finish(sample);
        }
      } else {
        finish(sample);
      }
    };

    try {
      navigator.geolocation.getCurrentPosition(
        handleInitialSuccess,
        (err) => {
          if (settled) return;
          // Jika kebijakan dokumen/frame secara eksplisit melarang geolokasi, jangan buang waktu fallback browser
          if (isGeolocationBlockedByPolicy(err)) {
            fail(err);
            return;
          }
          // Selalu coba mode jaringan/perkiraan (enableHighAccuracy: false)
          // Termasuk saat err.code === 1 (Android "Perkiraan Lokasi") atau err.code === 2/3
          try {
            navigator.geolocation.getCurrentPosition(
              (fallbackPos) => {
                finish(toSample(fallbackPos));
              },
              (fallbackErr) => {
                // Pertahankan error asli (mis. code=2 GPS OFF atau code=1) jika fallback gagal
                if (err && (err.code === 1 || err.code === 2)) {
                  fail(err);
                } else {
                  fail(fallbackErr || err);
                }
              },
              {
                enableHighAccuracy: false,
                timeout: fresh ? 6000 : 9000,
                maximumAge: fresh ? 0 : 120000,
              }
            );
          } catch (fallbackThrow) {
            fail(err || fallbackThrow);
          }
        },
        {
          enableHighAccuracy: true,
          timeout: fresh ? 10000 : 12000,
          maximumAge: fresh ? 0 : 15000,
        }
      );
    } catch (syncErr) {
      fail(syncErr);
    }
  });
}

export interface NetworkLocationResult {
  lat: number;
  lng: number;
  accuracy: number;
  address: ResolvedIndonesiaAddress | null;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function detectApproximateLocationByNetwork(): Promise<NetworkLocationResult | null> {
  type BdcIpResp = BigDataCloudResponse & {
    latitude?: number;
    longitude?: number;
    countryCode?: string;
  };
  type IpWhoResp = {
    success?: boolean;
    latitude?: number;
    longitude?: number;
    region?: string;
    city?: string;
  };
  type GeoJsResp = {
    latitude?: string | number;
    longitude?: string | number;
    region?: string;
    city?: string;
  };

  const [bdc, ipwho, geojs] = await Promise.all([
    fetchJsonWithTimeout<BdcIpResp>(
      'https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=id'
    ),
    fetchJsonWithTimeout<IpWhoResp>('https://ipwho.is/'),
    fetchJsonWithTimeout<GeoJsResp>('https://get.geojs.io/v1/ip/geo.json'),
  ]);

  let lat = NaN;
  let lng = NaN;
  let regionHint = '';
  let cityHint = '';

  const isValidPair = (a: number, b: number) =>
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    Math.abs(a) <= 90 &&
    Math.abs(b) <= 180 &&
    !(a === 0 && b === 0);

  if (bdc && isValidPair(Number(bdc.latitude), Number(bdc.longitude))) {
    lat = Number(bdc.latitude);
    lng = Number(bdc.longitude);
    regionHint = bdc.principalSubdivision || '';
    cityHint = bdc.city || bdc.locality || '';
  } else if (
    ipwho &&
    ipwho.success !== false &&
    isValidPair(Number(ipwho.latitude), Number(ipwho.longitude))
  ) {
    lat = Number(ipwho.latitude);
    lng = Number(ipwho.longitude);
    regionHint = ipwho.region || '';
    cityHint = ipwho.city || '';
  } else if (geojs && isValidPair(Number(geojs.latitude), Number(geojs.longitude))) {
    lat = Number(geojs.latitude);
    lng = Number(geojs.longitude);
    regionHint = geojs.region || '';
    cityHint = geojs.city || '';
  }

  if (!isValidPair(lat, lng)) {
    return null;
  }

  const fixedLat = Number(lat.toFixed(6));
  const fixedLng = Number(lng.toFixed(6));

  let resolved: ResolvedIndonesiaAddress | null = null;
  try {
    resolved = await reverseGeocodeIndonesia(fixedLat, fixedLng);
  } catch {
    resolved = null;
  }

  if (!resolved || (!resolved.province && !resolved.regency)) {
    let matchedProvName = resolved?.province || '';
    let matchedRegName = resolved?.regency || '';
    try {
      if (!matchedProvName && regionHint) {
        const provs = await getProvinces();
        const aliasHint =
          PROVINCE_ALIASES[normalizeRegionText(regionHint)] || regionHint;
        matchedProvName = findBestRegionMatch(provs, aliasHint)?.name || regionHint;
      }
      if (!matchedRegName && cityHint) {
        const allRegs = await getAllRegencies();
        const foundReg = findBestRegionMatch(allRegs, cityHint, true);
        if (foundReg) {
          matchedRegName = foundReg.name;
          if (!matchedProvName) matchedProvName = foundReg.provinceName;
        } else {
          matchedRegName = cityHint;
        }
      }
    } catch {
      // Abaikan jika daftar wilayah belum termuat
    }

    if (matchedProvName || matchedRegName) {
      resolved = {
        province: matchedProvName,
        regency: matchedRegName,
        district: resolved?.district || '',
        village: resolved?.village || '',
        streetAddress: resolved?.streetAddress || '',
        landmarkHint: resolved?.landmarkHint || '',
      };
    }
  }

  return {
    lat: fixedLat,
    lng: fixedLng,
    accuracy: 2500,
    address: resolved,
  };
}

export interface SmartLocationResult {
  source: 'gps' | 'network';
  lat: number;
  lng: number;
  accuracy: number;
  preResolvedAddress?: ResolvedIndonesiaAddress | null;
}

export async function requestLocationSmart(options: {
  fresh?: boolean;
  allowNetworkFallback?: boolean;
} = {}): Promise<SmartLocationResult> {
  const { fresh = true, allowNetworkFallback = false } = options;
  if (allowNetworkFallback) {
    tryTriggerNativeGpsBridge();
  }

  try {
    const pos = await getAccurateGpsCoordinates({ fresh });
    return {
      source: 'gps',
      lat: pos.lat,
      lng: pos.lng,
      accuracy: pos.accuracy,
      preResolvedAddress: null,
    };
  } catch (err) {
    const policyBlocked = isGeolocationBlockedByPolicy(err);
    if (allowNetworkFallback || policyBlocked) {
      const networkLoc = await detectApproximateLocationByNetwork();
      if (networkLoc) {
        return {
          source: 'network',
          lat: networkLoc.lat,
          lng: networkLoc.lng,
          accuracy: networkLoc.accuracy,
          preResolvedAddress: networkLoc.address,
        };
      }
    }
    throw err;
  }
}

export interface ResolvedIndonesiaAddress {
  province: string;
  regency: string;
  district: string;
  village: string;
  streetAddress: string;
  landmarkHint: string;
}

const PROVINCE_ALIASES: Record<string, string> = {
  'daerah istimewa yogyakarta': 'DI Yogyakarta',
  'di yogyakarta': 'DI Yogyakarta',
  'yogyakarta': 'DI Yogyakarta',
  'special region of yogyakarta': 'DI Yogyakarta',
  'daerah khusus ibukota jakarta': 'DKI Jakarta',
  'dki jakarta': 'DKI Jakarta',
  'jakarta': 'DKI Jakarta',
  'special capital region of jakarta': 'DKI Jakarta',
  'nanggroe aceh darussalam': 'Aceh',
  'kepulauan bangka belitung': 'Kepulauan Bangka Belitung',
  'kepulauan bangka-belitung': 'Kepulauan Bangka Belitung',
  'bangka belitung islands': 'Kepulauan Bangka Belitung',
  'riau islands': 'Kepulauan Riau',
  'west java': 'Jawa Barat',
  'central java': 'Jawa Tengah',
  'east java': 'Jawa Timur',
  'north sumatra': 'Sumatera Utara',
  'west sumatra': 'Sumatera Barat',
  'south sumatra': 'Sumatera Selatan',
  'west kalimantan': 'Kalimantan Barat',
  'central kalimantan': 'Kalimantan Tengah',
  'south kalimantan': 'Kalimantan Selatan',
  'east kalimantan': 'Kalimantan Timur',
  'north kalimantan': 'Kalimantan Utara',
  'north sulawesi': 'Sulawesi Utara',
  'central sulawesi': 'Sulawesi Tengah',
  'south sulawesi': 'Sulawesi Selatan',
  'southeast sulawesi': 'Sulawesi Tenggara',
  'west sulawesi': 'Sulawesi Barat',
  'west nusa tenggara': 'Nusa Tenggara Barat',
  'east nusa tenggara': 'Nusa Tenggara Timur',
  'north maluku': 'Maluku Utara',
  'west papua': 'Papua Barat',
  'southwest papua': 'Papua Barat Daya',
  'central papua': 'Papua Tengah',
  'highland papua': 'Papua Pegunungan',
  'south papua': 'Papua Selatan',
};

interface NominatimResponse {
  name?: string;
  display_name?: string;
  address?: Record<string, string>;
}

interface PhotonResponse {
  features?: Array<{
    properties?: {
      name?: string;
      street?: string;
      locality?: string;
      district?: string;
      city?: string;
      county?: string;
      state?: string;
    };
  }>;
}

async function fetchNominatimReverse(
  lat: number,
  lng: number,
  zoom = 18
): Promise<NominatimResponse | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6500);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=${zoom}&accept-language=id&addressdetails=1`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as NominatimResponse;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

interface BigDataCloudResponse {
  principalSubdivision?: string;
  city?: string;
  locality?: string;
  localityInfo?: {
    administrative?: Array<{
      name?: string;
      adminLevel?: number;
      order?: number;
    }>;
  };
}

async function fetchBigDataCloudReverse(
  lat: number,
  lng: number
): Promise<BigDataCloudResponse | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(lng)}&localityLanguage=id`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as BigDataCloudResponse;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function fetchPhotonReverse(
  lat: number,
  lng: number
): Promise<NonNullable<PhotonResponse['features']>[number]['properties'] | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as PhotonResponse;
    return data?.features?.[0]?.properties || null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

export interface GeocodeSearchResult {
  label: string;
  lat: number;
  lng: number;
}

export async function searchIndonesiaLocations(
  query: string
): Promise<GeocodeSearchResult[]> {
  const clean = query.trim();
  if (clean.length < 3) return [];

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6000);
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
      clean
    )}&countrycodes=id&limit=5&accept-language=id`;
    const res = await fetch(nomUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const items = (await res.json()) as Array<{
        display_name?: string;
        lat?: string;
        lon?: string;
      }>;
      const mapped = (items || [])
        .map((it) => ({
          label: (it.display_name || '').trim(),
          lat: Number(it.lat),
          lng: Number(it.lon),
        }))
        .filter(
          (it) =>
            Boolean(it.label) &&
            Number.isFinite(it.lat) &&
            Number.isFinite(it.lng)
        );
      if (mapped.length > 0) return mapped;
    }
  } catch {
    // Lanjut fallback ke Photon
  } finally {
    window.clearTimeout(timeout);
  }

  const photonCtrl = new AbortController();
  const photonTimeout = window.setTimeout(() => photonCtrl.abort(), 5000);
  try {
    const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      `${clean} Indonesia`
    )}&limit=5`;
    const res = await fetch(pUrl, {
      signal: photonCtrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: {
          name?: string;
          street?: string;
          locality?: string;
          district?: string;
          city?: string;
          county?: string;
          state?: string;
        };
      }>;
    };
    return (data?.features || [])
      .map((f) => {
        const coords = f.geometry?.coordinates;
        const p = f.properties || {};
        const label = [
          p.name,
          p.street,
          p.locality,
          p.district,
          p.city || p.county,
          p.state,
        ]
          .filter(Boolean)
          .join(', ');
        return {
          label,
          lat: Number(coords?.[1]),
          lng: Number(coords?.[0]),
        };
      })
      .filter(
        (it) =>
          Boolean(it.label) &&
          Number.isFinite(it.lat) &&
          Number.isFinite(it.lng)
      );
  } catch {
    return [];
  } finally {
    window.clearTimeout(photonTimeout);
  }
}

function dedupeStrings(items: Array<string | undefined | null>): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!item) continue;
    const trimmed = item.trim();
    const norm = normalizeRegionText(trimmed);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    result.push(trimmed);
  }
  return result;
}

function extractDisplayParts(displayName?: string): string[] {
  return (displayName || '')
    .split(',')
    .map((s) => s.trim())
    .filter(
      (s) =>
        s &&
        !/^\d{5}$/.test(s) &&
        !/^r[tw]\s*\.?\s*\d+/i.test(s) &&
        s.toLowerCase() !== 'indonesia'
    );
}

async function resolveDistrictAndVillage(
  distPool: RegionItem[],
  distCandidates: string[],
  vilCandidates: string[]
): Promise<{ matchedDist?: RegionItem; matchedVil?: RegionItem }> {
  if (distPool.length === 0) return {};

  // 1. Kumpulkan semua kandidat kecamatan yang cocok dalam kabupaten ini (berurutan prioritas)
  const matchedDistricts: RegionItem[] = [];
  const seenDistIds = new Set<string>();
  for (const cand of distCandidates) {
    const found = findBestRegionMatch(distPool, cand);
    if (found && !seenDistIds.has(found.id)) {
      seenDistIds.add(found.id);
      matchedDistricts.push(found);
    }
  }

  // 2. Uji apakah kandidat kelurahan/desa benar-benar berada di dalam kecamatan kandidat
  for (const candDist of matchedDistricts) {
    const vilPool = await getVillagesByDistrict(candDist.id);
    for (const vCand of vilCandidates) {
      const foundVil = findBestRegionMatch(vilPool, vCand);
      if (foundVil) {
        return { matchedDist: candDist, matchedVil: foundVil };
      }
    }
  }

  // 3. Jika belum ada pasangan kecamatan+kelurahan yang terverifikasi,
  //    pindai seluruh kecamatan dalam kabupaten ini untuk mencocokkan kelurahan resmi
  if (vilCandidates.length > 0) {
    const remainingDistricts = distPool.filter((d) => !seenDistIds.has(d.id));
    const districtVillages = new Map<string, RegionItem[]>();
    const batchSize = 8;

    for (let i = 0; i < remainingDistricts.length; i += batchSize) {
      const batch = remainingDistricts.slice(i, i + batchSize);
      const loaded = await Promise.all(
        batch.map(async (d) => ({
          district: d,
          villages: await getVillagesByDistrict(d.id),
        }))
      );
      loaded.forEach((entry) =>
        districtVillages.set(entry.district.id, entry.villages)
      );

      // Cek tiap kandidat kelurahan sesuai urutan kepercayaan
      for (const vCand of vilCandidates) {
        for (const entry of loaded) {
          const foundVil = findBestRegionMatch(entry.villages, vCand);
          if (foundVil) {
            return { matchedDist: entry.district, matchedVil: foundVil };
          }
        }
      }
    }
  }

  // 4. Fallback ke kecamatan terbaik yang ditemukan meski desa belum tersedia
  if (matchedDistricts.length > 0) {
    return { matchedDist: matchedDistricts[0], matchedVil: undefined };
  }

  return {};
}

export async function reverseGeocodeIndonesia(
  lat: number,
  lng: number
): Promise<ResolvedIndonesiaAddress | null> {
  // Panggil Nominatim & fallback Photon/BigDataCloud secara paralel agar tidak gagal jika salah satu limit/diblokir
  const [primaryNom, bdc, photonFallback] = await Promise.all([
    fetchNominatimReverse(lat, lng, 18),
    fetchBigDataCloudReverse(lat, lng),
    fetchPhotonReverse(lat, lng),
  ]);

  if (!primaryNom && !bdc && !photonFallback) return null;

  const primary = primaryNom || {};
  const addr = primary.address || {};
  const bdcAdmins = (bdc?.localityInfo?.administrative || [])
    .slice()
    .sort((a, b) => (a.adminLevel ?? 99) - (b.adminLevel ?? 99));
  const bdcByLevel = (level: number) =>
    bdcAdmins.find((a) => a.adminLevel === level)?.name || '';
  const displayParts = extractDisplayParts(primary.display_name);

  // 1. Cocokkan Provinsi
  const provinces = await getProvinces();
  const rawState =
    addr.state ||
    addr.province ||
    addr.region ||
    bdc?.principalSubdivision ||
    bdcByLevel(4) ||
    photonFallback?.state ||
    '';
  const aliasState = PROVINCE_ALIASES[normalizeRegionText(rawState)] || rawState;
  const provCandidates = dedupeStrings([
    aliasState,
    rawState,
    bdc?.principalSubdivision,
    photonFallback?.state,
    ...displayParts,
  ]);

  let matchedProv: RegionItem | undefined;
  for (const cand of provCandidates) {
    const normalizedAlias = PROVINCE_ALIASES[normalizeRegionText(cand)] || cand;
    matchedProv = findBestRegionMatch(provinces, normalizedAlias);
    if (matchedProv) break;
  }

  // 2. Cocokkan Kabupaten / Kota
  let regPool: RegionItem[] = [];
  if (matchedProv) {
    regPool = await getRegenciesByProvince(matchedProv.id);
  }
  const regCandidates = dedupeStrings([
    addr.county,
    addr.city_district,
    addr.regency,
    addr.city,
    bdcByLevel(5),
    bdc?.city,
    photonFallback?.county,
    photonFallback?.city,
    ...displayParts,
  ]);

  let matchedReg: RegionItem | undefined;
  for (const cand of regCandidates) {
    matchedReg = findBestRegionMatch(regPool, cand, true);
    if (matchedReg) break;
  }

  if (!matchedReg) {
    const allRegs = await getAllRegencies();
    for (const cand of regCandidates) {
      const found = findBestRegionMatch(allRegs, cand, true);
      if (found) {
        matchedReg = found;
        matchedProv = { id: found.provinceId, name: found.provinceName };
        break;
      }
    }
  }

  // Token identitas wilayah atas & jalan agar tidak salah dianggap kecamatan/kelurahan
  const skipUpperNorms = new Set(
    [
      matchedProv?.name,
      rawState,
      aliasState,
      matchedReg?.name,
      matchedReg ? stripRegencyPrefix(matchedReg.name) : '',
      addr.road,
      addr.residential,
      addr.pedestrian,
      addr.footway,
      addr.house_number,
    ]
      .filter(Boolean)
      .map((s) => normalizeRegionText(s!))
  );

  // Urutkan bagian display_name dari kanan ke kiri sebelum posisi Kabupaten/Kota
  // (di Indonesia susunan OSM biasanya: Jalan, Dusun, Kelurahan/Desa, Kecamatan, Kabupaten, Provinsi)
  const regIdx = matchedReg
    ? displayParts.findIndex(
        (p) =>
          stripRegencyPrefix(p) === stripRegencyPrefix(matchedReg!.name) ||
          normalizeRegionText(p) === normalizeRegionText(matchedReg!.name)
      )
    : -1;
  const localPartsBeforeReg =
    regIdx > 0 ? displayParts.slice(0, regIdx).reverse() : [...displayParts].reverse();

  const buildCandidates = (
    primaryFields: Array<string | undefined>,
    extraParts: string[],
    excludeSet: Set<string>
  ): string[] => {
    const raw = [...primaryFields, ...extraParts].map((v) =>
      v ? stripAdminPrefix(v) : ''
    );
    return dedupeStrings(raw).filter((c) => {
      const n = normalizeRegionText(c);
      if (!n || excludeSet.has(n)) return false;
      if (/^r[tw]\s*\.?\s*\d+/i.test(n)) return false;
      return true;
    });
  };

  let distPool: RegionItem[] = [];
  if (matchedReg) {
    distPool = await getDistrictsByRegency(matchedReg.id);
  }

  let distCandidates = buildCandidates(
    [
      addr.municipality,
      addr.subdistrict,
      addr.town,
      addr.city_district,
      addr.district,
      bdcByLevel(6),
      photonFallback?.district,
    ],
    localPartsBeforeReg,
    skipUpperNorms
  );

  let vilCandidates = buildCandidates(
    [
      addr.village,
      addr.suburb,
      addr.quarter,
      addr.neighbourhood,
      addr.hamlet,
      bdcByLevel(7),
      bdcByLevel(8),
      bdc?.locality,
      photonFallback?.locality,
    ],
    localPartsBeforeReg,
    skipUpperNorms
  );

  let { matchedDist, matchedVil } = await resolveDistrictAndVillage(
    distPool,
    distCandidates,
    vilCandidates
  );

  // 3. Jika Kecamatan atau Kelurahan belum terverifikasi 100%, ambil data tambahan
  //    dari level poligon administratif Nominatim (zoom=14)
  if (distPool.length > 0 && (!matchedDist || !matchedVil)) {
    const adminNom = await fetchNominatimReverse(lat, lng, 14);
    const photonProps = photonFallback;

    const extraAddr = adminNom?.address || {};
    const extraDisplayParts = extractDisplayParts(adminNom?.display_name);
    const extraBeforeReg =
      matchedReg && extraDisplayParts.length > 0
        ? (() => {
            const idx = extraDisplayParts.findIndex(
              (p) =>
                stripRegencyPrefix(p) === stripRegencyPrefix(matchedReg!.name)
            );
            return idx > 0
              ? extraDisplayParts.slice(0, idx).reverse()
              : [...extraDisplayParts].reverse();
          })()
        : [...extraDisplayParts].reverse();

    distCandidates = buildCandidates(
      [
        ...distCandidates,
        extraAddr.municipality,
        extraAddr.subdistrict,
        extraAddr.town,
        extraAddr.city_district,
        extraAddr.district,
        photonProps?.district,
        photonProps?.locality,
      ],
      extraBeforeReg,
      skipUpperNorms
    );

    vilCandidates = buildCandidates(
      [
        ...vilCandidates,
        extraAddr.village,
        extraAddr.suburb,
        extraAddr.quarter,
        extraAddr.neighbourhood,
        photonProps?.district,
        photonProps?.locality,
        photonProps?.name,
      ],
      extraBeforeReg,
      skipUpperNorms
    );

    const retried = await resolveDistrictAndVillage(
      distPool,
      distCandidates,
      vilCandidates
    );
    if (retried.matchedDist && (!matchedDist || retried.matchedVil)) {
      matchedDist = retried.matchedDist;
    }
    if (retried.matchedVil) {
      matchedVil = retried.matchedVil;
    }
  }

  const province = matchedProv?.name || aliasState || '';
  const regency =
    matchedReg?.name ||
    addr.county ||
    bdcByLevel(5) ||
    photonFallback?.county ||
    (addr.city && normalizeRegionText(addr.city) !== normalizeRegionText(rawState)
      ? addr.city
      : '') ||
    addr.city_district ||
    bdc?.city ||
    '';
  const district =
    matchedDist?.name ||
    stripAdminPrefix(
      addr.municipality ||
        addr.subdistrict ||
        addr.town ||
        addr.district ||
        bdcByLevel(6) ||
        photonFallback?.district ||
        ''
    ) ||
    '';
  const village =
    matchedVil?.name ||
    stripAdminPrefix(
      addr.village ||
        addr.suburb ||
        addr.quarter ||
        bdcByLevel(7) ||
        bdc?.locality ||
        photonFallback?.locality ||
        ''
    ) ||
    '';

  // 4. Susun Nama Jalan / Dusun / Perumahan tanpa duplikasi wilayah & tanpa RT/RW
  const adminNorms = new Set(
    [province, regency, district, village]
      .filter(Boolean)
      .map((s) => normalizeRegionText(stripRegencyPrefix(s)))
  );

  const streetParts: string[] = [];
  const seenStreet = new Set<string>();
  for (const candidate of [
    addr.road,
    addr.residential,
    addr.pedestrian,
    addr.footway,
    addr.hamlet,
    addr.neighbourhood,
    photonFallback?.street,
    photonFallback?.name,
  ]) {
    if (!candidate) continue;
    const trimmed = candidate.trim();
    const norm = normalizeRegionText(trimmed);
    if (
      !norm ||
      seenStreet.has(norm) ||
      adminNorms.has(norm) ||
      /^r[tw]\s*\.?\s*\d+/i.test(norm)
    ) {
      continue;
    }
    seenStreet.add(norm);
    streetParts.push(trimmed);
  }

  let streetAddress = streetParts.join(', ');
  if (!streetAddress) {
    if (primary.name && !adminNorms.has(normalizeRegionText(primary.name))) {
      streetAddress = primary.name.trim();
    } else if (village) {
      streetAddress = `Wilayah ${village}`;
    } else if (district) {
      streetAddress = `Wilayah ${district}`;
    }
  }

  const poiName = (primary.name || photonFallback?.name || '').trim();
  const landmarkHint =
    poiName &&
    !adminNorms.has(normalizeRegionText(poiName)) &&
    normalizeRegionText(poiName) !== normalizeRegionText(streetAddress)
      ? `Dekat ${poiName}`
      : '';

  return {
    province,
    regency,
    district,
    village,
    streetAddress,
    landmarkHint,
  };
}
