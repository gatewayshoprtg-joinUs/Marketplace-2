import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const SUPABASE_CONFIG_ERROR_MESSAGE =
  'Konfigurasi Supabase belum lengkap. Pastikan variabel lingkungan VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY telah diatur.';

const realClient: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

function createUnconfiguredClientProxy(): SupabaseClient {
  return new Proxy({} as SupabaseClient, {
    get(_target, prop) {
      if (prop === 'then') return undefined;
      throw new Error(SUPABASE_CONFIG_ERROR_MESSAGE);
    },
  });
}

export const supabase: SupabaseClient =
  realClient ?? createUnconfiguredClientProxy();

export function getSupabaseClient(): SupabaseClient {
  if (!realClient) {
    throw new Error(SUPABASE_CONFIG_ERROR_MESSAGE);
  }
  return realClient;
}

/**
 * Menerjemahkan error Supabase / RLS / Auth ke bahasa Indonesia yang ramah.
 * Untuk error bisnis dari RPC (seperti stok tidak cukup), gunakan preserveBusinessMessage = true
 * agar pesan asli server ditampilkan apa adanya.
 */
export function translateSupabaseError(
  error: unknown,
  options?: { preserveBusinessMessage?: boolean; fallback?: string }
): string {
  const fallback =
    options?.fallback ||
    'Terjadi gangguan saat memproses permintaan. Coba beberapa saat lagi.';

  if (!error) return fallback;

  const errObj =
    typeof error === 'object' && error !== null
      ? (error as {
          code?: string;
          message?: string;
          details?: string;
          hint?: string;
        })
      : null;

  const rawMsg =
    errObj?.message ||
    (error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : '');
  const lower = rawMsg.toLowerCase();
  const code = (errObj?.code || '').toUpperCase();

  // Tangani RLS permission denied secara ramah
  if (
    code === '42501' ||
    lower.includes('permission denied') ||
    lower.includes('row-level security') ||
    lower.includes('violates row-level security policy') ||
    lower.includes('insufficient privilege')
  ) {
    return 'Akses ditolak: Anda tidak memiliki izin untuk melakukan tindakan atau melihat data ini.';
  }

  // Untuk RPC create_order / cancel_order: tampilkan pesan bisnis server apa adanya
  if (options?.preserveBusinessMessage && rawMsg.trim()) {
    return rawMsg.trim();
  }

  if (lower.includes('jwt expired') || lower.includes('invalid jwt')) {
    return 'Sesi masuk Anda telah berakhir. Silakan masuk kembali.';
  }
  if (
    lower.includes('not authenticated') ||
    lower.includes('auth session missing')
  ) {
    return 'Silakan masuk terlebih dahulu untuk melanjutkan.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.';
  }
  if (
    lower.includes('token has expired') ||
    lower.includes('otp_expired') ||
    (lower.includes('expired') && lower.includes('otp'))
  ) {
    return 'Kode verifikasi sudah kedaluwarsa. Silakan minta kode baru.';
  }
  if (
    lower.includes('invalid otp') ||
    (lower.includes('token') && lower.includes('invalid'))
  ) {
    return 'Kode OTP tidak valid. Periksa kembali 6 digit kode dari email Anda.';
  }
  if (
    lower.includes('invalid email') ||
    lower.includes('unable to validate email')
  ) {
    return 'Format alamat email tidak valid.';
  }
  if (lower.includes('foreign key') || code === '23503') {
    return 'Data masih terhubung dengan catatan lain dan tidak dapat diubah atau dihapus.';
  }
  if (lower.includes('duplicate key') || code === '23505') {
    return 'Data yang sama sudah tercatat sebelumnya.';
  }
  if (
    lower.includes('access_denied') ||
    lower.includes('user cancelled') ||
    lower.includes('user denied')
  ) {
    return 'Login dengan Google dibatalkan. Silakan coba kembali jika ingin masuk.';
  }
  if (lower.includes('signup_disabled') || lower.includes('signups not allowed')) {
    return 'Pendaftaran akun baru sedang dinonaktifkan.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email Anda belum terverifikasi. Masukkan kode OTP dari kotak masuk email Anda.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Koneksi ke server terputus. Periksa jaringan internet Anda lalu coba lagi.';
  }

  return rawMsg.trim() || fallback;
}
