import React from 'react';
import {
  AlertTriangle,
  Loader2,
  LocateFixed,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  GeolocationErrorInfo,
} from '../lib/indonesiaRegions';

interface GpsActivationModalProps {
  info: GeolocationErrorInfo | null;
  busy?: boolean;
  retryNote?: string | null;
  primaryColor?: string;
  onRetry: () => void;
  onClose: () => void;
}

export const GpsActivationModal: React.FC<GpsActivationModalProps> = ({
  info,
  busy = false,
  retryNote,
  primaryColor,
  onRetry,
  onClose,
}) => {
  if (!info) return null;

  const accent = primaryColor || '#356B65';
  const isDenied = info.kind === 'permission_denied';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gps-activation-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/50 backdrop-blur-[1px] p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-zinc-200 shadow-2xl p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                isDenied
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              {isDenied ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3
                id="gps-activation-modal-title"
                className="font-display text-base font-bold text-zinc-900 leading-snug"
              >
                {info.title}
              </h3>
              <p className="mt-1 text-xs text-zinc-600 leading-relaxed">
                {info.message}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup peringatan GPS"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-stone-100 hover:text-zinc-700 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {info.steps.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
            <p className="text-xs font-bold text-amber-950">
              Cara mengaktifkan GPS di perangkat Anda:
            </p>
            <ol className="list-decimal pl-4 space-y-1.5 text-xs text-amber-900 leading-relaxed">
              {info.steps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        {retryNote && (
          <div
            role="status"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900 leading-relaxed"
          >
            {retryNote}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[44px]"
          >
            Isi Manual
          </button>

          {info.canRetry && (
            <button
              type="button"
              disabled={busy}
              onClick={onRetry}
              style={{ backgroundColor: accent }}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-75 min-h-[46px]"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LocateFixed className="w-4 h-4" />
              )}
              <span>
                {busy ? 'Mendeteksi Lokasi...' : 'Aktifkan & Deteksi GPS'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
