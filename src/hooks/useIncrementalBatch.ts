import { useCallback, useEffect, useRef, useState } from 'react';

interface UseIncrementalBatchOptions {
  totalItems: number;
  initialCount?: number;
  stepCount?: number;
  resetKey: string;
  autoLoadOnScroll?: boolean;
}

/**
 * Mengelola pemuatan produk secara bertahap ("dicicil") agar DOM,
 * memori RAM, dan dekode gambar di ponsel tetap ringan.
 */
export function useIncrementalBatch({
  totalItems,
  initialCount = 8,
  stepCount = 8,
  resetKey,
  autoLoadOnScroll = true,
}: UseIncrementalBatchOptions) {
  const [visibleCount, setVisibleCount] = useState(initialCount);
  const [isStepping, setIsStepping] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const cooldownRef = useRef<number | null>(null);
  const userScrolledRef = useRef(false);

  // Reset kembali ke batch awal saat filter/pencarian/tujuan berubah
  useEffect(() => {
    setVisibleCount(initialCount);
    setIsStepping(false);
    userScrolledRef.current = false;
    if (cooldownRef.current !== null) {
      window.clearTimeout(cooldownRef.current);
      cooldownRef.current = null;
    }
  }, [resetKey, initialCount]);

  // Tandai bahwa pengguna memang menggulir layar agar sentinel tidak langsung
  // memicu batch kedua pada layar tinggi sebelum user berinteraksi
  useEffect(() => {
    if (!autoLoadOnScroll) return;
    const markScrolled = () => {
      userScrolledRef.current = true;
    };
    window.addEventListener('scroll', markScrolled, { passive: true, once: true });
    return () => window.removeEventListener('scroll', markScrolled);
  }, [autoLoadOnScroll, resetKey]);

  const effectiveVisibleCount = Math.min(visibleCount, totalItems);
  const hasMore = effectiveVisibleCount < totalItems;
  const remainingCount = Math.max(0, totalItems - effectiveVisibleCount);
  const nextBatchCount = Math.min(stepCount, remainingCount);

  const loadMore = useCallback(() => {
    if (isStepping || visibleCount >= totalItems) return;
    setIsStepping(true);
    if (cooldownRef.current !== null) {
      window.clearTimeout(cooldownRef.current);
    }
    // Jeda mikro 140ms memberi kesempatan browser memproses layout/paint tiap cicilan
    cooldownRef.current = window.setTimeout(() => {
      setVisibleCount((prev) => Math.min(totalItems, prev + stepCount));
      setIsStepping(false);
      cooldownRef.current = null;
    }, 140);
  }, [isStepping, visibleCount, totalItems, stepCount]);

  useEffect(() => {
    return () => {
      if (cooldownRef.current !== null) {
        window.clearTimeout(cooldownRef.current);
      }
    };
  }, []);

  // Muat 1 batch berikutnya otomatis ketika pengguna menggulir ke sentinel bawah
  useEffect(() => {
    if (!autoLoadOnScroll || !hasMore || isStepping) return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && userScrolledRef.current) {
          loadMore();
        }
      },
      { rootMargin: '80px 0px', threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [autoLoadOnScroll, hasMore, isStepping, loadMore]);

  return {
    visibleCount: effectiveVisibleCount,
    hasMore,
    remainingCount,
    nextBatchCount,
    isStepping,
    loadMore,
    sentinelRef,
  };
}
