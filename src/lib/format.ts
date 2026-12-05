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
  baru: {
    label: 'Baru',
    description: 'Pesanan COD diterima dan menunggu konfirmasi penjual.',
    colorClass: 'text-amber-800 bg-amber-50/90 border-amber-200/80',
  },
  dikonfirmasi: {
    label: 'Dikonfirmasi',
    description: 'Pesanan telah dikonfirmasi dan sedang disiapkan oleh penjual.',
    colorClass: 'text-teal-800 bg-teal-50/90 border-teal-200/80',
  },
  diantar: {
    label: 'Diantar',
    description: 'Pesanan sedang dikirim menuju alamat Anda. Siapkan pembayaran tunai COD.',
    colorClass: 'text-sky-800 bg-sky-50/90 border-sky-200/80',
  },
  selesai: {
    label: 'Selesai',
    description: 'Pesanan telah diterima dan pembayaran COD lunas.',
    colorClass: 'text-emerald-800 bg-emerald-50/90 border-emerald-200/80',
  },
  dibatalkan: {
    label: 'Dibatalkan',
    description: 'Pesanan dibatalkan dan stok dikembalikan.',
    colorClass: 'text-rose-800 bg-rose-50/90 border-rose-200/80',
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
    'bg-white border-zinc-200/80 hover:border-zinc-300/90',
  activeCardClass:
    'bg-stone-50/70 border-zinc-400 ring-1 ring-zinc-300/60 shadow-card',
  accentBarClass: 'bg-zinc-400/70',
  bannerClass: 'bg-stone-50/80 border-zinc-200/80',
  headerBgClass: 'bg-stone-50/70 border-zinc-200/70',
  borderClass: 'border-zinc-200/80',
  chevronActiveClass: 'text-zinc-600',
};

export const ORDER_STATUS_CARD_THEMES: Record<OrderStatus, OrderStatusCardTheme> = {
  baru: {
    cardClass:
      'bg-gradient-to-br from-amber-50/55 via-white to-white border-amber-200/70 hover:border-amber-300/80',
    activeCardClass:
      'bg-amber-50/60 border-amber-400/80 ring-1 ring-amber-300/50 shadow-card',
    accentBarClass: 'bg-amber-400/85',
    bannerClass: 'bg-amber-50/70 border-amber-200/70',
    headerBgClass: 'bg-amber-50/55 border-amber-200/60',
    borderClass: 'border-amber-200/75',
    chevronActiveClass: 'text-amber-700',
  },
  dikonfirmasi: {
    cardClass:
      'bg-gradient-to-br from-teal-50/50 via-white to-white border-teal-200/70 hover:border-teal-300/80',
    activeCardClass:
      'bg-teal-50/55 border-teal-500/70 ring-1 ring-teal-400/40 shadow-card',
    accentBarClass: 'bg-teal-600/80',
    bannerClass: 'bg-teal-50/65 border-teal-200/70',
    headerBgClass: 'bg-teal-50/50 border-teal-200/60',
    borderClass: 'border-teal-200/75',
    chevronActiveClass: 'text-teal-700',
  },
  diantar: {
    cardClass:
      'bg-gradient-to-br from-sky-50/55 via-white to-white border-sky-200/70 hover:border-sky-300/80',
    activeCardClass:
      'bg-sky-50/60 border-sky-400/80 ring-1 ring-sky-300/50 shadow-card',
    accentBarClass: 'bg-sky-500/80',
    bannerClass: 'bg-sky-50/70 border-sky-200/70',
    headerBgClass: 'bg-sky-50/55 border-sky-200/60',
    borderClass: 'border-sky-200/75',
    chevronActiveClass: 'text-sky-700',
  },
  selesai: {
    cardClass:
      'bg-gradient-to-br from-emerald-50/50 via-white to-white border-emerald-200/70 hover:border-emerald-300/80',
    activeCardClass:
      'bg-emerald-50/55 border-emerald-500/70 ring-1 ring-emerald-400/40 shadow-card',
    accentBarClass: 'bg-emerald-600/80',
    bannerClass: 'bg-emerald-50/65 border-emerald-200/70',
    headerBgClass: 'bg-emerald-50/50 border-emerald-200/60',
    borderClass: 'border-emerald-200/75',
    chevronActiveClass: 'text-emerald-700',
  },
  dibatalkan: {
    cardClass:
      'bg-gradient-to-br from-rose-50/45 via-white to-white border-rose-200/70 hover:border-rose-300/80',
    activeCardClass:
      'bg-rose-50/55 border-rose-400/75 ring-1 ring-rose-300/45 shadow-card',
    accentBarClass: 'bg-rose-400/85',
    bannerClass: 'bg-rose-50/65 border-rose-200/70',
    headerBgClass: 'bg-rose-50/50 border-rose-200/60',
    borderClass: 'border-rose-200/75',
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
    label: 'COD Sesuai Rute',
    colorClass: 'text-teal-800 bg-teal-50 border-teal-200',
  },
  pending_confirmation: {
    label: 'Menunggu Konfirmasi',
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

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getWibDateParts(now = new Date()): {
  year: number;
  month: number;
  dayOfMonth: number;
  dayOfWeek: number;
  hours: number;
  minutes: number;
} {
  const wibDate = new Date(now.getTime() + WIB_OFFSET_MS);
  return {
    year: wibDate.getUTCFullYear(),
    month: wibDate.getUTCMonth(),
    dayOfMonth: wibDate.getUTCDate(),
    dayOfWeek: wibDate.getUTCDay(),
    hours: wibDate.getUTCHours(),
    minutes: wibDate.getUTCMinutes(),
  };
}

export function getStartOfTodayWibIso(now = new Date()): string {
  const wib = getWibDateParts(now);
  const startUtcMs =
    Date.UTC(wib.year, wib.month, wib.dayOfMonth, 0, 0, 0, 0) - WIB_OFFSET_MS;
  return new Date(startUtcMs).toISOString();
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
  const hoursLabel = `${openTime} – ${closeTime} WIB`;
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

  const wib = getWibDateParts(now);
  const todayName = JS_DAY_TO_ID[wib.dayOfWeek];
  const yesterdayName = JS_DAY_TO_ID[(wib.dayOfWeek + 6) % 7];
  const currentMin = wib.hours * 60 + wib.minutes;
  const openMin = parseTimeToMinutes(openTime, 7 * 60);
  const closeMin = parseTimeToMinutes(closeTime, 20 * 60);

  let isOpen = false;
  if (openMin === closeMin) {
    isOpen = days.includes(todayName);
  } else if (closeMin > openMin) {
    isOpen =
      days.includes(todayName) &&
      currentMin >= openMin &&
      currentMin < closeMin;
  } else {
    // Jam operasional melewati tengah malam (misal 20:00 - 02:00 WIB)
    if (currentMin >= openMin) {
      isOpen = days.includes(todayName);
    } else if (currentMin < closeMin) {
      isOpen = days.includes(yesterdayName);
    } else {
      isOpen = false;
    }
  }

  return {
    isOpen,
    statusLabel: isOpen ? 'Buka' : 'Tutup',
    daysLabel,
    hoursLabel,
    scheduleLabel,
  };
}
