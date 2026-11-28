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
    colorClass: 'text-amber-700 bg-amber-50 border-amber-200',
  },
  dikonfirmasi: {
    label: 'Dikonfirmasi',
    description: 'Pesanan & total COD telah dikonfirmasi admin.',
    colorClass: 'text-orange-700 bg-orange-50 border-orange-200',
  },
  disiapkan: {
    label: 'Disiapkan',
    description: 'Barang sedang dikemas oleh toko dan tidak bisa dibatalkan.',
    colorClass: 'text-indigo-700 bg-indigo-50 border-indigo-200',
  },
  dalam_pengantaran: {
    label: 'Dalam Pengantaran',
    description: 'Kurir sedang menuju alamat Anda. Siapkan uang tunai pas.',
    colorClass: 'text-cyan-700 bg-cyan-50 border-cyan-200',
  },
  selesai: {
    label: 'Selesai',
    description: 'Pesanan telah diterima dan pembayaran COD lunas.',
    colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  dibatalkan: {
    label: 'Dibatalkan',
    description: 'Pesanan dibatalkan dan stok dikembalikan.',
    colorClass: 'text-rose-700 bg-rose-50 border-rose-200',
  },
};

export const SHIPPING_STATUS_META: Record<
  string,
  { label: string; colorClass: string }
> = {
  calculated: {
    label: 'Dihitung Rute Jalan',
    colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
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

