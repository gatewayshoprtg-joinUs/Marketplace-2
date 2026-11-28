import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';
import { IS_DEMO_MODE } from '../config/storeConfig';
import { PublicStoreConfig } from '../types/marketplace';
import {
  DEMO_ADMIN_ACCESS_CODE,
  loginAdminWithUniqueCode,
  loginDemoBuyerWithGoogle,
} from '../lib/apiClient';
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

  const [adminCodeMode, setAdminCodeMode] = useState(false);
  const [adminCode, setAdminCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [stayLoggedIn, setStayLoggedIn] = useState(true);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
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

  const handleAdminCodeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminCode.trim() || loading) return;

    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await loginAdminWithUniqueCode(adminCode, stayLoggedIn);
      if (!res.ok) {
        setErrorMsg(res.error || 'Kode unik penjual tidak valid.');
        return;
      }
      await onLoginSuccess();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F8F7F4] text-slate-900 flex flex-col justify-between px-5 sm:px-8 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm mx-auto flex-1 flex flex-col justify-center py-6">
        <div className="rounded-3xl bg-white border border-slate-200/80 shadow-sm p-6 sm:p-7 space-y-6">
          {/* Logo & Judul */}
          <div className="flex flex-col items-center text-center space-y-2.5">
            <StoreLogo
              size="lg"
              logoUrl={storeConfig.logo_url}
              logoText={storeConfig.logo_text}
              primaryColor={accent}
            />
            {adminCodeMode ? (
              <div className="space-y-1 pt-1">
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Akses Pusat Penjual
                </h1>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Masukkan kode unik penjual untuk mengelola pesanan, produk, dan pengaturan toko.
                </p>
              </div>
            ) : (
              <div className="space-y-1 pt-1">
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Masuk ke {storeConfig.store_name}
                </h1>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Belanja kebutuhan harian satu kabupaten, bayar tunai di tempat (COD) saat pesanan tiba.
                </p>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {!adminCodeMode ? (
            /* Masuk Pembeli — Eksklusif Google */
            <div className="space-y-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleLoading}
                className="relative w-full h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 active:scale-[0.99] transition-all flex items-center justify-center px-4 text-sm font-semibold text-slate-800 shadow-xs"
              >
                <span className="absolute left-4 flex items-center justify-center">
                  {googleLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin text-slate-500" />
                  ) : (
                    <GoogleIcon />
                  )}
                </span>
                <span>Masuk dengan Google</span>
              </button>

              <label className="flex items-center justify-center gap-2 cursor-pointer select-none text-xs text-slate-500 pt-1">
                <input
                  type="checkbox"
                  checked={stayLoggedIn}
                  onChange={(e) => setStayLoggedIn(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#EA580C]"
                />
                <span>Tetap login di perangkat ini</span>
              </label>

              <div className="pt-3 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAdminCodeMode(true);
                    setErrorMsg(null);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 underline underline-offset-4 py-1"
                >
                  Masuk sebagai Penjual (Kode Unik)
                </button>
              </div>
            </div>
          ) : (
            /* Masuk Penjual / Admin — Eksklusif Kode Unik */
            <form onSubmit={handleAdminCodeLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-unique-code"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Kode Unik Penjual
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-slate-300 focus-within:border-[#EA580C] bg-white px-3.5 h-12 transition-colors">
                  <KeyRound className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    id="admin-unique-code"
                    type={showCode ? 'text' : 'password'}
                    autoComplete="one-time-code"
                    autoFocus
                    value={adminCode}
                    onChange={(e) => setAdminCode(e.target.value)}
                    placeholder="Masukkan kode unik penjual"
                    className="w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCode((v) => !v)}
                    aria-label={showCode ? 'Sembunyikan kode' : 'Lihat kode'}
                    className="p-1 text-slate-400 hover:text-slate-600 shrink-0"
                  >
                    {showCode ? (
                      <Eye className="w-4 h-4" />
                    ) : (
                      <EyeOff className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {IS_DEMO_MODE && !import.meta.env.VITE_ADMIN_ACCESS_CODE && (
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-[11px] text-slate-600 flex items-center justify-between gap-2">
                  <span>Kode unik demo:</span>
                  <button
                    type="button"
                    onClick={() => setAdminCode(DEMO_ADMIN_ACCESS_CODE)}
                    className="font-mono font-bold text-slate-900 hover:underline"
                    title="Klik untuk isi otomatis"
                  >
                    {DEMO_ADMIN_ACCESS_CODE}
                  </button>
                </div>
              )}

              <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={stayLoggedIn}
                  onChange={(e) => setStayLoggedIn(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#EA580C]"
                />
                <span>Tetap login di perangkat ini</span>
              </label>

              <button
                type="submit"
                disabled={!adminCode.trim() || loading}
                style={adminCode.trim() ? { backgroundColor: accent } : undefined}
                className={`w-full h-12 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 ${
                  adminCode.trim()
                    ? 'text-white shadow-sm hover:opacity-95 active:scale-[0.99]'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Masuk dengan Kode Unik</span>
              </button>

              <div className="pt-2 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAdminCodeMode(false);
                    setErrorMsg(null);
                  }}
                  className="text-xs font-semibold text-[#2563EB] hover:underline py-1"
                >
                  Kembali ke Masuk Pembeli (Google)
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Footer Syarat Layanan & Kebijakan Privasi */}
      <footer className="w-full max-w-sm mx-auto text-center text-xs text-slate-500 leading-relaxed pt-4">
        <p>Dengan masuk, kamu menyetujui</p>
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
