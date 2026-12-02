import React from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';

interface BatchedProductFooterProps {
  visibleCount: number;
  totalCount: number;
  hasMore: boolean;
  nextBatchCount: number;
  remainingCount: number;
  isStepping: boolean;
  accentColor?: string;
  onLoadMore: () => void;
  sentinelRef: React.RefObject<HTMLDivElement | null>;
}

export const BatchedProductFooter: React.FC<BatchedProductFooterProps> = ({
  visibleCount,
  totalCount,
  hasMore,
  nextBatchCount,
  remainingCount,
  isStepping,
  accentColor = '#0F4C46',
  onLoadMore,
  sentinelRef,
}) => {
  if (totalCount === 0) return null;

  const pct = Math.min(100, Math.round((visibleCount / totalCount) * 100));

  return (
    <div
      ref={sentinelRef}
      className="mt-6 flex flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-200/80 bg-white/80 px-4 py-4 text-center"
    >
      <div className="w-full max-w-xs space-y-1.5">
        <p className="text-xs font-medium text-zinc-600 tabular-nums">
          Menampilkan <strong className="text-zinc-900">{visibleCount}</strong> dari{' '}
          <strong className="text-zinc-900">{totalCount}</strong> produk
        </p>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${pct}%`,
              backgroundColor: accentColor,
            }}
          />
        </div>
      </div>

      {hasMore ? (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={isStepping}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-zinc-900 shadow-xs hover:bg-stone-50 active:scale-[0.98] disabled:opacity-70 min-h-[42px] transition"
        >
          {isStepping ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-teal-800" />
              <span>Memuat {nextBatchCount} produk...</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-4 h-4 text-teal-800" />
              <span>
                Muat {nextBatchCount} Produk Berikutnya (sisa {remainingCount})
              </span>
            </>
          )}
        </button>
      ) : (
        totalCount > 8 && (
          <p className="text-[11px] font-medium text-zinc-400">
            Semua {totalCount} produk pada pilihan ini sudah ditampilkan
          </p>
        )
      )}
    </div>
  );
};
