import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  LayoutGrid,
  Loader2,
  LocateFixed,
  MapPin,
  MessageCircle,
  Monitor,
  Palette,
  Smartphone,
  Truck,
  Upload,
} from 'lucide-react';
import { Product, StoreSettingsAdmin } from '../../types/marketplace';
import { IS_DEMO_MODE } from '../../config/storeConfig';
import { getDemoAdminEmail, setDemoAdminEmail } from '../../lib/apiClient';
import { MapPinPicker } from '../MapPinPicker';
import { StoreLogo } from '../StoreLogo';
import { ProductCard } from '../ProductCard';
import { NotificationPermissionControl } from '../NotificationPermissionControl';
import {
  DESKTOP_GRID_PRESETS,
  MOBILE_GRID_PRESETS,
  normalizeDesktopGridColumns,
  normalizeMobileGridColumns,
} from '../../lib/gridLayout';
import {
  ResolvedIndonesiaAddress,
  describeGeolocationError,
  getAccurateGpsCoordinates,
  reverseGeocodeIndonesia,
} from '../../lib/indonesiaRegions';
import {
  MAX_RAW_IMAGE_BYTES,
  compressProductImage,
} from '../../lib/imageCompression';
import {
  DEFAULT_CLOSE_TIME,
  DEFAULT_OPEN_TIME,
  DEFAULT_OPERATING_DAYS,
  STORE_DAYS_ORDER,
  buildWhatsAppLink,
  formatRupiah,
  getStoreOperatingStatus,
} from '../../lib/format';

interface AdminSettingsViewProps {
  settings: StoreSettingsAdmin;
  onChangeSettings: React.Dispatch<React.SetStateAction<StoreSettingsAdmin>>;
  onSaveSettings: (e: React.FormEvent) => Promise<boolean | void>;
  onNotifyError: (msg: string) => void;
  onNotifySuccess: (msg: string) => void;
}

const DEFAULT_PRIMARY_HEX = '#0F4C46';
const COLOR_PRESETS = [
  '#0F4C46',
  '#047857',
  '#1D4ED8',
  '#EA580C',
  '#BE123C',
  '#0F172A',
];

function isValidHexColor(raw?: string): boolean {
  const v = (raw || '').trim();
  return /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(v);
}

function normalizeHexColor(raw?: string, fallback = DEFAULT_PRIMARY_HEX): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (/^#[0-9A-Fa-f]{6}$/.test(withHash)) return withHash.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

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
  const [compressingLogo, setCompressingLogo] = useState(false);
  const [quickGpsBusy, setQuickGpsBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);
  const [adminEmailInput, setAdminEmailInput] = useState(() =>
    IS_DEMO_MODE ? getDemoAdminEmail() : ''
  );
  const [gridPreviewDevice, setGridPreviewDevice] = useState<'mobile' | 'desktop'>('mobile');

  const mobileGridCols = normalizeMobileGridColumns(
    settings.product_grid_columns_mobile
  );
  const desktopGridCols = normalizeDesktopGridColumns(
    settings.product_grid_columns_desktop
  );

  const activeAccent = normalizeHexColor(settings.primary_color, DEFAULT_PRIMARY_HEX);
  const waDigits = (settings.whatsapp_number || '').replace(/[^0-9]/g, '');
  const waPreviewLink = buildWhatsAppLink(
    settings.whatsapp_number || '',
    `Halo ${settings.store_name || 'Toko'}`
  );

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
    try {
      const { lat, lng } = await getAccurateGpsCoordinates({ fresh: true });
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
      onNotifyError(describeGeolocationError(err));
    } finally {
      setQuickGpsBusy(false);
    }
  };

  const updateField = <K extends keyof StoreSettingsAdmin>(
    key: K,
    value: StoreSettingsAdmin[K]
  ) => {
    setLocalError(null);
    setLocalSuccess(null);
    onChangeSettings((prev) => ({ ...prev, [key]: value }));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);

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
    const rawHex = (settings.primary_color || '').trim();
    const candidateHex = rawHex.startsWith('#') ? rawHex : `#${rawHex}`;
    if (!rawHex || !isValidHexColor(candidateHex)) {
      failValidation(
        'Warna utama toko harus berupa kode hex yang valid (contoh: #0F4C46).'
      );
      return;
    }
    const cleanedWaDigits = (settings.whatsapp_number || '').replace(/[^0-9]/g, '');
    if ((settings.whatsapp_number || '').trim() && cleanedWaDigits.length < 9) {
      failValidation(
        'Nomor WhatsApp toko minimal 9 digit angka (contoh: 081234567890).'
      );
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

    const normalizedHex = normalizeHexColor(candidateHex);
    if (normalizedHex !== settings.primary_color) {
      onChangeSettings((prev) => ({ ...prev, primary_color: normalizedHex }));
    }

    if (!storePinConfirmed) {
      setStorePinConfirmed(true);
    }

    if (IS_DEMO_MODE) {
      const cleanAdminEmail = adminEmailInput.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanAdminEmail)) {
        failValidation('Masukkan format Email Akses Penjual yang valid.');
        return;
      }
      setDemoAdminEmail(cleanAdminEmail);
    }

    setSaving(true);
    try {
      const ok = await onSaveSettings(e);
      if (ok !== false) {
        setLocalSuccess('Perubahan pengaturan toko berhasil disimpan dan diterapkan.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <NotificationPermissionControl
        role="admin"
        variant="card"
        storeName={settings.store_name || 'Pasar Lokal'}
        accentColor={activeAccent}
      />
      <form onSubmit={handleFormSubmit} noValidate className="space-y-6">
        {/* Bagian 1: Identitas & Branding Toko */}
      <section className="rounded-xl bg-white border border-slate-200 p-4 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
          <Palette className="w-4 h-4 text-slate-700" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Identitas &amp; Branding Toko
            </h2>
            <p className="text-xs text-slate-500">
              Nama, teks logo, nomor WhatsApp, dan warna utama tampil langsung di halaman pembeli.
            </p>
          </div>
        </div>

        {/* Pratinjau Header Etalase Pembeli */}
        <div
          style={{ backgroundColor: activeAccent }}
          className="rounded-xl p-3.5 text-white flex flex-wrap items-center justify-between gap-3 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-sm overflow-hidden">
              <StoreLogo
                size="md"
                logoUrl={settings.logo_url}
                logoText={settings.logo_text || 'PL'}
                primaryColor={activeAccent}
                className="!w-7 !h-7"
              />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold leading-tight truncate">
                {settings.logo_text.trim() || settings.store_name.trim() || 'Pasar Lokal'}
              </p>
              <p className="text-[11px] text-white/80 truncate">
                {settings.store_name.trim() || 'Nama Toko'}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white">
            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono tabular-nums">
              {waDigits ? settings.whatsapp_number.trim() : 'Nomor WA belum diisi'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Preview & Upload Logo */}
          <div className="lg:col-span-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-700">
              Logo Aplikasi &amp; Etalase
            </label>
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-2">
                <StoreLogo
                  size="md"
                  logoUrl={settings.logo_url}
                  logoText={settings.logo_text}
                  primaryColor={activeAccent}
                  className="!w-14 !h-14"
                />
              </div>
              <div className="space-y-2 flex-1 min-w-0">
                <label
                  className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${
                    compressingLogo ? 'opacity-60 cursor-wait' : 'cursor-pointer'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{compressingLogo ? 'Mengompres...' : 'Unggah Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={compressingLogo}
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > MAX_RAW_IMAGE_BYTES) {
                        onNotifyError('Ukuran file logo maksimal 15 MB.');
                        return;
                      }
                      setCompressingLogo(true);
                      try {
                        const res = await compressProductImage(file, {
                          maxDimension: 400,
                          targetMaxKB: 45,
                          hardMaxKB: 65,
                          initialQuality: 0.85,
                        });
                        updateField('logo_url', res.dataUrl);
                        onNotifySuccess('Logo berhasil dimuat. Klik Simpan untuk menerapkan.');
                      } catch {
                        onNotifyError('Gagal memproses gambar logo.');
                      } finally {
                        setCompressingLogo(false);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
                {settings.logo_url && (
                  <button
                    type="button"
                    onClick={() => updateField('logo_url', '')}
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
              onChange={(e) => updateField('logo_url', e.target.value)}
              placeholder="Atau tempel URL logo (https://...)"
              className="w-full h-10 rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>

          {/* Field Identitas */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Toko *
              </label>
              <input
                required
                maxLength={80}
                value={settings.store_name}
                onChange={(e) => updateField('store_name', e.target.value)}
                placeholder="Contoh: Pasar Lokal Nusantara"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Tampil pada judul aplikasi, halaman login, dan pesan notifikasi.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Teks Logo / Header *
              </label>
              <input
                required
                maxLength={40}
                value={settings.logo_text}
                onChange={(e) => updateField('logo_text', e.target.value)}
                placeholder="Contoh: Pasar Lokal"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Teks singkat di samping logo pada bilah atas beranda.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor WhatsApp Toko
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={settings.whatsapp_number}
                onChange={(e) => updateField('whatsapp_number', e.target.value)}
                placeholder="081234567890"
                className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {waPreviewLink ? (
                  <>
                    Tautan aktif:{' '}
                    <span className="font-mono text-teal-800">
                      {waPreviewLink.replace('https://', '').split('?')[0]}
                    </span>
                  </>
                ) : (
                  'Gunakan format 08... atau 628... untuk kontak pesanan.'
                )}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Warna Utama Toko *
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  aria-label="Pemilih warna utama toko"
                  value={activeAccent}
                  onChange={(e) =>
                    updateField('primary_color', e.target.value.toUpperCase())
                  }
                  className="h-10 w-12 rounded-lg border border-slate-300 bg-white p-1 cursor-pointer shrink-0"
                />
                <input
                  required
                  value={settings.primary_color}
                  onChange={(e) => updateField('primary_color', e.target.value)}
                  onBlur={() => {
                    const raw = (settings.primary_color || '').trim();
                    const candidate = raw.startsWith('#') ? raw : `#${raw}`;
                    if (isValidHexColor(candidate)) {
                      updateField('primary_color', normalizeHexColor(candidate));
                    }
                  }}
                  placeholder="#0F4C46"
                  maxLength={7}
                  className="flex-1 min-w-[110px] h-10 rounded-lg border border-slate-300 px-3 text-sm font-mono uppercase"
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {COLOR_PRESETS.map((hex) => {
                  const selected = activeAccent === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateField('primary_color', hex)}
                      aria-label={`Pilih warna ${hex}`}
                      aria-pressed={selected}
                      className={`flex h-7 w-7 items-center justify-center rounded-md border transition-transform ${
                        selected
                          ? 'scale-105 border-slate-900 ring-2 ring-slate-900/20'
                          : 'border-slate-200 hover:scale-105'
                      }`}
                      style={{ backgroundColor: hex }}
                    >
                      {selected && <Check className="w-3.5 h-3.5 text-white" strokeWidth={2.75} />}
                    </button>
                  );
                })}
              </div>
            </div>

            {IS_DEMO_MODE && (
              <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Akses Penjual (Mode Pratinjau) *
                </label>
                <input
                  type="email"
                  required
                  value={adminEmailInput}
                  onChange={(e) => setAdminEmailInput(e.target.value)}
                  placeholder="admin@pasarlokal.id"
                  className="w-full sm:max-w-md h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Masukkan email ini di halaman Daftar/Masuk untuk langsung membuka Dashboard Penjual tanpa menu rahasia yang terlihat pembeli. Saat memakai server produksi, hak akses admin diverifikasi di backend lewat variabel <span className="font-mono">ADMIN_EMAIL</span>.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Bagian 1B: Tata Letak Grid Produk & Skala Huruf Etalase */}
      <section className="rounded-xl bg-white border border-slate-200 p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <LayoutGrid className="w-4 h-4 text-slate-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Pengaturan Grid Produk &amp; Ukuran Huruf
              </h2>
              <p className="text-xs text-slate-500">
                Ukuran judul, harga, dan label kartu otomatis menyesuaikan jumlah kolom grid etalase pembeli.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 tabular-nums">
            HP {mobileGridCols} Kolom · Desktop {desktopGridCols} Kolom
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Pilihan Kolom Mobile & Desktop */}
          <div className="lg:col-span-6 space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Smartphone className="w-3.5 h-3.5 text-slate-600" />
                <span>Tampilan Ponsel (360px – 767px)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {MOBILE_GRID_PRESETS.map((preset) => {
                  const selected = mobileGridCols === preset.cols;
                  return (
                    <button
                      key={preset.cols}
                      type="button"
                      onClick={() => {
                        setGridPreviewDevice('mobile');
                        updateField('product_grid_columns_mobile', preset.cols);
                      }}
                      aria-pressed={selected}
                      style={
                        selected
                          ? {
                              borderColor: activeAccent,
                              backgroundColor: `${activeAccent}10`,
                            }
                          : undefined
                      }
                      className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? 'ring-1 ring-black/5 shadow-xs'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {preset.label}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                          {Array.from({ length: preset.cols }).map((_, idx) => (
                            <span
                              key={idx}
                              style={selected ? { backgroundColor: activeAccent } : undefined}
                              className={`h-3 w-1.5 rounded-[2px] ${
                                selected ? '' : 'bg-slate-300'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <span
                        className="text-[11px] font-semibold tabular-nums"
                        style={{ color: selected ? activeAccent : '#475569' }}
                      >
                        {preset.fontLabel}
                      </span>
                      <span className="text-[11px] text-slate-500 leading-snug">
                        {preset.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Monitor className="w-3.5 h-3.5 text-slate-600" />
                <span>Tampilan Tablet &amp; Desktop (≥ 768px)</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {DESKTOP_GRID_PRESETS.map((preset) => {
                  const selected = desktopGridCols === preset.cols;
                  return (
                    <button
                      key={preset.cols}
                      type="button"
                      onClick={() => {
                        setGridPreviewDevice('desktop');
                        updateField('product_grid_columns_desktop', preset.cols);
                      }}
                      aria-pressed={selected}
                      style={
                        selected
                          ? {
                              borderColor: activeAccent,
                              backgroundColor: `${activeAccent}10`,
                            }
                          : undefined
                      }
                      className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? 'ring-1 ring-black/5 shadow-xs'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {preset.label}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                          {Array.from({ length: preset.cols }).map((_, idx) => (
                            <span
                              key={idx}
                              style={selected ? { backgroundColor: activeAccent } : undefined}
                              className={`h-3 w-1.5 rounded-[2px] ${
                                selected ? '' : 'bg-slate-300'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <span
                        className="text-[11px] font-semibold tabular-nums"
                        style={{ color: selected ? activeAccent : '#475569' }}
                      >
                        {preset.fontLabel}
                      </span>
                      <span className="text-[11px] text-slate-500 leading-snug">
                        {preset.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Pratinjau Langsung Kartu & Ukuran Huruf */}
          <div className="lg:col-span-6 rounded-xl bg-slate-50 border border-slate-200/90 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Pratinjau Kartu &amp; Huruf Etalase
                </p>
                <p className="text-[11px] text-slate-500">
                  Simulasi proporsi huruf sesuai jumlah kolom terpilih.
                </p>
              </div>
              <div className="inline-flex items-center rounded-lg bg-slate-200/80 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setGridPreviewDevice('mobile')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                    gridPreviewDevice === 'mobile'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="w-3 h-3" />
                  <span>HP ({mobileGridCols} kol)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGridPreviewDevice('desktop')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                    gridPreviewDevice === 'desktop'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Monitor className="w-3 h-3" />
                  <span>Desktop ({desktopGridCols} kol)</span>
                </button>
              </div>
            </div>

            {(() => {
              const previewProducts: Product[] = [
                {
                  id: 'preview-1',
                  category_id: 'cat-1',
                  category_name: 'Bahan Pokok',
                  name: 'Beras Pandan Wangi Lokal Pulen',
                  slug: 'preview-beras',
                  description: '',
                  price_idr: 74500,
                  stock: 20,
                  unit: '5 kg',
                  image_url: '',
                  is_featured: true,
                  is_active: true,
                  avg_rating: 4.9,
                  review_count: 18,
                  sold_count: 42,
                  created_at: '',
                  updated_at: '',
                },
                {
                  id: 'preview-2',
                  category_id: 'cat-2',
                  category_name: 'Sayur Segar',
                  name: 'Paket Sayur Lodeh Segar Harian',
                  slug: 'preview-sayur',
                  description: '',
                  price_idr: 14000,
                  stock: 4,
                  unit: 'paket',
                  image_url: '',
                  is_featured: false,
                  is_active: true,
                  variants: [
                    { id: 'pv-1', name: 'Porsi Kecil', price_idr: 14000, stock: 4, is_active: true },
                    { id: 'pv-2', name: 'Porsi Keluarga', price_idr: 25000, stock: 6, is_active: true },
                  ],
                  variant_group_name: 'Ukuran',
                  avg_rating: 4.8,
                  review_count: 9,
                  sold_count: 25,
                  created_at: '',
                  updated_at: '',
                },
                {
                  id: 'preview-3',
                  category_id: 'cat-3',
                  category_name: 'Bumbu Dapur',
                  name: 'Cabai Merah Keriting Petik Pagi',
                  slug: 'preview-cabai',
                  description: '',
                  price_idr: 22500,
                  stock: 15,
                  unit: '500 gr',
                  image_url: '',
                  is_featured: false,
                  is_active: true,
                  sold_count: 19,
                  created_at: '',
                  updated_at: '',
                },
              ];

              const colsCount =
                gridPreviewDevice === 'mobile' ? mobileGridCols : Math.min(3, desktopGridCols);
              const gridColsClass =
                colsCount === 1
                  ? 'grid-cols-1 gap-3 max-w-[280px] mx-auto'
                  : colsCount === 2
                  ? 'grid-cols-2 gap-2.5'
                  : 'grid-cols-3 gap-2';
              const shownItems =
                colsCount === 1 ? previewProducts.slice(0, 1) : previewProducts.slice(0, colsCount);

              return (
                <div className="space-y-2">
                  <div className={`grid ${gridColsClass}`}>
                    {shownItems.map((sampleProd, idx) => (
                      <ProductCard
                        key={sampleProd.id}
                        product={sampleProd}
                        iconName={idx === 0 ? 'wheat' : idx === 1 ? 'leaf' : 'flame'}
                        cartQuantity={idx === 0 ? 1 : 0}
                        primaryColor={activeAccent}
                        gridColumnsMobile={mobileGridCols}
                        gridColumnsDesktop={desktopGridCols}
                        forcePreviewViewport={gridPreviewDevice}
                        onSelect={() => {}}
                        onAdd={() => {}}
                        onChangeQty={() => {}}
                      />
                    ))}
                  </div>
                  {gridPreviewDevice === 'desktop' && desktopGridCols > 3 && (
                    <p className="text-[11px] text-slate-500 text-center">
                      Menampilkan 3 sampel dari {desktopGridCols} kolom dengan skala huruf {desktopGridCols} kolom desktop.
                    </p>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      </section>

      {/* Bagian 2: Hari & Jam Operasional Toko */}
      <section className="rounded-xl bg-white border border-slate-200 p-4 sm:p-6 space-y-5">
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
                            backgroundColor: activeAccent,
                            borderColor: activeAccent,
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
      <section className="rounded-xl bg-white border border-slate-200 p-4 sm:p-6 space-y-5">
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
                    style={{ color: activeAccent }}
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
      <section className="rounded-xl bg-white border border-slate-200 p-4 sm:p-6 space-y-4">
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
        <div
          role="alert"
          className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-rose-900"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      {localSuccess && (
        <div
          role="status"
          className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-emerald-900"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{localSuccess}</span>
        </div>
      )}

      <div className="flex items-center justify-end">
        <button
          type="submit"
          disabled={saving}
          style={{ backgroundColor: activeAccent }}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl sm:rounded-lg px-6 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 min-h-[46px]"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Toko'}</span>
        </button>
      </div>
      </form>
    </div>
  );
};
