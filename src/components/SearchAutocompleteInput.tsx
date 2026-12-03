import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  Clock,
  Layers,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { Category, Product, ShoppingVenue } from '../types/marketplace';
import { formatRupiah } from '../lib/format';
import { getProductDisplayPrice } from '../lib/variants';
import { resolveProductVenueSlug } from '../lib/venues';
import { CategoryIcon } from './CategoryIcon';

const RECENT_SEARCHES_KEY = 'pasar_lokal_recent_searches_v1';
const MAX_RECENT_SEARCHES = 5;

/**
 * Kamus kata kunci terkait populer di pasar/minimarket lokal Indonesia.
 * Membantu pembeli yang mengetik merek atau istilah populer (misal "Dancow",
 * "Indomie", "Sunlight") agar langsung melihat tulisan terkait & produk sejenis.
 */
const RELATED_TERM_MAP: Record<string, string[]> = {
  dancow: [
    'Susu Dancow',
    'Susu UHT Segar',
    'Susu Kental Manis',
    'Minuman & Susu',
    'Telur & Susu',
  ],
  susu: [
    'Susu UHT Segar',
    'Susu Kental Manis',
    'Kopi Susu Gula Aren',
    'Minuman & Susu',
    'Telur & Susu',
  ],
  indomilk: ['Susu UHT Segar', 'Susu Kental Manis', 'Minuman & Susu'],
  ultramilk: ['Susu UHT Segar', 'Minuman & Susu'],
  frisian: ['Susu Kental Manis', 'Susu UHT Segar', 'Minuman & Susu'],
  milo: ['Susu UHT Segar', 'Kopi & Minuman Sachet', 'Minuman & Susu'],
  indomie: ['Paket Mie Instan', 'Mie Instan & Garam', 'Sembako Eceran'],
  mie: ['Paket Mie Instan', 'Sembako Eceran', 'Keperluan Mendadak'],
  sedap: ['Paket Mie Instan', 'Sembako Eceran'],
  sedaap: ['Paket Mie Instan', 'Sembako Eceran'],
  beras: ['Beras Pandan Wangi', 'Beras Eceran 2 kg', 'Bahan Pokok'],
  pandan: ['Beras Pandan Wangi Lokal', 'Bahan Pokok'],
  minyak: ['Minyak Goreng Sawit 2L', 'Paket Minyak Goreng 1L', 'Bahan Pokok'],
  bimoli: ['Minyak Goreng Sawit', 'Paket Minyak Goreng 1L', 'Bahan Pokok'],
  gula: ['Gula Pasir 1 kg', 'Tepung Terigu & Gula', 'Kopi Susu Gula Aren'],
  tepung: ['Tepung Terigu Serbaguna', 'Bahan Pokok'],
  telur: ['Telur Ayam Negeri', 'Telur Ayam Kampung', 'Telur Ayam Eceran'],
  ayam: [
    'Potongan Ayam Broiler',
    'Paket Ayam Bakar Madu',
    'Telur Ayam Negeri',
    'Daging & Ayam',
  ],
  daging: ['Daging Sapi Has Dalam', 'Nasi Campur Rendang', 'Daging & Ayam'],
  ikan: ['Ikan Kembung Segar', 'Paket Ikan Nila Goreng', 'Daging & Ayam'],
  sayur: ['Pakcoy & Sawi Hidroponik', 'Bayam Hijau & Kangkung', 'Sayur Segar'],
  cabai: ['Cabai Merah Keriting', 'Bawang Merah Brebes', 'Bumbu Dapur'],
  bawang: ['Bawang Merah Brebes', 'Bawang Putih Kating', 'Bumbu Dapur'],
  kopi: ['Kopi Bubuk Sachet', 'Kopi Susu Gula Aren', 'Kopi & Minuman Sachet'],
  kapal: ['Kopi Bubuk Sachet', 'Kopi & Minuman Sachet'],
  teh: ['Teh Hijau & Jus Jeruk', 'Teh Melati', 'Minuman & Susu'],
  air: ['Air Mineral 600 ml', 'Minuman & Susu'],
  aqua: ['Air Mineral Kemasan 600 ml', 'Minuman & Susu'],
  snack: ['Keripik Kentang Panggang', 'Biskuit Cokelat & Wafer', 'Snack & Camilan'],
  keripik: ['Keripik Kentang Panggang', 'Snack & Camilan'],
  roti: ['Roti Tawar Kupas', 'Jajanan Pasar & Kue'],
  kue: ['Kotak Jajanan Pasar', 'Jajanan Pasar & Kue'],
  sabun: ['Sabun Cuci Piring', 'Paket Tisu & Sabun Cair', 'Kebersihan & Rumah'],
  sunlight: ['Sabun Cuci Piring Jeruk Nipis', 'Kebersihan & Rumah'],
  rinso: ['Deterjen Cair Konsentrat', 'Kebersihan & Rumah'],
  deterjen: ['Deterjen Cair Konsentrat + Pewangi', 'Kebersihan & Rumah'],
  pasta: ['Pasta Gigi Herbal & Sikat Gigi', 'Kebersihan & Rumah'],
  pepsodent: ['Pasta Gigi Herbal & Sikat Gigi', 'Kebersihan & Rumah'],
  jaket: ['Jaket Denim Vintage', 'Jaket Windbreaker Parasut', 'Jaket & Denim Thrift'],
  hoodie: ['Hoodie Fleece Tebal', 'Jaket & Denim Thrift'],
  kemeja: ['Kemeja Linen Lengan Pendek', 'Kemeja Flanel Kotak', 'Fashion & Tas'],
  kaos: ['Kaos Oversize Katun Vintage', 'Kemeja & Flanel Preloved'],
  sepatu: ['Sneakers Kanvas Minimalis', 'Sepatu Sneakers Retro', 'Tas & Sepatu Second'],
  sneakers: ['Sneakers Kanvas Minimalis', 'Sepatu Sneakers Retro'],
  tas: ['Tote Bag Kulit', 'Tas Selempang Kanvas', 'Ransel Daypack Outdoor'],
  skincare: ['Paket Serum Wajah', 'Sunscreen Gel SPF 50', 'Micellar Water'],
  sunscreen: ['Sunscreen Gel SPF 50 PA++++', 'Kecantikan & Skincare'],
  serum: ['Paket Serum Wajah & Pelembap', 'Kecantikan & Skincare'],
  headphone: ['Headphone Wireless ANC', 'Elektronik & Gadget'],
  powerbank: ['Power Bank 10.000 mAh', 'Elektronik & Gadget'],
  speaker: ['Speaker Bluetooth Portable', 'Elektronik & Gadget'],
};

interface SearchAutocompleteInputProps {
  value: string;
  onChange: (q: string) => void;
  products: Product[];
  categories: Category[];
  venues: ShoppingVenue[];
  activeVenueName?: string;
  placeholder?: string;
  compact?: boolean;
  isVisible?: boolean;
  rightSlot?: React.ReactNode;
  inputContainerRef?: React.RefObject<HTMLDivElement | null>;
  onSelectProduct: (product: Product) => void;
  onSelectKeyword: (keyword: string) => void;
  onSelectCategory?: (categorySlug: string, venueSlug?: string) => void;
  onSubmitSearch?: (query: string) => void;
}

function readRecentSearches(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return readRecentSearches();
  const prev = readRecentSearches().filter(
    (t) => t.toLowerCase() !== clean.toLowerCase()
  );
  const next = [clean, ...prev].slice(0, MAX_RECENT_SEARCHES);
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Abaikan kuota penuh
  }
  return next;
}

function removeRecentSearch(term: string): string[] {
  const next = readRecentSearches().filter(
    (t) => t.toLowerCase() !== term.toLowerCase()
  );
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Abaikan
  }
  return next;
}

function clearAllRecentSearches(): string[] {
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Abaikan
  }
  return [];
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lowerText = text.toLowerCase();
  const lowerQuery = q.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return <>{text}</>;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + q.length);
  const after = text.slice(idx + q.length);
  return (
    <>
      {before}
      <mark className="bg-brand-soft text-brand-deep font-bold rounded-[3px] px-0.5">
        {match}
      </mark>
      {after}
    </>
  );
}

export const SearchAutocompleteInput: React.FC<SearchAutocompleteInputProps> = ({
  value,
  onChange,
  products,
  categories,
  venues,
  activeVenueName,
  placeholder,
  compact = false,
  isVisible = true,
  rightSlot,
  inputContainerRef,
  onSelectProduct,
  onSelectKeyword,
  onSelectCategory,
  onSubmitSearch,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    readRecentSearches()
  );

  // Tutup dropdown otomatis jika bar sticky menghilang saat scroll
  useEffect(() => {
    if (!isVisible && isOpen) {
      setIsOpen(false);
    }
  }, [isVisible, isOpen]);

  // Tutup dropdown saat klik/sentuh di luar kotak pencarian atau tekan Escape
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // Indeks pencarian ringan dibuat sekali saat katalog berubah
  const searchIndex = useMemo(() => {
    const venueMap: Record<string, string> = {};
    venues.forEach((v) => {
      venueMap[v.slug] = v.name;
    });
    const categoryIconMap: Record<string, string> = {};
    categories.forEach((c) => {
      categoryIconMap[c.id] = c.icon_name;
    });

    const indexedProducts = products.map((p) => {
      const venueSlug = resolveProductVenueSlug(p, categories);
      const venueName = venueMap[venueSlug] || '';
      const variantText = Array.isArray(p.variants)
        ? p.variants.map((v) => v.name).join(' ')
        : '';
      const nameLower = p.name.toLowerCase();
      const catLower = (p.category_name || '').toLowerCase();
      const venueLower = venueName.toLowerCase();
      const descLower = (p.description || '').toLowerCase();
      const variantLower = variantText.toLowerCase();
      return {
        product: p,
        venueName,
        venueSlug,
        iconName: categoryIconMap[p.category_id || ''],
        nameLower,
        catLower,
        venueLower,
        descLower,
        variantLower,
        combined: `${nameLower} ${catLower} ${venueLower} ${variantLower} ${descLower}`,
      };
    });

    // Kata kunci populer dinamis dari produk unggulan / terlaris
    const popularKeywords: string[] = [];
    const seen = new Set<string>();
    const topProducts = [...products]
      .sort((a, b) => (b.sold_count || 0) - (a.sold_count || 0))
      .slice(0, 10);
    for (const p of topProducts) {
      const shortPhrase = p.name.split(/\s+/).slice(0, 3).join(' ').replace(/[,&+]+$/, '');
      const key = shortPhrase.toLowerCase();
      if (shortPhrase.length >= 3 && !seen.has(key)) {
        seen.add(key);
        popularKeywords.push(shortPhrase);
      }
      if (popularKeywords.length >= 6) break;
    }

    return { indexedProducts, popularKeywords, venueMap };
  }, [products, categories, venues]);

  // Hitung saran tulisan terkait, kategori terkait, dan produk terkait
  const suggestions = useMemo(() => {
    const raw = value.trim();
    const q = raw.toLowerCase();

    if (!q) {
      return {
        keywords: [] as string[],
        matchedCategories: [] as Category[],
        matchedProducts: [] as Array<{
          product: Product;
          venueName: string;
          iconName?: string;
        }>,
        hasSemanticExpansion: false,
      };
    }

    const tokens = q.split(/\s+/).filter(Boolean);

    // 1. Cari ekspansi istilah terkait (misal "Dancow" -> "Susu UHT", "Minuman & Susu")
    const semanticTerms: string[] = [];
    Object.entries(RELATED_TERM_MAP).forEach(([key, related]) => {
      if (
        key === q ||
        key.startsWith(q) ||
        q.startsWith(key) ||
        (q.length >= 3 && key.includes(q)) ||
        tokens.some((t) => t.length >= 3 && (key.startsWith(t) || t === key))
      ) {
        related.forEach((term) => {
          if (!semanticTerms.includes(term)) {
            semanticTerms.push(term);
          }
        });
      }
    });

    // 2. Skor produk langsung + produk terkait via istilah semantik
    const directScored: Array<{
      entry: (typeof searchIndex.indexedProducts)[number];
      score: number;
    }> = [];
    const semanticScored: Array<{
      entry: (typeof searchIndex.indexedProducts)[number];
      score: number;
    }> = [];

    for (const entry of searchIndex.indexedProducts) {
      let score = 0;
      if (entry.nameLower.startsWith(q)) score += 120;
      else if (entry.nameLower.split(/\s+/).some((w) => w.startsWith(q))) score += 95;
      else if (entry.nameLower.includes(q)) score += 75;

      if (entry.variantLower.includes(q)) score += 55;
      if (entry.catLower.includes(q)) score += 45;
      if (entry.venueLower.includes(q)) score += 30;
      if (entry.descLower.includes(q)) score += 20;

      if (score === 0 && tokens.length > 1) {
        const allTokensMatch = tokens.every((t) => entry.combined.includes(t));
        if (allTokensMatch) score += 50;
      }

      if (score > 0) {
        directScored.push({
          entry,
          score: score + (entry.product.is_featured ? 4 : 0),
        });
      } else if (semanticTerms.length > 0) {
        let semScore = 0;
        for (const term of semanticTerms) {
          const termTokens = term
            .toLowerCase()
            .split(/\s+/)
            .filter((t) => t.length >= 3 && t !== 'dan');
          for (const tt of termTokens) {
            if (entry.nameLower.includes(tt)) semScore += 25;
            else if (entry.catLower.includes(tt)) semScore += 18;
            else if (entry.descLower.includes(tt)) semScore += 8;
          }
        }
        if (semScore > 0) {
          semanticScored.push({ entry, score: semScore });
        }
      }
    }

    directScored.sort((a, b) => b.score - a.score);
    semanticScored.sort((a, b) => b.score - a.score);

    const combinedProducts =
      directScored.length > 0 ? directScored : semanticScored;

    const matchedProducts = combinedProducts.slice(0, 5).map(({ entry }) => ({
      product: entry.product,
      venueName: entry.venueName,
      iconName: entry.iconName,
    }));

    // 3. Kategori terkait
    const matchedCategories = categories
      .filter((c) => {
        const cName = c.name.toLowerCase();
        if (cName.includes(q)) return true;
        return semanticTerms.some((term) => cName.includes(term.toLowerCase()));
      })
      .slice(0, 3);

    // 4. Susun daftar "Tulisan Terkait" yang unik & relevan
    const keywordList: string[] = [];
    const seenKw = new Set<string>();
    const addKeyword = (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (seenKw.has(lower)) return;
      seenKw.add(lower);
      keywordList.push(clean);
    };

    // Tambahkan nama produk yang cocok langsung sebagai tulisan terkait
    for (const { entry } of directScored.slice(0, 4)) {
      addKeyword(entry.product.name);
    }

    // Tambahkan istilah semantik terkait yang benar-benar ada produknya di katalog
    // (misal saat mengetik "Dancow" -> tampilkan "Susu UHT Segar", "Susu Kental Manis", "Minuman & Susu")
    for (const term of semanticTerms) {
      if (keywordList.length >= 6) break;
      const termLower = term.toLowerCase();
      const termTokens = termLower
        .split(/\s+/)
        .filter((t) => t.length >= 2 && t !== 'dan');
      const hasCatalogMatch =
        categories.some((c) => c.name.toLowerCase().includes(termLower)) ||
        searchIndex.indexedProducts.some(
          (entry) =>
            entry.nameLower.includes(termLower) ||
            entry.catLower.includes(termLower) ||
            (termTokens.length > 0 &&
              termTokens.every((tt) => entry.combined.includes(tt)))
        );
      if (hasCatalogMatch) {
        addKeyword(term);
      }
    }

    // Tambahkan kategori yang cocok
    for (const cat of matchedCategories) {
      if (keywordList.length >= 6) break;
      addKeyword(cat.name);
    }

    // Tambahkan judul produk dari hasil semantik jika slot masih tersedia
    if (keywordList.length < 5) {
      for (const { entry } of semanticScored.slice(0, 4)) {
        if (keywordList.length >= 6) break;
        addKeyword(entry.product.name);
      }
    }

    return {
      keywords: keywordList.slice(0, 6),
      matchedCategories,
      matchedProducts,
      hasSemanticExpansion: directScored.length === 0 && semanticScored.length > 0,
    };
  }, [value, searchIndex, categories]);

  const commitKeyword = (keyword: string) => {
    const clean = keyword.trim();
    if (!clean) return;
    setRecentSearches(saveRecentSearch(clean));
    onSelectKeyword(clean);
    setIsOpen(false);
    inputRef.current?.blur();
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = value.trim();
    if (clean) {
      setRecentSearches(saveRecentSearch(clean));
    }
    setIsOpen(false);
    inputRef.current?.blur();
    onSubmitSearch?.(clean);
  };

  const handleClear = () => {
    onChange('');
    inputRef.current?.focus();
    setIsOpen(true);
  };

  const showEmptyPrompt = !value.trim();
  const hasAnythingToShow = showEmptyPrompt
    ? recentSearches.length > 0 || searchIndex.popularKeywords.length > 0
    : suggestions.keywords.length > 0 ||
      suggestions.matchedProducts.length > 0 ||
      suggestions.matchedCategories.length > 0;

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div
        ref={inputContainerRef}
        className={
          compact
            ? 'relative flex items-center'
            : 'bg-white rounded-[14px] p-1 flex items-center gap-1.5 shadow-card ring-1 ring-black/[0.06] focus-within:ring-2 focus-within:ring-[var(--brand)]/40 transition-shadow duration-150'
        }
      >
        <form onSubmit={handleSubmit} className="flex flex-1 items-center min-w-0">
          {compact ? (
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          ) : (
            <Search className="w-[18px] h-[18px] text-zinc-400 ml-2.5 shrink-0" />
          )}

          <input
            ref={inputRef}
            type="search"
            value={value}
            onFocus={() => setIsOpen(true)}
            onClick={() => setIsOpen(true)}
            onChange={(e) => {
              onChange(e.target.value);
              if (!isOpen) setIsOpen(true);
            }}
            placeholder={
              placeholder ||
              (activeVenueName
                ? `Cari di ${activeVenueName}...`
                : 'Cari produk...')
            }
            aria-label="Cari produk"
            aria-expanded={isOpen && hasAnythingToShow}
            aria-autocomplete="list"
            className={
              compact
                ? 'w-full h-10 bg-stone-100 rounded-xl pl-9 pr-9 py-1.5 text-[14px] text-zinc-900 placeholder:text-zinc-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[var(--brand)] [&::-webkit-search-cancel-button]:hidden'
                : 'flex-1 min-w-0 min-h-[42px] bg-transparent px-2.5 py-2 text-[14px] text-zinc-900 placeholder:text-zinc-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden'
            }
          />

          {value.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Hapus kata pencarian"
              className={
                compact
                  ? 'absolute right-1 top-1/2 -translate-y-1/2 flex h-8 w-8 after:absolute after:-inset-1 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/70'
                  : 'relative after:absolute after:-inset-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-stone-100 mr-0.5'
              }
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </form>

        {rightSlot}
      </div>

      {/* Dropdown Tulisan Terkait & Saran Cepat */}
      {isOpen && isVisible && hasAnythingToShow && (
        <div
          role="listbox"
          aria-label="Saran pencarian terkait"
          className={
            compact
              ? 'fixed left-4 right-4 top-[calc(env(safe-area-inset-top,0px)+3.85rem)] z-50 rounded-2xl bg-white border border-zinc-200 shadow-lift overflow-hidden max-h-[58dvh] overflow-y-auto overscroll-contain text-zinc-900'
              : 'absolute left-0 right-0 top-[calc(100%+0.45rem)] z-50 rounded-2xl bg-white border border-zinc-200 shadow-lift overflow-hidden max-h-[58dvh] overflow-y-auto overscroll-contain text-zinc-900'
          }
        >
          {showEmptyPrompt ? (
            <div className="p-3.5 space-y-3.5">
              {recentSearches.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      <Clock className="w-3.5 h-3.5" />
                      Pencarian Terakhir
                    </span>
                    <button
                      type="button"
                      onClick={() => setRecentSearches(clearAllRecentSearches())}
                      className="min-h-[36px] px-2 text-[11px] font-semibold text-zinc-500 hover:text-rose-600"
                    >
                      Hapus
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentSearches.map((term) => (
                      <div
                        key={term}
                        className="inline-flex items-center rounded-lg border border-zinc-200 bg-stone-50 text-[13px] font-medium text-zinc-800 overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => commitKeyword(term)}
                          className="min-h-[40px] px-3 py-1.5 hover:bg-brand-soft hover:text-brand-deep transition-colors duration-150"
                        >
                          {term}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecentSearches(removeRecentSearch(term))}
                          aria-label={`Hapus ${term}`}
                          className="min-h-[40px] px-2 py-1.5 text-zinc-400 hover:text-rose-600 hover:bg-stone-100"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {searchIndex.popularKeywords.length > 0 && (
                <div className="space-y-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    Banyak Dicari Pembeli
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {searchIndex.popularKeywords.map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => commitKeyword(kw)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--brand)]/25 bg-brand-soft px-3 py-1.5 text-[13px] font-semibold text-brand-deep hover:brightness-95 transition-all duration-150"
                      >
                        <Search className="w-3.5 h-3.5 text-brand shrink-0" />
                        <span>{kw}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {/* Baris Aksi Cari Kata Persis */}
              <button
                type="button"
                onClick={() => commitKeyword(value)}
                className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-left bg-brand-soft/60 hover:bg-brand-soft transition-colors duration-150"
              >
                <span className="flex items-center gap-2.5 min-w-0 text-[13px] sm:text-[14px] font-semibold text-brand-deep">
                  <Search className="w-4 h-4 text-brand shrink-0" />
                  <span className="truncate">
                    Cari &ldquo;{value.trim()}&rdquo;
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-brand-deep shrink-0">
                  Lihat semua
                </span>
              </button>

              {/* Seksi 1: Tulisan Terkait */}
              {suggestions.keywords.length > 0 && (
                <div className="py-1.5">
                  <p className="px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Tulisan Terkait
                  </p>
                  <ul>
                    {suggestions.keywords.map((kw) => (
                      <li key={kw}>
                        <button
                          type="button"
                          onClick={() => commitKeyword(kw)}
                          className="w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-[13px] sm:text-[14px] text-zinc-800 hover:bg-stone-50 active:bg-stone-100 transition-colors duration-150 min-h-[44px]"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            <span className="truncate">
                              <HighlightMatch text={kw} query={value} />
                            </span>
                          </span>
                          <ArrowUpLeft className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Seksi 2: Kategori Terkait */}
              {suggestions.matchedCategories.length > 0 && onSelectCategory && (
                <div className="px-3.5 py-2.5 space-y-1.5 bg-stone-50/50">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Kategori Terkait
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.matchedCategories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          onSelectCategory(cat.slug, cat.venue_slug);
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-[13px] font-semibold text-zinc-800 hover:border-[var(--brand)] hover:text-brand-deep transition-colors duration-150"
                      >
                        <Tag className="w-3.5 h-3.5 text-brand shrink-0" />
                        <span>
                          <HighlightMatch text={cat.name} query={value} />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Seksi 3: Produk Terkait */}
              {suggestions.matchedProducts.length > 0 && (
                <div className="py-1.5">
                  <p className="px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    {suggestions.hasSemanticExpansion
                      ? 'Produk Sejenis di Katalog'
                      : 'Produk Terkait'}
                  </p>
                  <ul>
                    {suggestions.matchedProducts.map(({ product, venueName, iconName }) => {
                      const priceInfo = getProductDisplayPrice(product);
                      const hasVar =
                        Array.isArray(product.variants) &&
                        product.variants.some((v) => v.is_active !== false);
                      return (
                        <li key={product.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setRecentSearches(saveRecentSearch(product.name));
                              setIsOpen(false);
                              onSelectProduct(product);
                            }}
                            className="w-full min-h-[48px] flex items-center gap-3 px-3.5 py-2 text-left hover:bg-stone-50 active:bg-stone-100 transition-colors duration-150"
                          >
                            <div className="h-10 w-10 rounded-lg border border-zinc-200 bg-stone-100 overflow-hidden shrink-0 flex items-center justify-center">
                              {product.image_url ? (
                                <img
                                  src={product.image_url}
                                  alt={product.name}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <CategoryIcon
                                  iconName={iconName}
                                  className="w-4 h-4 text-brand-deep"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[13px] sm:text-[14px] font-semibold text-zinc-900 truncate">
                                <HighlightMatch text={product.name} query={value} />
                              </p>
                              <p className="text-[11px] text-zinc-500 truncate flex items-center gap-1.5">
                                <span>
                                  {venueName} · {product.category_name || 'Produk'}
                                </span>
                                {hasVar && (
                                  <span className="inline-flex items-center gap-0.5 text-brand-deep font-semibold">
                                    <Layers className="w-3 h-3" />
                                    Varian
                                  </span>
                                )}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-[13px] font-bold text-brand-deep tabular-nums whitespace-nowrap">
                                {priceInfo.hasRange ? 'Mulai ' : ''}
                                {formatRupiah(priceInfo.minPrice)}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
