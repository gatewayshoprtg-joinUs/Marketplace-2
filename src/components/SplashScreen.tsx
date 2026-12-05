import React from 'react';
import { PublicStoreConfig } from '../types/marketplace';
import { StoreLogo } from './StoreLogo';
import { Loader2 } from 'lucide-react';

interface SplashScreenProps {
  storeConfig: PublicStoreConfig;
  fadingOut?: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  storeConfig,
  fadingOut = false,
}) => {
  const accent = storeConfig.primary_color || '#356B65';
  const storeName = storeConfig.store_name || 'Pasar Lokal';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Memuat ${storeName}`}
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-[#F8F8F6] text-zinc-900 transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center gap-4 animate-rise-in">
        <div className="relative flex items-center justify-center">
          <div
            className="absolute -inset-3 rounded-full border-2 border-dashed animate-spin"
            style={{ borderColor: accent, animationDuration: '3s' }}
          />
          <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-black/5">
            <StoreLogo
              size="lg"
              logoUrl={storeConfig.logo_url}
              logoText={storeConfig.logo_text}
              primaryColor={accent}
            />
          </div>
        </div>
        <div className="flex items-center gap-2 mt-2">
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: accent }} />
          <span className="text-xs font-semibold text-zinc-600 tracking-wide">
            Memuat...
          </span>
        </div>
      </div>
    </div>
  );
};

