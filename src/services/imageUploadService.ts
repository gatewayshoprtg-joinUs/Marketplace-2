import imageCompression, { Options as CompressionOptions } from 'browser-image-compression';

export type ImageUploadErrorCode =
  | 'INVALID_FILE'
  | 'FILE_TOO_LARGE'
  | 'COMPRESSION_FAILED'
  | 'STORAGE_NEARLY_FULL'
  | 'STORAGE_QUOTA_EXCEEDED';

export class ImageUploadError extends Error {
  code: ImageUploadErrorCode;

  constructor(code: ImageUploadErrorCode, message: string) {
    super(message);
    this.name = 'ImageUploadError';
    this.code = code;
  }
}

export interface UploadedReviewImageResult {
  /** Base64 Data URL pada mode demo (localStorage), atau HTTPS CDN URL saat memakai Cloudinary / R2 */
  url: string;
  mimeType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  provider: 'local-storage-demo' | 'cloudinary' | 'cloudflare-r2';
}

export interface UploadReviewImageOptions {
  /** Batas maksimal file mentah sebelum kompresi (default: 15 MB untuk foto kamera HP) */
  maxRawFileSizeBytes?: number;
  /** Target ukuran maksimal hasil kompresi dalam KB (default: 110 KB, rentang 80-120 KB) */
  targetMaxKB?: number;
  /** Batas keras maksimal ukuran hasil kompresi dalam KB (default: 120 KB) */
  hardMaxKB?: number;
  /** Resolusi sisi terpanjang maksimal dalam px (default: 1080px, rasio aspek asli dipertahankan) */
  maxDimension?: number;
  /** Kualitas awal kompresi 0..1 (default: 0.80) */
  initialQuality?: number;
  /** Total panjang string Base64 foto lain yang sudah antre di form ulasan saat ini */
  existingPendingBytes?: number;
  /** Callback progres kompresi 0..100 */
  onProgress?: (percent: number) => void;
}

export interface LocalStorageUsageInfo {
  available: boolean;
  usedChars: number;
  safeLimitChars: number;
  remainingChars: number;
  usageRatio: number;
}

// Batas aman penyimpanan localStorage browser (~5 MB = 5.242.880 karakter; sisakan ruang aman ~4,5 MB)
const SAFE_LOCAL_STORAGE_LIMIT_CHARS = 4_500_000;
const SAFETY_HEADROOM_CHARS = 120_000;
const QUOTA_PROBE_KEY = '__pasar_lokal_storage_probe__';
const ALLOWED_IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;

export function isQuotaExceededError(err: unknown): boolean {
  if (!(err instanceof DOMException) && !(err instanceof Error)) return false;
  const domErr = err as DOMException;
  return (
    domErr.name === 'QuotaExceededError' ||
    domErr.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    domErr.code === 22 ||
    domErr.code === 1014
  );
}

export function getLocalStorageUsageInfo(): LocalStorageUsageInfo {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      available: false,
      usedChars: 0,
      safeLimitChars: SAFE_LOCAL_STORAGE_LIMIT_CHARS,
      remainingChars: 0,
      usageRatio: 1,
    };
  }

  try {
    let usedChars = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || k === QUOTA_PROBE_KEY) continue;
      const v = window.localStorage.getItem(k) || '';
      usedChars += k.length + v.length;
    }
    const remainingChars = Math.max(0, SAFE_LOCAL_STORAGE_LIMIT_CHARS - usedChars);
    return {
      available: true,
      usedChars,
      safeLimitChars: SAFE_LOCAL_STORAGE_LIMIT_CHARS,
      remainingChars,
      usageRatio: Math.min(1, usedChars / SAFE_LOCAL_STORAGE_LIMIT_CHARS),
    };
  } catch {
    return {
      available: false,
      usedChars: 0,
      safeLimitChars: SAFE_LOCAL_STORAGE_LIMIT_CHARS,
      remainingChars: 0,
      usageRatio: 1,
    };
  }
}

/**
 * Validasi pra-simpan agar aplikasi tidak crash ketika kuota localStorage hampir penuh.
 * Melakukan pengecekan rasio kapasitas sekaligus probe tulis-hapus cepat ke browser storage.
 */
export function assertLocalStorageCapacity(
  incomingChars: number,
  pendingDraftChars = 0
): void {
  const usage = getLocalStorageUsageInfo();
  if (!usage.available) {
    throw new ImageUploadError(
      'STORAGE_QUOTA_EXCEEDED',
      'Penyimpanan lokal browser tidak tersedia atau diblokir oleh pengaturan privasi.'
    );
  }

  const totalNeeded = incomingChars + pendingDraftChars + SAFETY_HEADROOM_CHARS;
  if (usage.usedChars + totalNeeded > usage.safeLimitChars) {
    throw new ImageUploadError(
      'STORAGE_NEARLY_FULL',
      'Kapasitas penyimpanan lokal (localStorage) hampir penuh. Kurangi jumlah foto ulasan atau hapus data lama agar aplikasi tetap lancar.'
    );
  }

  // Probe aktual ke localStorage untuk memastikan kuota fisik browser masih mencukupi
  try {
    const probeLen = Math.max(1024, incomingChars + pendingDraftChars);
    window.localStorage.setItem(QUOTA_PROBE_KEY, '0'.repeat(probeLen));
  } catch (err) {
    if (isQuotaExceededError(err)) {
      throw new ImageUploadError(
        'STORAGE_QUOTA_EXCEEDED',
        'Memori penyimpanan browser sudah penuh (QuotaExceeded). Hapus sebagian foto atau kirim ulasan tanpa foto tambahan.'
      );
    }
    throw new ImageUploadError(
      'STORAGE_QUOTA_EXCEEDED',
      'Gagal mengakses penyimpanan lokal browser.'
    );
  } finally {
    try {
      window.localStorage.removeItem(QUOTA_PROBE_KEY);
    } catch {
      // Abaikan kegagalan cleanup probe
    }
  }
}

function validateImageFile(file: File, maxRawBytes: number): void {
  const isImageMime = file.type.startsWith('image/');
  const hasImageExt = ALLOWED_IMAGE_EXTENSIONS.test(file.name || '');
  if (!isImageMime && !hasImageExt) {
    throw new ImageUploadError(
      'INVALID_FILE',
      'Format file tidak didukung. Pilih foto berformat JPG, PNG, atau WebP.'
    );
  }
  if (file.size <= 0) {
    throw new ImageUploadError('INVALID_FILE', 'File gambar kosong atau rusak.');
  }
  if (file.size > maxRawBytes) {
    const maxMb = Math.round((maxRawBytes / (1024 * 1024)) * 10) / 10;
    throw new ImageUploadError(
      'FILE_TOO_LARGE',
      `Ukuran file terlalu besar. Maksimal ukuran foto mentah adalah ${maxMb} MB.`
    );
  }
}

async function runBrowserCompression(
  file: File,
  opts: CompressionOptions
): Promise<File> {
  try {
    return await imageCompression(file, {
      ...opts,
      useWebWorker: true,
    });
  } catch {
    // Fallback otomatis ke main-thread jika Web Worker terblokir kebijakan CSP/offline
    return await imageCompression(file, {
      ...opts,
      useWebWorker: false,
    });
  }
}

/**
 * Kompresi gambar di browser menggunakan `browser-image-compression`:
 * - Target ukuran 80 KB - 120 KB (WebP)
 * - Resolusi maksimal 1080px dengan rasio aspek asli tetap terjaga
 * - Kualitas awal 0.80 & format output WebP (image/webp)
 */
export async function compressImageToWebPBase64(
  file: File,
  options: UploadReviewImageOptions = {}
): Promise<{
  dataUrl: string;
  compressedFile: File;
  originalSizeBytes: number;
  compressedSizeBytes: number;
}> {
  const maxRawBytes = options.maxRawFileSizeBytes ?? 15 * 1024 * 1024;
  const targetMaxKB = options.targetMaxKB ?? 110;
  const hardMaxKB = options.hardMaxKB ?? 120;
  const maxDimension = options.maxDimension ?? 1080;
  const initialQuality = options.initialQuality ?? 0.8;

  validateImageFile(file, maxRawBytes);

  try {
    // Tahap 1: Kompres sesuai konfigurasi utama (<= 110 KB, max 1080px, kualitas 0.80, WebP)
    let compressed = await runBrowserCompression(file, {
      maxSizeMB: targetMaxKB / 1024,
      maxWidthOrHeight: maxDimension,
      initialQuality,
      fileType: 'image/webp',
      preserveExif: false,
      maxIteration: 12,
      onProgress: options.onProgress,
    });

    // Tahap 2 (pengaman): Jika foto kamera sangat detail masih > 120 KB, tekan ke target ~90 KB
    if (compressed.size > hardMaxKB * 1024) {
      compressed = await runBrowserCompression(compressed, {
        maxSizeMB: 90 / 1024,
        maxWidthOrHeight: Math.min(maxDimension, 960),
        initialQuality: 0.72,
        fileType: 'image/webp',
        preserveExif: false,
        maxIteration: 12,
      });
    }

    const dataUrl = await imageCompression.getDataUrlFromFile(compressed);
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      throw new Error('Hasil konversi Base64 gambar tidak valid.');
    }

    return {
      dataUrl,
      compressedFile: compressed,
      originalSizeBytes: file.size,
      compressedSizeBytes: compressed.size,
    };
  } catch (err) {
    if (err instanceof ImageUploadError) throw err;
    throw new ImageUploadError(
      'COMPRESSION_FAILED',
      'Gagal mengompresi foto di browser. Pastikan file berupa gambar yang valid.'
    );
  }
}

/**
 * Provider saat ini: Mode Demo (kompres WebP -> Base64 Data URL + validasi kuota localStorage).
 */
async function uploadToLocalStorageDemo(
  file: File,
  options: UploadReviewImageOptions
): Promise<UploadedReviewImageResult> {
  const { dataUrl, compressedFile, originalSizeBytes, compressedSizeBytes } =
    await compressImageToWebPBase64(file, options);

  // Pastikan Base64 Data URL muat dengan aman di localStorage tanpa memicu crash
  assertLocalStorageCapacity(dataUrl.length, options.existingPendingBytes ?? 0);

  return {
    url: dataUrl,
    mimeType: compressedFile.type || 'image/webp',
    originalSizeBytes,
    compressedSizeBytes,
    provider: 'local-storage-demo',
  };
}

/*
 * Panduan migrasi produksi ke Cloudinary / Cloudflare R2 (tanpa mengubah kode UI):
 *
 * async function uploadToCloudObjectStorage(
 *   compressedFile: File
 * ): Promise<UploadedReviewImageResult> {
 *   const formData = new FormData();
 *   formData.append('file', compressedFile, `review-${Date.now()}.webp`);
 *   // Contoh Cloudinary unsigned preset atau endpoint presigned URL Cloudflare R2:
 *   const res = await fetch('https://api.example.com/api/uploads/review-image', {
 *     method: 'POST',
 *     body: formData,
 *   });
 *   const json = await res.json();
 *   return {
 *     url: json.secure_url,
 *     mimeType: 'image/webp',
 *     originalSizeBytes: compressedFile.size,
 *     compressedSizeBytes: compressedFile.size,
 *     provider: 'cloudflare-r2',
 *   };
 * }
 */

/**
 * Entry point modular upload foto ulasan.
 * Komponen UI hanya memanggil fungsi ini sehingga perpindahan dari localStorage ke
 * Cloudflare R2 / Cloudinary di masa depan cukup dilakukan di file ini.
 */
export async function uploadReviewImage(
  file: File,
  options: UploadReviewImageOptions = {}
): Promise<UploadedReviewImageResult> {
  return uploadToLocalStorageDemo(file, options);
}
