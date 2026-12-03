import { useCallback, useEffect, useRef, useState } from 'react';

interface UseIncrementalBatchOptions {
  totalItems: number;
  initialCount?: number;
  stepCount?: number;
  resetKey: string;
  autoLoadOnScroll?: boolean;
}

const MIN_DOWNWARD_SCROLL_PX = 80;
const USER_GESTURE_WINDOW_MS = 2500;
const BATCH_STEP_COOLDOWN_MS = 280;

/**
 * Mengelola pemuatan produk secara bertahap ("dicicil") agar DOM,
 * memori RAM, dan dekode gambar di ponsel tetap ringan.
 *
 * Setiap guliran ke bawah hanya memuat maksimal 1 batch kecil (8 produk),
 * tidak berantai langsung memuat seluruh katalog sekaligus.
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

  // Pelacakan niat gulir nyata pengguna (mengabaikan programmatic scrollIntoView)
  const lastGestureAtRef = useRef(0);
  const lastBatchScrollYRef = useRef(0);
  const readyForAutoBatchRef = useRef(false);
  const sentinelIntersectingRef = useRef(false);

  // Reset kembali ke batch awal saat filter/pencarian/tujuan berubah
  useEffect(() => {
    setVisibleCount(initialCount);
    setIsStepping(false);
    readyForAutoBatchRef.current = false;
    lastBatchScrollYRef.current =
      typeof window !== 'undefined' ? window.scrollY : 0;
    if (cooldownRef.current !== null) {
      window.clearTimeout(cooldownRef.current);
      cooldownRef.current = null;
    }
  }, [resetKey, initialCount]);

  const effectiveVisibleCount = Math.min(visibleCount, totalItems);
  const hasMore = effectiveVisibleCount < totalItems;
  const remainingCount = Math.max(0, totalItems - effectiveVisibleCount);
  const nextBatchCount = Math.min(stepCount, remainingCount);

  const loadMore = useCallback(() => {
    if (isStepping || visibleCount >= totalItems) return;
    readyForAutoBatchRef.current = false;
    lastBatchScrollYRef.current =
      typeof window !== 'undefined' ? window.scrollY : 0;
    setIsStepping(true);
    if (cooldownRef.current !== null) {
      window.clearTimeout(cooldownRef.current);
    }
    // Jeda ringan agar browser sempat layout/paint & mencegah pemuatan berantai sekaligus
    cooldownRef.current = window.setTimeout(() => {
      setVisibleCount((prev) => Math.min(totalItems, prev + stepCount));
      lastBatchScrollYRef.current =
        typeof window !== 'undefined' ? window.scrollY : 0;
      setIsStepping(false);
      cooldownRef.current = null;
    }, BATCH_STEP_COOLDOWN_MS);
  }, [isStepping, visibleCount, totalItems, stepCount]);

  useEffect(() => {
    return () => {
      if (cooldownRef.current !== null) {
        window.clearTimeout(cooldownRef.current);
      }
    };
  }, []);

  // Buka kunci 1 batch berikutnya hanya setelah pengguna benar-benar menggulir turun
  useEffect(() => {
    if (!autoLoadOnScroll || typeof window === 'undefined') return;

    const recordGesture = () => {
      lastGestureAtRef.current = Date.now();
    };

    const handleScroll = () => {
      if (isStepping || !hasMore) return;
      const isHumanGesture =
        Date.now() - lastGestureAtRef.current <= USER_GESTURE_WINDOW_MS;
      if (!isHumanGesture) {
        lastBatchScrollYRef.current = window.scrollY;
        return;
      }

      const deltaDown = window.scrollY - lastBatchScrollYRef.current;
      if (deltaDown >= MIN_DOWNWARD_SCROLL_PX) {
        readyForAutoBatchRef.current = true;
        if (sentinelIntersectingRef.current) {
          loadMore();
        }
      }
    };

    window.addEventListener('wheel', recordGesture, { passive: true });
    window.addEventListener('touchmove', recordGesture, { passive: true });
    window.addEventListener('pointerdown', recordGesture, { passive: true });
    window.addEventListener('keydown', recordGesture, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('wheel', recordGesture);
      window.removeEventListener('touchmove', recordGesture);
      window.removeEventListener('pointerdown', recordGesture);
      window.removeEventListener('keydown', recordGesture);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [autoLoadOnScroll, hasMore, isStepping, loadMore]);

  // Muat tepat 1 batch saat pengguna benar-benar mencapai bagian bawah daftar produk
  useEffect(() => {
    if (!autoLoadOnScroll || !hasMore || isStepping) {
      sentinelIntersectingRef.current = false;
      return;
    }
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        sentinelIntersectingRef.current = entry.isIntersecting;
        if (entry.isIntersecting && readyForAutoBatchRef.current) {
          loadMore();
        }
      },
      { rootMargin: '0px', threshold: 0.1 }
    );
    observer.observe(el);
    return () => {
      sentinelIntersectingRef.current = false;
      observer.disconnect();
    };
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
