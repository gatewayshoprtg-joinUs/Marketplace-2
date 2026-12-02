import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'header' | 'hero' | 'card' }> = ({
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const buttonClass =
    variant === 'header'
      ? 'inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-stone-100 px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold text-zinc-700 hover:bg-stone-200/70 transition-colors whitespace-nowrap shrink-0 min-h-[38px]'
      : variant === 'hero'
      ? 'inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 min-h-[38px]'
      : 'inline-flex items-center justify-center gap-2 rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 transition-colors min-h-[42px]';

  const fullLabelClass =
    variant === 'header'
      ? 'hidden xl:inline'
      : variant === 'hero'
      ? 'hidden sm:inline'
      : '';
  const compactLabelClass =
    variant === 'header'
      ? 'xl:hidden'
      : variant === 'hero'
      ? 'sm:hidden'
      : 'hidden';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={buttonClass}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={fullLabelClass}>
          Pasang Aplikasi
        </span>
        {variant !== 'card' && <span className={compactLabelClass}>Pasang</span>}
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
            variant === 'card'
              ? 'inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 hover:bg-stone-50 transition-colors min-h-[42px]'
              : buttonClass
          }
        >
          <Download className="w-4 h-4 shrink-0" />
          <span className={fullLabelClass}>
            Pasang di iPhone
          </span>
          {variant !== 'card' && <span className={compactLabelClass}>Pasang</span>}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-xs p-4 pb-safe">
            <div className="w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-2xl bg-white border border-zinc-200 p-6 shadow-xl">
              <h3 className="font-display text-lg font-bold text-zinc-900">
                Pasang Aplikasi di iPhone / iPad
              </h3>
              <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
                1. Ketuk tombol <strong>Bagikan (Share)</strong> pada bilah Safari.<br />
                2. Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[42px] rounded-lg bg-teal-800 py-2.5 text-sm font-semibold text-white hover:bg-teal-900"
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
