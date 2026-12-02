import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, ShoppingBag } from 'lucide-react';

export interface BannerSlide {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  venueSlug: string;
  imageUrl: string;
}

const DEFAULT_BANNER_SLIDES: BannerSlide[] = [
  {
    id: 'banner-pasar-inpres',
    kicker: 'Pasar Inpres · Petik Pagi',
    title: 'Bahan Pokok, Sayur & Lauk Segar Setiap Hari',
    subtitle: 'Belanja kebutuhan dapur langsung dari lapak pasar pilihan tanpa antre.',
    ctaLabel: 'Belanja di Pasar Inpres',
    venueSlug: 'pasar-inpres',
    imageUrl: '/src/assets/images/product_sayur_hidroponik_segar_1795863247807.jpg',
  },
  {
    id: 'banner-mall',
    kicker: 'Mall · Koleksi Gerai Resmi',
    title: 'Fashion Kasual, Skincare BPOM & Gadget',
    subtitle: 'Produk pilihan mall mulai dari sneakers, audio wireless hingga perawatan kulit.',
    ctaLabel: 'Lihat Produk Mall',
    venueSlug: 'mall',
    imageUrl: '/src/assets/images/mall_fashion_sneakers_1796029098613.jpg',
  },
  {
    id: 'banner-rombengan',
    kicker: 'Rombengan · Kurasi Cuci Bersih',
    title: 'Thrift Denim, Flanel & Tas Preloved Hemat',
    subtitle: 'Barang pilihan kondisi terawat, wangi, dan siap pakai dengan harga terjangkau.',
    ctaLabel: 'Berburu di Rombengan',
    venueSlug: 'rombengan',
    imageUrl: '/src/assets/images/rombengan_tas_sepatu_1796096389423.jpg',
  },
  {
    id: 'banner-kuliner',
    kicker: 'Kuliner & Jajanan · Siap Santap',
    title: 'Lauk Hangat & Kotak Jajanan Pasar Pagi',
    subtitle: 'Pesan paket ayam bakar, nasi campur hingga aneka kue tradisional.',
    ctaLabel: 'Pesan Kuliner',
    venueSlug: 'kuliner',
    imageUrl: '/src/assets/images/kuliner_ayam_bakar_1796096389342.jpg',
  },
  {
    id: 'banner-minimarket-kios',
    kicker: 'Mini Market & Kios · Antar Cepat',
    title: 'Minuman Dingin, Camilan & Sembako Eceran',
    subtitle: 'Solusi cepat untuk stok rumah tangga dan kebutuhan mendadak harian.',
    ctaLabel: 'Cek Mini Market',
    venueSlug: 'mini-market',
    imageUrl: '/src/assets/images/minimarket_drinks_snacks_1796029101484.jpg',
  },
];

interface PromoBannerCarouselProps {
  slides?: BannerSlide[];
  onSelectVenue: (venueSlug: string) => void;
}

export const PromoBannerCarousel: React.FC<PromoBannerCarouselProps> = ({
  slides = DEFAULT_BANNER_SLIDES,
  onSelectVenue,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const dragStateRef = useRef<{
    isDown: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({
    isDown: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const scrollToSlide = useCallback(
    (index: number) => {
      const track = trackRef.current;
      if (!track || slides.length === 0) return;
      const clamped = ((index % slides.length) + slides.length) % slides.length;
      track.scrollTo({
        left: clamped * track.clientWidth,
        behavior: 'smooth',
      });
      setActiveIndex(clamped);
    },
    [slides.length]
  );

  useEffect(() => {
    if (paused || slides.length <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      const track = trackRef.current;
      if (!track) return;
      const current =
        track.clientWidth > 0
          ? Math.round(track.scrollLeft / track.clientWidth)
          : activeIndex;
      const next = (current + 1) % slides.length;
      track.scrollTo({
        left: next * track.clientWidth,
        behavior: 'smooth',
      });
      setActiveIndex(next);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, slides.length, activeIndex]);

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;
    const idx = Math.round(track.scrollLeft / track.clientWidth);
    const clamped = Math.max(0, Math.min(slides.length - 1, idx));
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    setPaused(true);
    dragStateRef.current = {
      isDown: true,
      startX: e.pageX,
      startScrollLeft: track.scrollLeft,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    const st = dragStateRef.current;
    if (!track || !st.isDown) return;
    const dx = e.pageX - st.startX;
    if (Math.abs(dx) > 6) {
      st.moved = true;
    }
    track.scrollLeft = st.startScrollLeft - dx;
  };

  const endMouseDrag = () => {
    if (!dragStateRef.current.isDown) return;
    dragStateRef.current.isDown = false;
    setPaused(false);
    const track = trackRef.current;
    if (track && track.clientWidth > 0) {
      const nearest = Math.round(track.scrollLeft / track.clientWidth);
      scrollToSlide(nearest);
    }
  };

  return (
    <div
      className="group relative rounded-2xl overflow-hidden border border-white/15 bg-teal-950/50 shadow-sm"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        endMouseDrag();
        setPaused(false);
      }}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="Banner promo dan tujuan belanja"
    >
      {/* Track Geser Horizontal (Touch Swipe + Mouse Drag + Snap) */}
      <div
        ref={trackRef}
        onScroll={handleScroll}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={endMouseDrag}
        className="flex w-full overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar touch-pan-x cursor-grab active:cursor-grabbing select-none"
      >
        {slides.map((slide) => {
          const imgFailed = Boolean(failedImages[slide.id]);
          return (
            <div
              key={slide.id}
              className="relative w-full shrink-0 snap-center h-56 sm:h-64 md:h-[252px] lg:h-[280px]"
            >
              {slide.imageUrl && !imgFailed ? (
                <img
                  src={slide.imageUrl}
                  alt={slide.title}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [slide.id]: true }))
                  }
                  className="w-full h-full object-cover pointer-events-none"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-teal-900 to-teal-950">
                  <ShoppingBag className="w-12 h-12 text-teal-200/70" />
                </div>
              )}

              {/* contrast scrim */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15 flex flex-col justify-end p-4 sm:p-5 pb-11 sm:pb-12">
                <p className="text-[11px] font-semibold tracking-wide text-teal-200 truncate">
                  {slide.kicker}
                </p>
                <h2 className="mt-1 font-display text-base sm:text-xl font-bold text-white leading-snug line-clamp-2 [text-wrap:balance]">
                  {slide.title}
                </h2>
                <p className="mt-1 text-xs text-white/85 line-clamp-2 sm:line-clamp-1 max-w-lg leading-relaxed">
                  {slide.subtitle}
                </p>
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (dragStateRef.current.moved) return;
                      onSelectVenue(slide.venueSlug);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-zinc-900 hover:bg-teal-50 transition-colors min-h-[40px] whitespace-nowrap"
                  >
                    <span>{slide.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tombol Geser Kiri / Kanan (Desktop/Tablet; Mobile pakai geser sentuh) */}
      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => scrollToSlide(activeIndex - 1)}
            aria-label="Banner sebelumnya"
            className="hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm border border-white/20 hover:bg-black/65 transition-all md:opacity-75 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollToSlide(activeIndex + 1)}
            aria-label="Banner berikutnya"
            className="hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm border border-white/20 hover:bg-black/65 transition-all md:opacity-75 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {/* Indikator Slide di Bawah */}
          <div
            className="absolute bottom-3 left-4 sm:left-5 right-4 flex items-center justify-between gap-3 pointer-events-none"
          >
            <div className="flex items-center gap-1.5 pointer-events-auto">
              {slides.map((s, idx) => {
                const active = idx === activeIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => scrollToSlide(idx)}
                    aria-label={`Tampilkan banner ${idx + 1}: ${s.title}`}
                    aria-current={active ? 'true' : undefined}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      active
                        ? 'w-6 bg-white'
                        : 'w-2 bg-white/45 hover:bg-white/75'
                    }`}
                  />
                );
              })}
            </div>
            <span className="text-[11px] font-mono text-white/75 tabular-nums">
              {activeIndex + 1}/{slides.length}
            </span>
          </div>
        </>
      )}
    </div>
  );
};
