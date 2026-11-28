import React, { useState } from 'react';
import { Eye, EyeOff, HelpCircle, Loader2, Lock, Phone, User, X } from 'lucide-react';
import { IS_DEMO_MODE } from '../config/storeConfig';
import { PublicStoreConfig } from '../types/marketplace';
import { loginDemoWithCredentials, setDemoRole } from '../lib/apiClient';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { StoreLogo } from '../components/StoreLogo';

interface LoginPageProps {
  storeConfig: PublicStoreConfig;
  onLoginSuccess: () => Promise<void>;
}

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
  onLoginSuccess,
}) => {
  const accent = storeConfig.primary_color || '#EA580C';

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [stayLoggedIn, setStayLoggedIn] = useState(true);
  const [phoneLoginMode, setPhoneLoginMode] = useState(false);
  const [showStayHint, setShowStayHint] = useState(false);
  const [showForgotNote, setShowForgotNote] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);

  const canSubmit = phoneLoginMode
    ? identifier.trim().length >= 8
    : identifier.trim().length > 0 && password.length > 0;

  const handleCredentialLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || loading) return;

    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (IS_DEMO_MODE) {
        loginDemoWithCredentials(identifier, stayLoggedIn);
        await onLoginSuccess();
        return;
      }

      if (!supabase || !isSupabaseConfigured) {
        setErrorMsg('Layanan autentikasi belum dikonfigurasi.');
        return;
      }

      if (phoneLoginMode) {
        const cleanPhone = identifier.trim().replace(/^0/, '+62');
        const { error } = await supabase.auth.signInWithOtp({ phone: cleanPhone });
        if (error) {
          setErrorMsg(error.message);
        } else {
          setInfoMsg('Kode verifikasi telah dikirim ke nomor handphone Anda.');
        }
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: identifier.trim(),
        password,
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      await onLoginSuccess();
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleLoading(true);
    try {
      if (IS_DEMO_MODE) {
        setDemoRole('buyer', stayLoggedIn);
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

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!IS_DEMO_MODE && supabase && isSupabaseConfigured && identifier.includes('@')) {
      const { error } = await supabase.auth.resetPasswordForEmail(identifier.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setInfoMsg(`Tautan atur ulang password telah dikirim ke ${identifier.trim()}.`);
      }
      return;
    }
    setShowForgotNote((prev) => !prev);
  };

  return (
    <div className="min-h-dvh bg-white text-slate-900 flex flex-col justify-between px-6 sm:px-8 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm mx-auto flex-1 flex flex-col justify-center py-4">
        {/* Logo Toko di Bagian Tengah Atas */}
        <div className="flex flex-col items-center mb-8">
          <StoreLogo
            size="lg"
            logoUrl={storeConfig.logo_url}
            logoText={storeConfig.logo_text}
            primaryColor={accent}
          />
        </div>

        {/* Form Login / Daftar */}
        <form onSubmit={handleCredentialLogin} className="space-y-4">
          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
              {infoMsg}
            </div>
          )}

          {/* Field No. Handphone / Email / Username */}
          <div className="flex items-center gap-3 border-b border-slate-200 focus-within:border-[#EA580C] transition-colors py-2.5">
            {phoneLoginMode ? (
              <Phone className="w-5 h-5 text-slate-400 shrink-0 stroke-[1.6]" />
            ) : (
              <User className="w-5 h-5 text-slate-400 shrink-0 stroke-[1.6]" />
            )}
            <input
              type={phoneLoginMode ? 'tel' : 'text'}
              autoComplete={phoneLoginMode ? 'tel' : 'username'}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={
                phoneLoginMode
                  ? 'No. Handphone (contoh: 0812...)'
                  : 'No. Handphone/Email/Username'
              }
              className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {/* Field Password */}
          {!phoneLoginMode && (
            <div className="flex items-center gap-3 border-b border-slate-200 focus-within:border-[#EA580C] transition-colors py-2.5">
              <Lock className="w-5 h-5 text-slate-400 shrink-0 stroke-[1.6]" />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                className="p-1 text-slate-400 hover:text-slate-600 shrink-0"
              >
                {showPassword ? (
                  <Eye className="w-4 h-4" />
                ) : (
                  <EyeOff className="w-4 h-4" />
                )}
              </button>
              <span className="h-4 w-px bg-slate-200 shrink-0" />
              <button
                type="button"
                onClick={handleForgotPassword}
                className="text-xs font-medium text-[#2563EB] hover:underline shrink-0 py-1"
              >
                Lupa?
              </button>
            </div>
          )}

          {showForgotNote && !phoneLoginMode && (
            <p className="text-[11px] text-slate-500 leading-relaxed bg-slate-50 rounded-lg px-3 py-2">
              Masukkan email lalu ketuk &ldquo;Lupa?&rdquo;, atau langsung masuk menggunakan tombol <strong>Log In dengan Google</strong> di bawah.
            </p>
          )}

          {/* Tombol Log in */}
          <button
            type="submit"
            disabled={!canSubmit || loading}
            style={canSubmit ? { backgroundColor: accent } : undefined}
            className={`w-full h-12 rounded-md text-sm font-semibold transition-all mt-2 flex items-center justify-center gap-2 ${
              canSubmit
                ? 'text-white shadow-sm hover:opacity-95 active:scale-[0.99]'
                : 'bg-[#EBEBEB] text-slate-400 cursor-not-allowed'
            }`}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{phoneLoginMode ? 'Masuk dengan No. Handphone' : 'Log in'}</span>
          </button>

          {/* Baris Tetap Login + Log in dengan no. handphone */}
          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-600">
                <input
                  type="checkbox"
                  checked={stayLoggedIn}
                  onChange={(e) => setStayLoggedIn(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#EA580C]"
                />
                <span>Tetap Login</span>
              </label>
              <button
                type="button"
                onClick={() => setShowStayHint((v) => !v)}
                aria-label="Informasi Tetap Login"
                className="text-slate-400 hover:text-slate-600 p-0.5"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setPhoneLoginMode((v) => !v);
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="text-[#2563EB] hover:underline font-medium text-right shrink-0 py-1"
            >
              {phoneLoginMode ? 'Log in dengan Password' : 'Log in dengan no. handphone'}
            </button>
          </div>

          {showStayHint && (
            <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-3 py-2 leading-relaxed">
              Sesi login tetap tersimpan di perangkat ini hingga Anda menekan Keluar pada halaman Akun.
            </p>
          )}
        </form>

        {/* Pemisah ATAU */}
        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-medium tracking-wider text-slate-400">
            ATAU
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        {/* Tombol Log In dengan Google */}
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={googleLoading}
          className="relative w-full h-12 rounded-md border border-slate-300 bg-white hover:bg-slate-50 active:scale-[0.99] transition-all flex items-center justify-center px-4 text-sm font-medium text-slate-800"
        >
          <span className="absolute left-4 flex items-center justify-center">
            {googleLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-slate-500" />
            ) : (
              <GoogleIcon />
            )}
          </span>
          <span>Log In dengan Google</span>
        </button>
      </div>

      {/* Footer Syarat Layanan & Kebijakan Privasi */}
      <footer className="w-full max-w-sm mx-auto text-center text-xs text-slate-500 leading-relaxed pt-5">
        <p>Dengan login, kamu menyetujui</p>
        <p className="mt-0.5">
          <button
            type="button"
            onClick={() => setLegalModal('terms')}
            className="text-[#2563EB] hover:underline font-medium"
          >
            SYARAT LAYANAN
          </button>
          {' & '}
          <button
            type="button"
            onClick={() => setLegalModal('privacy')}
            className="text-[#2563EB] hover:underline font-medium"
          >
            KEBIJAKAN PRIVASI
          </button>
        </p>
      </footer>

      {legalModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {legalModal === 'terms' ? 'Syarat Layanan' : 'Kebijakan Privasi'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Tutup"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {legalModal === 'terms'
                ? `${storeConfig.store_name} melayani pembelian kebutuhan harian dalam satu wilayah kabupaten dengan metode pembayaran tunai di tempat (COD) saat pesanan tiba dan ongkos kirim dihitung sesuai jarak rute jalan.`
                : `${storeConfig.store_name} hanya menggunakan data profil dan titik lokasi GPS Anda untuk keperluan pengisian alamat pengantaran, perhitungan estimasi ongkir COD, serta kelancaran pengantaran pesanan.`}
            </p>
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              style={{ backgroundColor: accent }}
              className="w-full h-10 rounded-xl text-xs font-bold text-white"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
