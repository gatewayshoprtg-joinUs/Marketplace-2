import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'header' | 'card' }> = ({
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'header'
            ? 'inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 min-h-[40px]'
            : 'inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors min-h-[44px]'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>
          Pasang Aplikasi
        </span>
        {variant === 'header' && <span className="sm:hidden">Pasang</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'header'
              ? 'inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 min-h-[40px]'
              : 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors min-h-[44px]'
          }
        >
          <Download className="w-4 h-4 shrink-0" />
          <span className={variant === 'header' ? 'hidden sm:inline' : ''}>
            Pasang di iPhone
          </span>
          {variant === 'header' && <span className="sm:hidden">Pasang</span>}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 pb-safe">
            <div className="w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
              <h3 className="text-lg font-bold text-slate-900">
                Pasang Aplikasi di iPhone / iPad
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                1. Ketuk tombol <strong>Bagikan (Share)</strong> pada bilah Safari.<br />
                2. Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
