import imageCompression, {
  Options as CompressionOptions,
} from 'browser-image-compression';

export const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB untuk kamera HP modern
const DEFAULT_PRODUCT_MAX_DIMENSION = 720;
const DEFAULT_PRODUCT_TARGET_KB = 70;
const DEFAULT_PRODUCT_HARD_MAX_KB = 95;
const OVERSIZED_DATA_URL_THRESHOLD_CHARS = 125_000; // ~92 KB binary

export interface CompressedImageResult {
  dataUrl: string;
  mimeType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  width: number;
  height: number;
  savedPercent: number;
}

export interface CompressProductImageOptions {
  maxDimension?: number;
  targetMaxKB?: number;
  hardMaxKB?: number;
  initialQuality?: number;
  maxRawBytes?: number;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1).replace('.', ',')} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}

function getPreferredOutputMime(): 'image/webp' | 'image/jpeg' {
  if (typeof document === 'undefined') return 'image/jpeg';
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const url = probe.toDataURL('image/webp', 0.8);
    return url.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  } catch {
    return 'image/jpeg';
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
    return await imageCompression(file, {
      ...opts,
      useWebWorker: false,
    });
  }
}

function measureImageDimensions(
  src: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0,
      });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = src;
  });
}

function canvasFallbackCompress(
  file: File,
  maxDimension: number,
  quality: number,
  mimeType: 'image/webp' | 'image/jpeg'
): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Format gambar tidak valid.'));
    };
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.max(1, Math.round((height * maxDimension) / width));
          width = maxDimension;
        } else {
          width = Math.max(1, Math.round((width * maxDimension) / height));
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas tidak tersedia.'));
        return;
      }
      if (mimeType === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL(mimeType, quality));
    };
    img.src = objectUrl;
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((b64.length * 3) / 4);
}

/**
 * Kompres foto produk unggahan penjual agar ringan saat pembeli scroll beranda di ponsel:
 * - Format WebP otomatis (fallback JPEG bila browser lama)
 * - Resolusi maksimal 720px (cukup tajam untuk kartu 4:3 & layar detail)
 * - Target ukuran <= 70 KB (batas keras <= 95 KB) dengan kompresi adaptif
 * - Metadata EXIF dihapus otomatis untuk menghemat ukuran & privasi
 */
export async function compressProductImage(
  file: File,
  options: CompressProductImageOptions = {}
): Promise<CompressedImageResult> {
  const maxRawBytes = options.maxRawBytes ?? MAX_RAW_IMAGE_BYTES;
  const maxDimension = options.maxDimension ?? DEFAULT_PRODUCT_MAX_DIMENSION;
  const targetMaxKB = options.targetMaxKB ?? DEFAULT_PRODUCT_TARGET_KB;
  const hardMaxKB = options.hardMaxKB ?? DEFAULT_PRODUCT_HARD_MAX_KB;
  const initialQuality = options.initialQuality ?? 0.78;

  if (file.size <= 0) {
    throw new Error('File gambar kosong atau rusak.');
  }
  if (file.size > maxRawBytes) {
    const maxMb = Math.round((maxRawBytes / (1024 * 1024)) * 10) / 10;
    throw new Error(`Ukuran foto mentah maksimal ${maxMb} MB.`);
  }

  const outputMime = getPreferredOutputMime();

  try {
    // Tahap 1: WebP ringan max 720px, target <= 70 KB
    let compressed = await runBrowserCompression(file, {
      maxSizeMB: targetMaxKB / 1024,
      maxWidthOrHeight: maxDimension,
      initialQuality,
      fileType: outputMime,
      preserveExif: false,
      maxIteration: 12,
    });

    // Tahap 2 (pengaman): jika foto sangat detail masih > 95 KB, tekan ulang ke ~55 KB / 600px
    if (compressed.size > hardMaxKB * 1024) {
      compressed = await runBrowserCompression(compressed, {
        maxSizeMB: Math.min(55, targetMaxKB) / 1024,
        maxWidthOrHeight: Math.min(maxDimension, 600),
        initialQuality: 0.68,
        fileType: outputMime,
        preserveExif: false,
        maxIteration: 12,
      });
    }

    const dataUrl = await imageCompression.getDataUrlFromFile(compressed);
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      throw new Error('Hasil kompresi gambar tidak valid.');
    }

    const dims = await measureImageDimensions(dataUrl);
    const finalBytes = compressed.size || estimateBase64Bytes(dataUrl);
    const savedPercent =
      file.size > 0
        ? Math.max(0, Math.round((1 - finalBytes / file.size) * 100))
        : 0;

    return {
      dataUrl,
      mimeType: compressed.type || outputMime,
      originalSizeBytes: file.size,
      compressedSizeBytes: finalBytes,
      width: dims.width,
      height: dims.height,
      savedPercent,
    };
  } catch {
    // Fallback Canvas langsung bila library web-worker gagal di browser tertentu
    const fallbackDataUrl = await canvasFallbackCompress(
      file,
      maxDimension,
      0.72,
      outputMime
    );
    const dims = await measureImageDimensions(fallbackDataUrl);
    const finalBytes = estimateBase64Bytes(fallbackDataUrl);
    const savedPercent =
      file.size > 0
        ? Math.max(0, Math.round((1 - finalBytes / file.size) * 100))
        : 0;
    return {
      dataUrl: fallbackDataUrl,
      mimeType: outputMime,
      originalSizeBytes: file.size,
      compressedSizeBytes: finalBytes,
      width: dims.width,
      height: dims.height,
      savedPercent,
    };
  }
}

/**
 * Helper kompatibel mundur untuk mengompresi file gambar ke Data URL ringkas.
 */
export async function compressImageFile(
  file: File,
  maxDimension = DEFAULT_PRODUCT_MAX_DIMENSION,
  quality = 0.78
): Promise<string> {
  const result = await compressProductImage(file, {
    maxDimension,
    initialQuality: quality,
    targetMaxKB: maxDimension <= 450 ? 45 : DEFAULT_PRODUCT_TARGET_KB,
    hardMaxKB: maxDimension <= 450 ? 65 : DEFAULT_PRODUCT_HARD_MAX_KB,
  });
  return result.dataUrl;
}

/**
 * Pengaman otomatis sebelum menyimpan ke katalog: jika image_url berupa
 * Data URL berukuran besar (misal salinan base64 atau foto lama belum terkompres),
 * kompres ulang otomatis ke WebP ringan. URL eksternal (https://...) dilewatkan apa adanya.
 */
export async function compressDataUrlIfOversized(
  imageUrl: string,
  maxChars = OVERSIZED_DATA_URL_THRESHOLD_CHARS
): Promise<string> {
  const trimmed = (imageUrl || '').trim();
  if (!trimmed || !trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  const alreadyWebP = trimmed.startsWith('data:image/webp');
  if (alreadyWebP && trimmed.length <= maxChars) {
    return trimmed;
  }
  if (trimmed.length <= maxChars * 0.75) {
    return trimmed;
  }

  try {
    const res = await fetch(trimmed);
    const blob = await res.blob();
    const ext = blob.type.split('/')[1] || 'jpg';
    const file = new File([blob], `product.${ext}`, {
      type: blob.type || 'image/jpeg',
    });
    const compressed = await compressProductImage(file);
    return compressed.dataUrl.length < trimmed.length
      ? compressed.dataUrl
      : trimmed;
  } catch {
    return trimmed;
  }
}
