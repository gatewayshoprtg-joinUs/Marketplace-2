import imageCompression, { Options as CompressionOptions } from 'browser-image-compression';
import { registerTempImagePreview, resolveImageUrl } from '../config/storeConfig';

export type ImageUploadErrorCode =
  | 'INVALID_FILE'
  | 'FILE_TOO_LARGE'
  | 'COMPRESSION_FAILED';

export class ImageUploadError extends Error {
  code: ImageUploadErrorCode;

  constructor(code: ImageUploadErrorCode, message: string) {
    super(message);
    this.name = 'ImageUploadError';
    this.code = code;
  }
}

export interface UploadImageOptions {
  /** Batas maksimal file mentah sebelum kompresi (default: 15 MB) */
  maxRawFileSizeBytes?: number;
  /** Target ukuran maksimal hasil kompresi dalam KB (default: 260 KB) */
  targetMaxKB?: number;
  /** Batas keras maksimal ukuran hasil kompresi dalam KB (maks 300 KB) */
  hardMaxKB?: number;
  /** Resolusi sisi terpanjang maksimal dalam px (default: 1200px) */
  maxDimension?: number;
  /** Kualitas awal kompresi 0..1 (default: 0.82) */
  initialQuality?: number;
  /** Prefix folder path relatif (default: 'uploads') */
  folder?: string;
  /** Callback progres kompresi 0..100 */
  onProgress?: (percent: number) => void;
}

export interface UploadedImageDetail {
  /** Path relatif saja untuk disimpan di database Supabase (`image_paths`), misal `uploads/173...-abcd.webp` */
  path: string;
  /** URL pratinjau utuh hasil resolve (blob lokal sementara atau IMAGE_BASE_URL + path) */
  url: string;
  mimeType: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
}

const MAX_HARD_LIMIT_KB = 300;
const DEFAULT_TARGET_KB = 260;
const ALLOWED_IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;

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
    return await imageCompression(file, {
      ...opts,
      useWebWorker: false,
    });
  }
}

async function canvasFallbackCompressFile(
  file: File,
  maxDimension: number,
  quality: number,
  mimeType: 'image/webp' | 'image/jpeg'
): Promise<File> {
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
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Gagal mengompresi gambar.'));
            return;
          }
          const ext = mimeType === 'image/webp' ? 'webp' : 'jpg';
          resolve(new File([blob], `compressed.${ext}`, { type: mimeType }));
        },
        mimeType,
        quality
      );
    };
    img.src = objectUrl;
  });
}

/**
 * Mengompresi foto pada perangkat pengguna maksimal 300 KB.
 */
export async function compressImageMax300KB(
  file: File,
  options: UploadImageOptions = {}
): Promise<File> {
  const maxRawBytes = options.maxRawFileSizeBytes ?? 15 * 1024 * 1024;
  const hardMaxKB = Math.min(MAX_HARD_LIMIT_KB, options.hardMaxKB ?? MAX_HARD_LIMIT_KB);
  const targetMaxKB = Math.min(hardMaxKB, options.targetMaxKB ?? DEFAULT_TARGET_KB);
  const maxDimension = options.maxDimension ?? 1200;
  const initialQuality = options.initialQuality ?? 0.82;
  const outputMime = getPreferredOutputMime();

  validateImageFile(file, maxRawBytes);

  try {
    let compressed = await runBrowserCompression(file, {
      maxSizeMB: targetMaxKB / 1024,
      maxWidthOrHeight: maxDimension,
      initialQuality,
      fileType: outputMime,
      preserveExif: false,
      maxIteration: 12,
      onProgress: options.onProgress,
    });

    // Pastikan tidak pernah melebihi batas keras 300 KB
    if (compressed.size > hardMaxKB * 1024) {
      compressed = await runBrowserCompression(compressed, {
        maxSizeMB: Math.min(220, hardMaxKB - 20) / 1024,
        maxWidthOrHeight: Math.min(maxDimension, 960),
        initialQuality: 0.72,
        fileType: outputMime,
        preserveExif: false,
        maxIteration: 12,
      });
    }

    if (compressed.size > MAX_HARD_LIMIT_KB * 1024) {
      compressed = await canvasFallbackCompressFile(compressed, 800, 0.65, outputMime);
    }

    if (compressed.size > MAX_HARD_LIMIT_KB * 1024) {
      throw new ImageUploadError(
        'COMPRESSION_FAILED',
        'Ukuran foto masih di atas 300 KB setelah kompresi. Coba pilih foto lain yang lebih ringan.'
      );
    }

    return compressed;
  } catch (err) {
    if (err instanceof ImageUploadError) throw err;
    try {
      const fallback = await canvasFallbackCompressFile(
        file,
        Math.min(maxDimension, 960),
        0.7,
        outputMime
      );
      if (fallback.size <= MAX_HARD_LIMIT_KB * 1024) {
        return fallback;
      }
    } catch {
      // Lanjut lempar error kompresi
    }
    throw new ImageUploadError(
      'COMPRESSION_FAILED',
      'Gagal mengompresi foto di perangkat. Pastikan file berupa gambar yang valid.'
    );
  }
}

/**
 * Mengompresi foto di perangkat ke maksimal 300 KB lalu mengembalikan PATH relatif sementara
 * (pengunggahan nyata ke Cloudflare R2 akan dihubungkan kemudian).
 */
export async function uploadImage(
  file: File,
  options: UploadImageOptions = {}
): Promise<string> {
  const detail = await uploadImageDetailed(file, options);
  return detail.path;
}

export async function uploadImageDetailed(
  file: File,
  options: UploadImageOptions = {}
): Promise<UploadedImageDetail> {
  const compressedFile = await compressImageMax300KB(file, options);
  const ext = compressedFile.type === 'image/webp' ? 'webp' : 'jpg';
  const cleanFolder = (options.folder || 'uploads').replace(/^\/+|\/+$/g, '');
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const relativePath = `${cleanFolder}/${Date.now()}-${randomSuffix}.${ext}`;

  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(compressedFile);
    registerTempImagePreview(relativePath, objectUrl);
  }

  return {
    path: relativePath,
    url: resolveImageUrl(relativePath),
    mimeType: compressedFile.type || 'image/webp',
    originalSizeBytes: file.size,
    compressedSizeBytes: compressedFile.size,
  };
}

/**
 * Wrapper khusus upload foto ulasan (mengembalikan relative path + preview url).
 */
export async function uploadReviewImage(
  file: File,
  options: UploadImageOptions = {}
): Promise<UploadedImageDetail> {
  return uploadImageDetailed(file, {
    maxDimension: 1080,
    targetMaxKB: 220,
    hardMaxKB: 300,
    folder: 'reviews',
    ...options,
  });
}
