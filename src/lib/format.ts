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
