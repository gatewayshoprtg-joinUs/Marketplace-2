import React, { useState } from 'react';
import {
  ArrowLeft,
  KeyRound,
  Loader2,
  Mail,
  MapPinned,
  Phone,
  ShoppingBag,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { IS_DEMO_MODE } from '../config/storeConfig';
import { PublicStoreConfig } from '../types/marketplace';
import {
  findSavedDemoBuyerByEmail,
  loginDemoAdminByEmail,
  loginDemoBuyerWithGoogle,
  registerDemoBuyer,
} from '../lib/apiClient';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { StoreLogo } from '../components/StoreLogo';

interface LoginPageProps {
  storeConfig: PublicStoreConfig;
  redirectedFromCheckout?: boolean;
  onBack?: () => void;
  backLabel?: string;
  onLoginSuccess: () => Promise<void>;
}

type LoginStep = 'email' | 'buyer_details' | 'otp';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^(\+62|62|0)8\d{7,12}$/;
const normalizePhone = (raw: string) => raw.replace(/[\s().-]/g, '');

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
  const accent = storeConfig.primary_color || '#0F4C46';

  const [step, setStep] = useState<LoginStep>('email');
  const [email, setEmail] = useState('');
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [stayLoggedIn, setStayLoggedIn] = useState(true);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleLoading(true);
    try {
      if (IS_DEMO_MODE) {
        loginDemoBuyerWithGoogle(stayLoggedIn);
        await onLoginSuccess();
        return;
      }
      if (!supabase || !isSupabaseConfigured) {
        setErrorMsg(
          'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum dikonfigurasi.'
        );
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) {
        setErrorMsg(error.message);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setErrorMsg('Masukkan alamat email yang valid (contoh: nama@email.com).');
      return;
    }

    setLoading(true);
    try {
      if (IS_DEMO_MODE) {
        if (loginDemoAdminByEmail(cleanEmail, stayLoggedIn)) {
          await onLoginSuccess();
          return;
        }

        const existingBuyer = findSavedDemoBuyerByEmail(cleanEmail);
        if (existingBuyer) {
          registerDemoBuyer(
            {
              full_name: existingBuyer.full_name,
              phone: existingBuyer.phone,
              email: cleanEmail,
            },
            stayLoggedIn
          );
          await onLoginSuccess();
          return;
        }

        setStep('buyer_details');
        return;
      }

      if (!supabase || !isSupabaseConfigured) {
        setErrorMsg(
          'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum dikonfigurasi.'
        );
        return;
      }

      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }

      setInfoMsg(`Kode verifikasi telah dikirim ke ${cleanEmail}. Periksa kotak masuk atau folder spam.`);
      setStep('otp');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteBuyerDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = regName.trim();
    const normalizedPhone = normalizePhone(regPhone.trim());

    if (cleanName.length < 2) {
      setErrorMsg('Masukkan nama lengkap minimal 2 karakter.');
      return;
    }
    if (!PHONE_REGEX.test(normalizedPhone)) {
      setErrorMsg(
        'Masukkan nomor WhatsApp yang valid (contoh: 081234567890).'
      );
      return;
    }

    setLoading(true);
    try {
      registerDemoBuyer(
        {
          full_name: cleanName,
          phone: normalizedPhone,
          email: cleanEmail,
        },
        stayLoggedIn
      );
      await onLoginSuccess();
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanToken = otpCode.trim();
    if (cleanToken.length < 6) {
      setErrorMsg('Masukkan kode verifikasi 6 digit dari email Anda.');
      return;
    }
    if (!supabase || !isSupabaseConfigured) {
      setErrorMsg('Konfigurasi autentikasi belum tersedia.');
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
        setErrorMsg('Kode verifikasi tidak valid atau sudah kedaluwarsa.');
        return;
      }
      await onLoginSuccess();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative isolate min-h-dvh overflow-hidden text-zinc-900 flex flex-col justify-between px-5 sm:px-8 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {/* Latar gradasi merek */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[46dvh] hero-surface" />

      <div className="w-full max-w-md mx-auto flex-1 flex flex-col justify-center py-2 sm:py-4">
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

        <div className="animate-rise-in rounded-3xl bg-white/95 backdrop-blur border border-white shadow-lift p-5 sm:p-7 space-y-4 sm:space-y-5">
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

            <div className="space-y-1 pt-1">
              <h1 className="font-display text-xl font-bold text-zinc-900 tracking-tight">
                {redirectedFromCheckout
                  ? `Daftar Akun ${storeConfig.store_name}`
                  : `Daftar atau Masuk ke ${storeConfig.store_name}`}
              </h1>
              <p className="text-xs text-zinc-500 leading-relaxed max-w-xs">
                Belanja kebutuhan harian satu kabupaten, bayar tunai di tempat (COD) saat pesanan tiba.
              </p>
              <ul className="flex flex-wrap items-center justify-center gap-2 pt-2">
                {[
                  { Icon: Wallet, label: 'Bayar COD' },
                  { Icon: MapPinned, label: 'Antar ke pin rumah' },
                  { Icon: Truck, label: 'Ongkir sesuai rute' },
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
            </div>
          </div>

          {redirectedFromCheckout && (
            <div className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50/90 px-3.5 py-2.5 text-xs text-teal-950">
              <ShoppingBag className="w-4 h-4 text-teal-800 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                Khusus pengguna baru, silakan daftar atau masuk terlebih dahulu untuk melanjutkan checkout COD. Keranjang Anda tetap tersimpan.
              </span>
            </div>
          )}

          {infoMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              {infoMsg}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {step === 'email' && (
            <div className="space-y-4">
              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-semibold text-zinc-700 mb-1.5"
                  >
                    Alamat Email *
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-teal-800 bg-white px-3.5 h-12 transition-colors">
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
                      className="w-full min-w-0 bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-zinc-600">
                  <input
                    type="checkbox"
                    checked={stayLoggedIn}
                    onChange={(e) => setStayLoggedIn(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300 accent-teal-800"
                  />
                  <span>Tetap login di perangkat ini</span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  style={{ backgroundColor: accent }}
                  className="w-full h-12 rounded-xl text-sm font-semibold text-white hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {redirectedFromCheckout
                      ? 'Lanjutkan ke Checkout'
                      : 'Lanjutkan dengan Email'}
                  </span>
                </button>
              </form>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-zinc-200" />
                <span className="mx-3 shrink-0 text-[11px] font-medium text-zinc-400">
                  atau
                </span>
                <div className="flex-grow border-t border-zinc-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleLoading}
                className="relative w-full h-12 rounded-xl border border-zinc-200 bg-white shadow-card hover:shadow-lift hover:border-brand/40 hover:-translate-y-px active:translate-y-0 transition-all flex items-center justify-center px-4 text-sm font-semibold text-zinc-900"
              >
                <span className="absolute left-4 flex items-center justify-center">
                  {googleLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
                  ) : (
                    <GoogleIcon />
                  )}
                </span>
                <span>Daftar / Masuk dengan Google</span>
              </button>
            </div>
          )}

          {step === 'buyer_details' && (
            <form onSubmit={handleCompleteBuyerDetails} className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-stone-50 px-3.5 py-2.5 text-xs">
                <span className="text-zinc-700 font-medium truncate">{email.trim().toLowerCase()}</span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setErrorMsg(null);
                  }}
                  className="text-teal-800 font-semibold hover:underline shrink-0"
                >
                  Ubah email
                </button>
              </div>

              <div>
                <label
                  htmlFor="reg-full-name"
                  className="block text-xs font-semibold text-zinc-700 mb-1"
                >
                  Nama Lengkap *
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-teal-800 bg-white px-3.5 h-11 transition-colors">
                  <User className="w-4 h-4 text-zinc-400 shrink-0" />
                  <input
                    id="reg-full-name"
                    type="text"
                    required
                    autoFocus
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Masukkan nama lengkap Anda"
                    className="w-full min-w-0 bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-phone"
                  className="block text-xs font-semibold text-zinc-700 mb-1"
                >
                  Nomor WhatsApp *
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-teal-800 bg-white px-3.5 h-11 transition-colors">
                  <Phone className="w-4 h-4 text-zinc-400 shrink-0" />
                  <input
                    id="reg-phone"
                    type="tel"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="081234567890"
                    className="w-full min-w-0 bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                style={{ backgroundColor: accent }}
                className="w-full h-12 rounded-xl text-sm font-semibold text-white hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {redirectedFromCheckout
                    ? 'Daftar & Lanjut Checkout'
                    : 'Daftar Akun Pembeli'}
                </span>
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-stone-50 px-3.5 py-2.5 text-xs">
                <span className="text-zinc-700 font-medium truncate">{email.trim().toLowerCase()}</span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setOtpCode('');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="text-teal-800 font-semibold hover:underline shrink-0"
                >
                  Ubah email
                </button>
              </div>

              <div>
                <label
                  htmlFor="login-otp"
                  className="block text-xs font-semibold text-zinc-700 mb-1.5"
                >
                  Kode Verifikasi (6 Digit) *
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-teal-800 bg-white px-3.5 h-12 transition-colors">
                  <KeyRound className="w-4 h-4 text-zinc-400 shrink-0" />
                  <input
                    id="login-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={8}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="Masukkan 6 digit kode dari email"
                    className="w-full min-w-0 bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none font-mono tracking-widest"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !otpCode.trim()}
                style={{ backgroundColor: accent }}
                className="w-full h-12 rounded-xl text-sm font-semibold text-white hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Verifikasi &amp; Masuk</span>
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Footer Syarat Layanan & Kebijakan Privasi */}
      <footer className="w-full max-w-md mx-auto text-center text-xs text-zinc-500 leading-relaxed pt-4">
        <p>Dengan mendaftar atau masuk, kamu menyetujui</p>
        <p className="mt-0.5">
          <button
            type="button"
            onClick={() => setLegalModal('terms')}
            className="text-teal-800 hover:underline font-medium"
          >
            SYARAT LAYANAN
          </button>
          {' & '}
          <button
            type="button"
            onClick={() => setLegalModal('privacy')}
            className="text-teal-800 hover:underline font-medium"
          >
            KEBIJAKAN PRIVASI
          </button>
        </p>
      </footer>

      {legalModal && (
        <div className="fixed inset-0 z-50 bg-zinc-950/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-zinc-200 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-zinc-900">
                {legalModal === 'terms' ? 'Syarat Layanan' : 'Kebijakan Privasi'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Tutup"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-stone-100 hover:text-zinc-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {legalModal === 'terms'
                ? `${storeConfig.store_name} melayani pembelian kebutuhan harian dalam satu wilayah kabupaten dengan metode pembayaran tunai di tempat (COD) saat pesanan tiba.`
                : `${storeConfig.store_name} hanya menggunakan data profil dan titik lokasi GPS Anda untuk keperluan pengisian alamat pengantaran, perhitungan estimasi ongkir COD, serta kelancaran pengantaran pesanan.`}
            </p>
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              style={{ backgroundColor: accent }}
              className="w-full min-h-[44px] rounded-xl text-xs font-semibold text-white hover:opacity-95"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
