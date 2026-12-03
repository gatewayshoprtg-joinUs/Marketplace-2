import { OrderStatus } from '../types/marketplace';

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function formatTanggalID(iso: string): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; description: string; colorClass: string }
> = {
  menunggu_konfirmasi: {
    label: 'Menunggu Konfirmasi',
    description: 'Pesanan diterima dan menunggu konfirmasi toko.',
    colorClass: 'text-amber-900 bg-amber-100/90 border-amber-300',
  },
  dikonfirmasi: {
    label: 'Dikonfirmasi',
    description: 'Pesanan & total COD telah dikonfirmasi admin.',
    colorClass: 'text-teal-900 bg-teal-100/90 border-teal-300',
  },
  disiapkan: {
    label: 'Disiapkan',
    description: 'Barang sedang dikemas oleh toko dan tidak bisa dibatalkan.',
    colorClass: 'text-indigo-900 bg-indigo-100/90 border-indigo-300',
  },
  dalam_pengantaran: {
    label: 'Dalam Pengantaran',
    description: 'Kurir sedang menuju alamat Anda. Siapkan uang tunai pas.',
    colorClass: 'text-sky-900 bg-sky-100/90 border-sky-300',
  },
  selesai: {
    label: 'Selesai',
    description: 'Pesanan telah diterima dan pembayaran COD lunas.',
    colorClass: 'text-emerald-900 bg-emerald-100/90 border-emerald-300',
  },
  dibatalkan: {
    label: 'Dibatalkan',
    description: 'Pesanan dibatalkan dan stok dikembalikan.',
    colorClass: 'text-rose-900 bg-rose-100/90 border-rose-300',
  },
};

export interface OrderStatusCardTheme {
  cardClass: string;
  activeCardClass: string;
  accentBarClass: string;
  bannerClass: string;
  headerBgClass: string;
  borderClass: string;
  chevronActiveClass: string;
}

const DEFAULT_ORDER_CARD_THEME: OrderStatusCardTheme = {
  cardClass:
    'bg-gradient-to-br from-stone-50/90 via-white to-stone-50/40 border-zinc-200 hover:border-zinc-300',
  activeCardClass:
    'bg-gradient-to-br from-stone-100/80 via-white to-stone-50 border-zinc-500 ring-2 ring-zinc-400/30 shadow-lg shadow-zinc-900/10',
  accentBarClass: 'bg-zinc-400',
  bannerClass: 'bg-gradient-to-r from-stone-50 to-white border-zinc-200',
  headerBgClass: 'bg-stone-50/80 border-zinc-200/80',
  borderClass: 'border-zinc-200',
  chevronActiveClass: 'text-zinc-700',
};

export const ORDER_STATUS_CARD_THEMES: Record<OrderStatus, OrderStatusCardTheme> = {
  menunggu_konfirmasi: {
    cardClass:
      'bg-gradient-to-br from-amber-50/95 via-white to-amber-50/45 border-amber-200/90 hover:border-amber-300 hover:shadow-md hover:shadow-amber-900/5',
    activeCardClass:
      'bg-gradient-to-br from-amber-100/75 via-amber-50/60 to-white border-amber-500 ring-2 ring-amber-400/35 shadow-lg shadow-amber-900/10',
    accentBarClass: 'bg-amber-500',
    bannerClass: 'bg-gradient-to-r from-amber-50 via-amber-50/45 to-white border-amber-200',
    headerBgClass: 'bg-amber-50/80 border-amber-200/80',
    borderClass: 'border-amber-200/90',
    chevronActiveClass: 'text-amber-700',
  },
  dikonfirmasi: {
    cardClass:
      'bg-gradient-to-br from-teal-50/95 via-white to-teal-50/45 border-teal-200/90 hover:border-teal-300 hover:shadow-md hover:shadow-teal-900/5',
    activeCardClass:
      'bg-gradient-to-br from-teal-100/70 via-teal-50/55 to-white border-teal-600 ring-2 ring-teal-500/30 shadow-lg shadow-teal-900/10',
    accentBarClass: 'bg-teal-600',
    bannerClass: 'bg-gradient-to-r from-teal-50 via-teal-50/45 to-white border-teal-200',
    headerBgClass: 'bg-teal-50/75 border-teal-200/80',
    borderClass: 'border-teal-200/90',
    chevronActiveClass: 'text-teal-700',
  },
  disiapkan: {
    cardClass:
      'bg-gradient-to-br from-indigo-50/95 via-white to-indigo-50/45 border-indigo-200/90 hover:border-indigo-300 hover:shadow-md hover:shadow-indigo-900/5',
    activeCardClass:
      'bg-gradient-to-br from-indigo-100/70 via-indigo-50/55 to-white border-indigo-500 ring-2 ring-indigo-400/35 shadow-lg shadow-indigo-900/10',
    accentBarClass: 'bg-indigo-500',
    bannerClass: 'bg-gradient-to-r from-indigo-50 via-indigo-50/45 to-white border-indigo-200',
    headerBgClass: 'bg-indigo-50/75 border-indigo-200/80',
    borderClass: 'border-indigo-200/90',
    chevronActiveClass: 'text-indigo-700',
  },
  dalam_pengantaran: {
    cardClass:
      'bg-gradient-to-br from-sky-50/95 via-white to-sky-50/45 border-sky-200/90 hover:border-sky-300 hover:shadow-md hover:shadow-sky-900/5',
    activeCardClass:
      'bg-gradient-to-br from-sky-100/75 via-sky-50/60 to-white border-sky-500 ring-2 ring-sky-400/35 shadow-lg shadow-sky-900/10',
    accentBarClass: 'bg-sky-500',
    bannerClass: 'bg-gradient-to-r from-sky-50 via-sky-50/45 to-white border-sky-200',
    headerBgClass: 'bg-sky-50/80 border-sky-200/80',
    borderClass: 'border-sky-200/90',
    chevronActiveClass: 'text-sky-700',
  },
  selesai: {
    cardClass:
      'bg-gradient-to-br from-emerald-50/95 via-white to-emerald-50/45 border-emerald-200/90 hover:border-emerald-300 hover:shadow-md hover:shadow-emerald-900/5',
    activeCardClass:
      'bg-gradient-to-br from-emerald-100/75 via-emerald-50/55 to-white border-emerald-600 ring-2 ring-emerald-500/30 shadow-lg shadow-emerald-900/10',
    accentBarClass: 'bg-emerald-600',
    bannerClass: 'bg-gradient-to-r from-emerald-50 via-emerald-50/45 to-white border-emerald-200',
    headerBgClass: 'bg-emerald-50/80 border-emerald-200/80',
    borderClass: 'border-emerald-200/90',
    chevronActiveClass: 'text-emerald-700',
  },
  dibatalkan: {
    cardClass:
      'bg-gradient-to-br from-rose-50/90 via-white to-rose-50/40 border-rose-200/90 hover:border-rose-300 hover:shadow-md hover:shadow-rose-900/5',
    activeCardClass:
      'bg-gradient-to-br from-rose-100/70 via-rose-50/55 to-white border-rose-500 ring-2 ring-rose-400/30 shadow-lg shadow-rose-900/10',
    accentBarClass: 'bg-rose-500',
    bannerClass: 'bg-gradient-to-r from-rose-50 via-rose-50/45 to-white border-rose-200',
    headerBgClass: 'bg-rose-50/75 border-rose-200/80',
    borderClass: 'border-rose-200/90',
    chevronActiveClass: 'text-rose-700',
  },
};

export function getOrderStatusCardTheme(status: string): OrderStatusCardTheme {
  return (
    (ORDER_STATUS_CARD_THEMES as Record<string, OrderStatusCardTheme>)[status] ??
    DEFAULT_ORDER_CARD_THEME
  );
}


export const SHIPPING_STATUS_META: Record<
  string,
  { label: string; colorClass: string }
> = {
  calculated: {
    label: 'Dihitung Rute Jalan',
    colorClass: 'text-teal-800 bg-teal-50 border-teal-200',
  },
  pending_confirmation: {
    label: 'Perlu Konfirmasi Ongkir',
    colorClass: 'text-amber-700 bg-amber-50 border-amber-200',
  },
  confirmed_by_admin: {
    label: 'Ditetapkan Penjual',
    colorClass: 'text-sky-700 bg-sky-50 border-sky-200',
  },
};

export function buildWhatsAppLink(phone: string, text: string): string | null {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const normalized = digits.startsWith('0') ? '62' + digits.slice(1) : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export const STORE_DAYS_ORDER = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
] as const;

export const DEFAULT_OPERATING_DAYS: string[] = [...STORE_DAYS_ORDER];
export const DEFAULT_OPEN_TIME = '07:00';
export const DEFAULT_CLOSE_TIME = '20:00';

const JS_DAY_TO_ID: Record<number, string> = {
  0: 'Minggu',
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
};

export function formatOperatingDaysSummary(days?: string[]): string {
  const sourceDays = days !== undefined ? days : DEFAULT_OPERATING_DAYS;
  const validSet = new Set(
    sourceDays.filter((d) =>
      (STORE_DAYS_ORDER as readonly string[]).includes(d)
    )
  );
  if (validSet.size === 0) return 'Tutup sementara';
  if (validSet.size === 7) return 'Setiap Hari';

  const ordered = STORE_DAYS_ORDER.filter((d) => validSet.has(d));
  const indices = ordered.map((d) => STORE_DAYS_ORDER.indexOf(d));

  // Group consecutive days into ranges (e.g., Senin – Sabtu)
  const ranges: string[] = [];
  let start = indices[0];
  let end = indices[0];
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] === end + 1) {
      end = indices[i];
    } else {
      ranges.push(
        end - start >= 2
          ? `${STORE_DAYS_ORDER[start]} – ${STORE_DAYS_ORDER[end]}`
          : indices
              .slice(indices.indexOf(start), indices.indexOf(end) + 1)
              .map((idx) => STORE_DAYS_ORDER[idx])
              .join(', ')
      );
      start = indices[i];
      end = indices[i];
    }
  }
  ranges.push(
    end - start >= 2
      ? `${STORE_DAYS_ORDER[start]} – ${STORE_DAYS_ORDER[end]}`
      : ordered
          .filter((d) => {
            const idx = STORE_DAYS_ORDER.indexOf(d);
            return idx >= start && idx <= end;
          })
          .join(', ')
  );
  return ranges.join(', ');
}

function parseTimeToMinutes(hhmm?: string, fallbackMinutes = 0): number {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return fallbackMinutes;
  const [h, m] = hhmm.trim().split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallbackMinutes;
  return h * 60 + m;
}

export function getStoreOperatingStatus(
  config: {
    operating_days?: string[];
    operating_open_time?: string;
    operating_close_time?: string;
  },
  now = new Date()
): {
  isOpen: boolean;
  statusLabel: string;
  daysLabel: string;
  hoursLabel: string;
  scheduleLabel: string;
} {
  const days =
    config.operating_days !== undefined
      ? config.operating_days
      : DEFAULT_OPERATING_DAYS;
  const openTime = config.operating_open_time || DEFAULT_OPEN_TIME;
  const closeTime = config.operating_close_time || DEFAULT_CLOSE_TIME;

  const daysLabel = formatOperatingDaysSummary(days);
  const hoursLabel = `${openTime} – ${closeTime}`;
  const scheduleLabel =
    days.length === 0 ? 'Toko tutup sementara' : `${daysLabel} · ${hoursLabel}`;

  if (days.length === 0) {
    return {
      isOpen: false,
      statusLabel: 'Tutup',
      daysLabel,
      hoursLabel,
      scheduleLabel,
    };
  }

  const todayName = JS_DAY_TO_ID[now.getDay()];
  const isTodayOpen = days.includes(todayName);
  const currentMin = now.getHours() * 60 + now.getMinutes();
  const openMin = parseTimeToMinutes(openTime, 7 * 60);
  const closeMin = parseTimeToMinutes(closeTime, 20 * 60);

  let withinHours = false;
  if (openMin === closeMin) {
    withinHours = true; // 24 jam
  } else if (closeMin > openMin) {
    withinHours = currentMin >= openMin && currentMin < closeMin;
  } else {
    withinHours = currentMin >= openMin || currentMin < closeMin;
  }

  const isOpen = isTodayOpen && withinHours;
  return {
    isOpen,
    statusLabel: isOpen ? 'Buka' : 'Tutup',
    daysLabel,
    hoursLabel,
    scheduleLabel,
  };
}

