import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  Palette,
  Truck,
  Upload,
} from 'lucide-react';
import { StoreSettingsAdmin } from '../../types/marketplace';
import { MapPinPicker } from '../MapPinPicker';
import { StoreLogo } from '../StoreLogo';
import {
  ResolvedIndonesiaAddress,
  describeGeolocationError,
  getAccurateGpsCoordinates,
  isGeolocationBlockedByPolicy,
  reverseGeocodeIndonesia,
} from '../../lib/indonesiaRegions';
import { compressImageFile } from '../../lib/imageCompression';
import {
  DEFAULT_CLOSE_TIME,
  DEFAULT_OPEN_TIME,
  DEFAULT_OPERATING_DAYS,
  STORE_DAYS_ORDER,
  formatRupiah,
  getStoreOperatingStatus,
} from '../../lib/format';

interface AdminSettingsViewProps {
  settings: StoreSettingsAdmin;
  onChangeSettings: React.Dispatch<React.SetStateAction<StoreSettingsAdmin>>;
  onSaveSettings: (e: React.FormEvent) => Promise<void>;
  onNotifyError: (msg: string) => void;
  onNotifySuccess: (msg: string) => void;
}

const COLOR_PRESETS = ['#EA580C', '#0F766E', '#1D4ED8', '#B91C1C', '#0F172A'];

export const AdminSettingsView: React.FC<AdminSettingsViewProps> = ({
  settings,
  onChangeSettings,
  onSaveSettings,
  onNotifyError,
  onNotifySuccess,
}) => {
  const hasValidCoords =
    settings.latitude !== null &&
    settings.longitude !== null &&
    Number.isFinite(settings.latitude) &&
    Number.isFinite(settings.longitude);
  const [storePinConfirmed, setStorePinConfirmed] = useState(hasValidCoords);
  const prevHasCoordsRef = useRef(hasValidCoords);
  const [simDistanceKm, setSimDistanceKm] = useState(4.2);
  const [saving, setSaving] = useState(false);
  const [quickGpsBusy, setQuickGpsBusy] = useState(false);
  const [quickGpsBlockedByFrame, setQuickGpsBlockedByFrame] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!prevHasCoordsRef.current && hasValidCoords) {
      setStorePinConfirmed(true);
    }
    prevHasCoordsRef.current = hasValidCoords;
  }, [hasValidCoords]);

  const billedSimKm = settings.round_up_km
    ? Math.max(1, Math.ceil(simDistanceKm))
    : simDistanceKm;
  const simulatedFee =
    settings.base_shipping_fee_idr +
    Math.round(billedSimKm * settings.per_km_fee_idr);

  const formatResolvedStoreAddress = (resolved: ResolvedIndonesiaAddress) =>
    [
      resolved.streetAddress,
      resolved.village && `Kel/Desa ${resolved.village}`,
      resolved.district && `Kec. ${resolved.district}`,
      resolved.regency,
      resolved.province,
    ]
      .filter(Boolean)
      .join(', ');

  const handleQuickAdminGps = async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotifyError('Perangkat atau browser ini tidak mendukung deteksi lokasi GPS.');
      return;
    }
    setQuickGpsBusy(true);
    setQuickGpsBlockedByFrame(false);
    try {
      const { lat, lng } = await getAccurateGpsCoordinates();
      onChangeSettings((prev) => ({ ...prev, latitude: lat, longitude: lng }));
      setStorePinConfirmed(true);

      const resolved = await reverseGeocodeIndonesia(lat, lng);
      if (resolved) {
        const fullAddr = formatResolvedStoreAddress(resolved);
        onChangeSettings((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          store_address: fullAddr || prev.store_address,
          regency_name: resolved.regency || prev.regency_name,
        }));
        onNotifySuccess('Titik GPS dan alamat toko berhasil diperbarui otomatis. Klik Simpan untuk menerapkan.');
      } else {
        onNotifySuccess('Titik GPS toko berhasil diperbarui. Klik Simpan Pengaturan Toko untuk menerapkan.');
      }
    } catch (err) {
      setQuickGpsBlockedByFrame(isGeolocationBlockedByPolicy(err));
      onNotifyError(describeGeolocationError(err));
    } finally {
      setQuickGpsBusy(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const failValidation = (msg: string) => {
      setLocalError(msg);
      onNotifyError(msg);
    };

    if (!settings.store_name.trim()) {
      failValidation('Nama toko wajib diisi.');
      return;
    }
    if (!settings.logo_text.trim()) {
      failValidation('Teks logo / header wajib diisi.');
      return;
    }
    if (!settings.primary_color.trim()) {
      failValidation('Warna utama toko wajib diisi.');
      return;
    }
    if (!Number.isFinite(settings.service_radius_km) || settings.service_radius_km < 1) {
      failValidation('Radius layanan maksimal minimal 1 km.');
      return;
    }
    if (
      !Number.isFinite(settings.base_shipping_fee_idr) ||
      settings.base_shipping_fee_idr < 0 ||
      !Number.isFinite(settings.per_km_fee_idr) ||
      settings.per_km_fee_idr < 0 ||
      !Number.isFinite(settings.provisional_shipping_fee_idr) ||
      settings.provisional_shipping_fee_idr < 0
    ) {
      failValidation('Nominal tarif ongkir tidak valid.');
      return;
    }
    if (
      settings.latitude === null ||
      settings.longitude === null ||
      !Number.isFinite(settings.latitude) ||
      !Number.isFinite(settings.longitude)
    ) {
      failValidation('Tentukan titik koordinat GPS pusat toko pada peta terlebih dahulu.');
      return;
    }

    if (!storePinConfirmed) {
      setStorePinConfirmed(true);
    }

    setSaving(true);
    try {
      await onSaveSettings(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleFormSubmit} noValidate className="space-y-6">
      {/* Bagian 1: Identitas & Branding Toko */}
      <section className="rounded-xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
          <Palette className="w-4 h-4 text-slate-700" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Identitas &amp; Branding Toko
            </h2>
            <p className="text-xs text-slate-500">
              Nama, logo, warna utama, dan nomor WhatsApp tampil di halaman pembeli.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Preview & Upload Logo */}
          <div className="md:col-span-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-700">
              Logo Aplikasi &amp; Etalase
            </label>
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-2">
                <StoreLogo
                  size="md"
                  logoUrl={settings.logo_url}
                  logoText={settings.logo_text}
                  primaryColor={settings.primary_color}
                  className="!w-14 !h-14"
                />
              </div>
              <div className="space-y-2 flex-1 min-w-0">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah Logo</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 5 * 1024 * 1024) {
                        onNotifyError('Ukuran file logo maksimal 5MB.');
                        return;
                      }
                      try {
                        const compressed = await compressImageFile(file, 400, 0.85);
                        onChangeSettings((prev) => ({ ...prev, logo_url: compressed }));
                        onNotifySuccess('Logo berhasil dimuat. Klik Simpan untuk menerapkan.');
                      } catch {
                        onNotifyError('Gagal memproses gambar logo.');
                      } finally {
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
                {settings.logo_url && (
                  <button
                    type="button"
                    onClick={() => onChangeSettings((prev) => ({ ...prev, logo_url: '' }))}
                    className="block text-xs font-medium text-rose-600 hover:underline"
                  >
                    Reset ke Logo Bawaan
                  </button>
                )}
              </div>
            </div>
            <input
              type="text"
              value={settings.logo_url || ''}
              onChange={(e) =>
                onChangeSettings((prev) => ({ ...prev, logo_url: e.target.value }))
              }
              placeholder="Atau tempel URL logo (https://...)"
              className="w-full h-9 rounded-lg border border-slate-200 px-3 text-xs"
            />
          </div>

          {/* Field Identitas */}
          <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Toko *
              </label>
              <input
                required
                value={settings.store_name}
                onChange={(e) =>
                  onChangeSettings((prev) => ({ ...prev, store_name: e.target.value }))
                }
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Teks Logo / Header *
              </label>
              <input
                required
                value={settings.logo_text}
                onChange={(e) =>
                  onChangeSettings((prev) => ({ ...prev, logo_text: e.target.value }))
                }
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor WhatsApp Toko
              </label>
              <input
                value={settings.whatsapp_number}
                onChange={(e) =>
                  onChangeSettings((prev) => ({ ...prev, whatsapp_number: e.target.value }))
                }
                placeholder="0812..."
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Warna Utama Toko
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={settings.primary_color || '#EA580C'}
                  onChange={(e) =>
                    onChangeSettings((prev) => ({ ...prev, primary_color: e.target.value }))
                  }
                  className="h-10 w-12 rounded-lg border border-slate-300 bg-white p-1 cursor-pointer shrink-0"
                />
                <input
                  required
                  value={settings.primary_color}
                  onChange={(e) =>
                    onChangeSettings((prev) => ({ ...prev, primary_color: e.target.value }))
                  }
                  className="flex-1 min-w-0 h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono uppercase"
                />
                <div className="hidden sm:flex items-center gap-1 shrink-0">
                  {COLOR_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        onChangeSettings((prev) => ({ ...prev, primary_color: hex }))
                      }
                      aria-label={`Pilih warna ${hex}`}
                      className="w-6 h-6 rounded-md border border-slate-200"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bagian 2: Hari & Jam Operasional Toko */}
      <section className="rounded-xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-slate-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Hari &amp; Jam Operasional Toko
              </h2>
              <p className="text-xs text-slate-500">
                Jadwal buka toko tampil di halaman depan pembeli secara otomatis.
              </p>
            </div>
          </div>

          {(() => {
            const opStatus = getStoreOperatingStatus(settings);
            return (
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  opStatus.isOpen
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-slate-100 text-slate-700'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    opStatus.isOpen ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                <span>
                  {opStatus.statusLabel} · {opStatus.scheduleLabel}
                </span>
              </span>
            );
          })()}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Hari Buka Toko
              </label>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings((prev) => ({
                      ...prev,
                      operating_days: [...STORE_DAYS_ORDER],
                    }))
                  }
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
                >
                  Setiap Hari
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings((prev) => ({
                      ...prev,
                      operating_days: STORE_DAYS_ORDER.slice(0, 6),
                    }))
                  }
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
                >
                  Senin – Sabtu
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings((prev) => ({
                      ...prev,
                      operating_days: STORE_DAYS_ORDER.slice(0, 5),
                    }))
                  }
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
                >
                  Senin – Jumat
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {STORE_DAYS_ORDER.map((day) => {
                const activeDays =
                  settings.operating_days !== undefined
                    ? settings.operating_days
                    : DEFAULT_OPERATING_DAYS;
                const selected = activeDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => {
                      onChangeSettings((prev) => {
                        const current =
                          prev.operating_days !== undefined
                            ? prev.operating_days
                            : DEFAULT_OPERATING_DAYS;
                        const next = current.includes(day)
                          ? current.filter((d) => d !== day)
                          : STORE_DAYS_ORDER.filter(
                              (d) => d === day || current.includes(d)
                            );
                        return { ...prev, operating_days: next };
                      });
                    }}
                    style={
                      selected
                        ? {
                            backgroundColor: settings.primary_color || '#EA580C',
                            borderColor: settings.primary_color || '#EA580C',
                          }
                        : undefined
                    }
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
                      selected
                        ? 'text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jam Buka
              </label>
              <input
                type="time"
                value={settings.operating_open_time || DEFAULT_OPEN_TIME}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    operating_open_time: e.target.value,
                  }))
                }
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jam Tutup
              </label>
              <input
                type="time"
                value={settings.operating_close_time || DEFAULT_CLOSE_TIME}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    operating_close_time: e.target.value,
                  }))
                }
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
            </div>

            <p className="col-span-2 text-[11px] text-slate-500">
              Kosongkan semua hari jika toko sedang libur sementara.
            </p>
          </div>
        </div>
      </section>

      {/* Bagian 3: Formula Tarif Ongkir COD & Simulator */}
      <section className="rounded-xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
          <Truck className="w-4 h-4 text-slate-700" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Tarif Ongkir Rute Jalan &amp; Radius Layanan
            </h2>
            <p className="text-xs text-slate-500">
              Ongkir dihitung otomatis dari titik GPS toko ke alamat pembeli.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Radius Layanan Maksimal (km)
              </label>
              <input
                type="number"
                step="any"
                min="1"
                value={settings.service_radius_km}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    service_radius_km: Number(e.target.value),
                  }))
                }
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tarif Dasar Ongkir (Rp)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={settings.base_shipping_fee_idr}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    base_shipping_fee_idr: Number(e.target.value),
                  }))
                }
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tarif per Kilometer (Rp)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={settings.per_km_fee_idr}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    per_km_fee_idr: Number(e.target.value),
                  }))
                }
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ongkir Sementara (Fallback) (Rp)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={settings.provisional_shipping_fee_idr}
                onChange={(e) =>
                  onChangeSettings((prev) => ({
                    ...prev,
                    provisional_shipping_fee_idr: Number(e.target.value),
                  }))
                }
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
            </div>

            <div className="sm:col-span-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.round_up_km}
                  onChange={(e) =>
                    onChangeSettings((prev) => ({
                      ...prev,
                      round_up_km: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded accent-[#EA580C]"
                />
                <span>Bulatkan jarak rute ke atas (contoh: 3,4 km dihitung 4 km)</span>
              </label>
            </div>
          </div>

          {/* Simulator Ongkir Langsung */}
          <div className="lg:col-span-5 rounded-lg bg-slate-50 border border-slate-200/80 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">
                  Simulasi Kalkulator Ongkir
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {simDistanceKm.toFixed(1)} km
                </span>
              </div>
              <input
                type="range"
                min="0.5"
                max={Math.max(15, settings.service_radius_km)}
                step="0.5"
                value={simDistanceKm}
                onChange={(e) => setSimDistanceKm(Number(e.target.value))}
                className="w-full accent-slate-900"
              />
              <div className="text-xs text-slate-600 space-y-1 pt-1">
                <div className="flex justify-between">
                  <span>Jarak ditagihkan</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {billedSimKm} km
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Estimasi ongkir pembeli</span>
                  <span
                    className="font-mono font-bold tabular-nums text-sm"
                    style={{ color: settings.primary_color || '#EA580C' }}
                  >
                    {formatRupiah(simulatedFee)}
                  </span>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 border-t border-slate-200 pt-2">
              Pesanan di atas {settings.service_radius_km} km otomatis ditolak sistem
              sebagai di luar jangkauan kabupaten.
            </p>
          </div>
        </div>
      </section>

      {/* Bagian 3: Alamat & Titik GPS Toko */}
      <section className="rounded-xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <MapPin className="w-4 h-4 text-slate-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Lokasi Pusat Toko &amp; Koordinat GPS
              </h2>
              <p className="text-xs text-slate-500">
                Titik awal keberangkatan kurir COD saat menghitung jarak rute jalan.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleQuickAdminGps}
            disabled={quickGpsBusy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 px-3 py-2 text-xs font-bold text-[#C2410C] min-h-[38px] disabled:opacity-70"
          >
            {quickGpsBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5" />
            )}
            <span>{quickGpsBusy ? 'Mendeteksi GPS...' : 'Ambil Lokasi GPS Toko'}</span>
          </button>
        </div>

        {quickGpsBlockedByFrame && typeof window !== 'undefined' && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              Akses GPS diblokir oleh frame preview. Buka langsung di tab baru untuk memakai GPS HP, atau cari nama jalan/desa di peta bawah ini.
            </span>
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100/60 min-h-[36px] shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka di Tab Baru</span>
            </a>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Kabupaten Layanan
            </label>
            <input
              value={settings.regency_name}
              onChange={(e) =>
                onChangeSettings((prev) => ({ ...prev, regency_name: e.target.value }))
              }
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Alamat Lengkap Toko
            </label>
            <input
              value={settings.store_address}
              onChange={(e) =>
                onChangeSettings((prev) => ({ ...prev, store_address: e.target.value }))
              }
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
        </div>

        <MapPinPicker
          latitude={settings.latitude}
          longitude={settings.longitude}
          confirmed={storePinConfirmed}
          autoConfirmOnGps
          onChangeCoords={(lat, lng) => {
            setLocalError(null);
            onChangeSettings((prev) => ({ ...prev, latitude: lat, longitude: lng }));
            setStorePinConfirmed(false);
          }}
          onConfirmCoords={() => {
            setLocalError(null);
            setStorePinConfirmed(true);
          }}
          onAutoFillAddress={(resolved: ResolvedIndonesiaAddress) => {
            const fullAddr = formatResolvedStoreAddress(resolved);
            onChangeSettings((prev) => ({
              ...prev,
              store_address: fullAddr || prev.store_address,
              regency_name: resolved.regency || prev.regency_name,
            }));
          }}
        />
      </section>

      {localError && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-rose-900">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      <div className="flex items-center justify-end">
        <button
          type="submit"
          disabled={saving}
          style={{ backgroundColor: settings.primary_color || '#EA580C' }}
          className="inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 min-h-[44px]"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Toko'}</span>
        </button>
      </div>
    </form>
  );
};
