import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { PublicStoreConfig } from '../types/marketplace';
import { isSupabaseConfigured, supabase, translateSupabaseError } from '../lib/supabase';
import { mockSignIn } from '../lib/mockStore';
import { StoreLogo } from '../components/StoreLogo';

interface LoginPageProps {
  storeConfig: PublicStoreConfig;
  redirectedFromCheckout?: boolean;
  onBack?: () => void;
  backLabel?: string;
  onLoginSuccess: () => Promise<void>;
}

type LoginStep = 'email' | 'otp';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SECONDS = 60;

const GoogleIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const LoginPage: React.FC<LoginPageProps> = ({
  storeConfig,
  redirectedFromCheckout = false,
  onBack,
  backLabel = 'Kembali ke Toko',
  onLoginSuccess,
}) => {
  const accent = storeConfig.primary_color || '#356B65';

  const [step, setStep] = useState<LoginStep>('email');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleGoogleLogin = async () => {
    if (googleLoading || loading) return;
    setErrorMsg(null);
    setInfoMsg(null);

    if (!isSupabaseConfigured) {
      setGoogleLoading(true);
      try {
        mockSignIn('pembeli@pasarlokal.id', 'Pembeli Lokal');
        await onLoginSuccess();
      } finally {
        setGoogleLoading(false);
      }
      return;
    }

    setGoogleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) {
        setErrorMsg(
          translateSupabaseError(error, {
            fallback: 'Gagal memulai login dengan Google. Silakan coba lagi.',
          })
        );
      }
    } catch (err) {
      setErrorMsg(
        translateSupabaseError(err, {
          fallback: 'Terjadi kesalahan saat menghubungkan ke Google.',
        })
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || googleLoading) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setErrorMsg('Masukkan alamat email yang valid (contoh: nama@email.com).');
      return;
    }

    if (!isSupabaseConfigured) {
      setOtpCode('');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setInfoMsg(
        `Mode pratinjau lokal: masukkan kode 6 digit apa saja (misal 123456) untuk masuk sebagai ${cleanEmail}.`
      );
      setStep('otp');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
        },
      });
      if (error) {
        setErrorMsg(
          translateSupabaseError(error, {
            fallback: 'Gagal mengirim kode verifikasi ke email Anda.',
          })
        );
        return;
      }

      setOtpCode('');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setInfoMsg(
        `Kode verifikasi 6 digit telah dikirim ke ${cleanEmail}. Periksa kotak masuk atau folder spam.`
      );
      setStep('otp');
    } catch (err) {
      setErrorMsg(
        translateSupabaseError(err, {
          fallback: 'Gagal mengirim kode OTP. Periksa koneksi internet Anda.',
        })
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resending || resendCooldown > 0 || loading) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setStep('email');
      return;
    }
    if (!isSupabaseConfigured) {
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setInfoMsg(
        `Mode pratinjau lokal: masukkan kode 6 digit apa saja (misal 123456) untuk ${cleanEmail}.`
      );
      return;
    }

    setErrorMsg(null);
    setInfoMsg(null);
    setResending(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
        },
      });
      if (error) {
        setErrorMsg(
          translateSupabaseError(error, {
            fallback: 'Gagal mengirim ulang kode verifikasi.',
          })
        );
        return;
      }
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setInfoMsg(
        `Kode verifikasi baru telah dikirim ulang ke ${cleanEmail}.`
      );
    } catch (err) {
      setErrorMsg(
        translateSupabaseError(err, {
          fallback: 'Gagal mengirim ulang kode OTP.',
        })
      );
    } finally {
      setResending(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || resending) return;
    setErrorMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanToken = otpCode.replace(/\D/g, '').trim();
    if (cleanToken.length !== 6) {
      setErrorMsg('Masukkan 6 digit angka kode verifikasi dari email Anda.');
      return;
    }
    if (!isSupabaseConfigured) {
      setLoading(true);
      try {
        mockSignIn(cleanEmail);
        await onLoginSuccess();
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      });
      if (error) {
        setErrorMsg(
          translateSupabaseError(error, {
            fallback: 'Kode verifikasi tidak valid atau sudah kedaluwarsa.',
          })
        );
        return;
      }
      await onLoginSuccess();
    } catch (err) {
      setErrorMsg(
        translateSupabaseError(err, {
          fallback: 'Gagal memverifikasi kode OTP. Silakan coba lagi.',
        })
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative isolate min-h-dvh overflow-hidden text-zinc-900 flex flex-col justify-between px-4 sm:px-8 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {/* Latar gradasi merek */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 -z-10 h-[44dvh] hero-surface"
      />

      <div className="w-full max-w-md mx-auto flex-1 flex flex-col justify-center py-3 sm:py-5">
        {onBack && (
          <div className="mb-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 hover:bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 shadow-card backdrop-blur transition-colors min-h-[40px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{backLabel}</span>
            </button>
          </div>
        )}

        <div className="animate-rise-in rounded-3xl bg-white/95 backdrop-blur border border-white shadow-lift p-5 sm:p-7 space-y-5">
          {/* Logo & Judul */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="rounded-3xl bg-white p-2 shadow-card ring-1 ring-brand/10">
              <StoreLogo
                size="lg"
                logoUrl={storeConfig.logo_url}
                logoText={storeConfig.logo_text}
                primaryColor={accent}
              />
            </div>

            <div className="space-y-1 pt-0.5">
              <h1 className="font-display text-xl font-bold text-zinc-900 tracking-tight">
                {step === 'otp'
                  ? 'Masukkan Kode Verifikasi'
                  : redirectedFromCheckout
                  ? `Masuk untuk Melanjutkan Checkout`
                  : `Masuk ke ${storeConfig.store_name}`}
              </h1>
              <p className="text-xs text-zinc-500 leading-relaxed max-w-sm mx-auto">
                {step === 'otp'
                  ? 'Ketik kode 6 digit yang kami kirim ke alamat email Anda.'
                  : 'Masuk cepat tanpa kata sandi dengan akun Google atau kode email sekali pakai.'}
              </p>

              {step === 'email' && (
                <ul className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {[
                    { Icon: Wallet, label: 'Bayar COD' },
                    { Icon: ShieldCheck, label: 'Tanpa Password' },
                    { Icon: Truck, label: 'Antar Lokal' },
                  ].map(({ Icon, label }) => (
                    <li
                      key={label}
                      className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand-deep"
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {redirectedFromCheckout && step === 'email' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft px-3.5 py-2.5 text-[13px] text-brand-deep">
              <ShoppingBag className="w-4 h-4 text-brand-deep shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                Silakan masuk terlebih dahulu untuk melanjutkan checkout COD. Barang di keranjang Anda tetap tersimpan.
              </span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] font-medium text-emerald-800"
            >
              {infoMsg}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] font-medium text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          {step === 'email' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleLoading || loading}
                className="relative w-full h-12 rounded-xl border border-zinc-200 bg-white shadow-card hover:shadow-lift hover:border-brand/40 hover:-translate-y-px active:translate-y-0 transition-all flex items-center justify-center px-4 text-sm font-semibold text-zinc-900 disabled:opacity-60"
              >
                <span className="absolute left-4 flex items-center justify-center">
                  {googleLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
                  ) : (
                    <GoogleIcon />
                  )}
                </span>
                <span>
                  {googleLoading
                    ? 'Menghubungkan Google...'
                    : 'Lanjutkan dengan Google'}
                </span>
              </button>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-zinc-200" />
                <span className="mx-3 shrink-0 text-[11px] font-medium text-zinc-400">
                  atau gunakan email
                </span>
                <div className="flex-grow border-t border-zinc-200" />
              </div>

              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-[12px] font-semibold text-zinc-700 mb-1.5"
                  >
                    Alamat Email *
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-[var(--brand)] bg-white px-3.5 h-12 transition-colors">
                    <Mail className="w-4 h-4 text-zinc-400 shrink-0" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      autoFocus
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full min-w-0 bg-transparent text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  style={{ backgroundColor: accent }}
                  className="w-full h-12 rounded-xl text-sm font-semibold text-white hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {loading ? 'Mengirim Kode...' : 'Kirim Kode Verifikasi'}
                  </span>
                </button>
              </form>
            </div>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-stone-50 px-3.5 py-2 text-[13px]">
                <span className="text-zinc-700 font-medium truncate">
                  {email.trim().toLowerCase()}
                </span>
                <button
                  type="button"
                  disabled={loading || resending}
                  onClick={() => {
                    setStep('email');
                    setOtpCode('');
                    setErrorMsg(null);
                    setInfoMsg(null);
                    setResendCooldown(0);
                  }}
                  className="text-brand-deep font-semibold hover:underline shrink-0 min-h-[36px] px-1 disabled:opacity-50"
                >
                  Ubah email
                </button>
              </div>

              <div>
                <label
                  htmlFor="login-otp"
                  className="block text-[12px] font-semibold text-zinc-700 mb-1.5"
                >
                  Kode Verifikasi (6 Digit) *
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-[var(--brand)] bg-white px-3.5 h-12 transition-colors">
                  <KeyRound className="w-4 h-4 text-zinc-400 shrink-0" />
                  <input
                    id="login-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) =>
                      setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="Contoh: 123456"
                    className="w-full min-w-0 bg-transparent text-[16px] font-semibold text-zinc-900 placeholder:text-zinc-400 placeholder:font-normal focus:outline-none tabular-nums tracking-[0.25em]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || resending || otpCode.trim().length < 6}
                style={{ backgroundColor: accent }}
                className="w-full h-12 rounded-xl text-[14px] font-semibold text-white hover:opacity-95 active:scale-[0.99] transition duration-150 flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loading ? 'Memverifikasi...' : 'Verifikasi & Masuk'}</span>
              </button>

              <div className="flex items-center justify-center pt-1">
                <button
                  type="button"
                  onClick={() => void handleResendOtp()}
                  disabled={resendCooldown > 0 || resending || loading}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold text-brand-deep hover:bg-brand-soft/60 disabled:text-zinc-400 disabled:hover:bg-transparent transition-colors min-h-[40px]"
                >
                  {resending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {resending
                      ? 'Mengirim ulang...'
                      : resendCooldown > 0
                      ? `Kirim ulang kode (${resendCooldown} dtk)`
                      : 'Kirim ulang kode'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Footer Syarat Layanan & Kebijakan Privasi */}
      <footer className="w-full max-w-md mx-auto text-center text-[12px] text-zinc-500 leading-relaxed pt-4">
        <p>Dengan masuk, kamu menyetujui</p>
        <p className="mt-0.5">
          <button
            type="button"
            onClick={() => setLegalModal('terms')}
            className="text-brand-deep hover:underline font-medium"
          >
            SYARAT LAYANAN
          </button>
          {' & '}
          <button
            type="button"
            onClick={() => setLegalModal('privacy')}
            className="text-brand-deep hover:underline font-medium"
          >
            KEBIJAKAN PRIVASI
          </button>
        </p>
      </footer>

      {legalModal && (
        <div className="fixed inset-0 z-50 bg-zinc-950/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-zinc-200 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[16px] font-semibold text-zinc-900">
                {legalModal === 'terms' ? 'Syarat Layanan' : 'Kebijakan Privasi'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Tutup"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl text-zinc-400 hover:bg-stone-100 hover:text-zinc-700 after:absolute after:-inset-0.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-zinc-600 leading-relaxed">
              {legalModal === 'terms'
                ? `${storeConfig.store_name} melayani pembelian kebutuhan harian dengan metode pembayaran tunai di tempat (COD) saat pesanan tiba.`
                : `${storeConfig.store_name} menyimpan data akun dan alamat pengiriman Anda secara aman menggunakan autentikasi dan kebijakan keamanan basis data untuk memproses pesanan COD.`}
            </p>
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              style={{ backgroundColor: accent }}
              className="w-full min-h-[48px] rounded-xl text-[14px] font-semibold text-white hover:opacity-95"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
