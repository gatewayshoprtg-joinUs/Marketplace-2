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
  accentColor = '#356B65',
  onLoadMore,
  sentinelRef,
}) => {
  if (totalCount === 0) return null;

  const pct = Math.min(100, Math.round((visibleCount / totalCount) * 100));

  return (
    <div
      ref={sentinelRef}
      style={{ overflowAnchor: 'none' }}
      className="mt-5 flex flex-col items-center justify-center gap-3 rounded-[15px] border border-zinc-200/80 bg-white px-4 py-4 text-center shadow-card"
    >
      <div className="w-full max-w-xs space-y-1.5">
        <p className="text-[13px] font-medium text-zinc-600 tabular-nums">
          Menampilkan <strong className="text-zinc-900">{visibleCount}</strong> dari{' '}
          <strong className="text-zinc-900">{totalCount}</strong> produk
        </p>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
          <div
            className="h-full rounded-full transition-all duration-150"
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
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-[13px] font-semibold text-zinc-900 shadow-xs hover:bg-stone-50 active:scale-[0.98] disabled:opacity-70 min-h-[44px] transition-all duration-150"
        >
          {isStepping ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" style={{ color: accentColor }} />
              <span>Memuat {nextBatchCount} produk...</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-4 h-4" style={{ color: accentColor }} />
              <span>
                Muat {nextBatchCount} Produk Berikutnya (sisa {remainingCount})
              </span>
            </>
          )}
        </button>
      ) : (
        totalCount > 8 && (
          <p className="text-[12px] font-medium text-zinc-500">
            Semua {totalCount} produk pada pilihan ini sudah ditampilkan
          </p>
        )
      )}
    </div>
  );
};
