import React from 'react';
import { PublicStoreConfig } from '../types/marketplace';
import { StoreLogo } from './StoreLogo';

interface SplashScreenProps {
  storeConfig: PublicStoreConfig;
  fadingOut?: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  storeConfig,
  fadingOut = false,
}) => {
  const accent = storeConfig.primary_color || '#0F4C46';
  const storeName = storeConfig.store_name || 'Pasar Lokal';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Memuat ${storeName}`}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-between px-6 py-10 text-white hero-surface transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Cahaya dekoratif halus */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-emerald-300/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-0 h-72 w-72 rounded-full bg-amber-300/15 blur-3xl"
      />

      <div className="h-6" />

      {/* Konten utama tengah */}
      <div className="relative flex flex-col items-center text-center animate-rise-in">
        <div className="rounded-[2rem] bg-white p-3.5 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.45)] ring-4 ring-white/20">
          <StoreLogo
            size="lg"
            logoUrl={storeConfig.logo_url}
            logoText={storeConfig.logo_text}
            primaryColor={accent}
          />
        </div>

        <h1 className="mt-6 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
          {storeName}
        </h1>
        <p className="mt-2 max-w-xs text-xs sm:text-sm text-teal-50/90 leading-relaxed">
          Belanja kebutuhan harian lokal, bayar tunai di tempat (COD) saat pesanan tiba.
        </p>
      </div>

      {/* Indikator muat di bagian bawah */}
      <div className="relative flex flex-col items-center gap-3 pb-[env(safe-area-inset-bottom,0px)]">
        <div className="h-1.5 w-36 overflow-hidden rounded-full bg-white/20">
          <div className="h-full w-1/2 rounded-full bg-white/90 animate-splash-slide" />
        </div>
        <span className="text-[11px] font-medium tracking-wide text-teal-100/85">
          Menyiapkan etalase toko...
        </span>
      </div>
    </div>
  );
};
