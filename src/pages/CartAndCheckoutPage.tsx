import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  LocateFixed,
  Lock,
  MapPin,
  Minus,
  Plus,
  Settings,
  ShoppingBag,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  Address,
  CartItem,
  CheckoutQuoteResponse,
  Order,
  Profile,
  PublicStoreConfig,
} from '../types/marketplace';
import { IS_DEMO_MODE } from '../config/storeConfig';
import { ApiError, apiClient } from '../lib/apiClient';
import { formatRupiah } from '../lib/format';
import { MapPinPicker } from '../components/MapPinPicker';
import { IndonesiaAddressFields } from '../components/IndonesiaAddressFields';
import { GpsActivationModal } from '../components/GpsActivationModal';
import {
  DetectedGpsLocation,
  GeolocationErrorInfo,
  ResolvedIndonesiaAddress,
  analyzeGeolocationError,
  normalizeRegionText,
  requestLocationSmart,
  reverseGeocodeIndonesia,
  tryTriggerNativeGpsBridge,
} from '../lib/indonesiaRegions';
import {
  formatVariantDisplayLabel,
  getCartItemKey,
  getEffectiveCartPrice,
  getEffectiveCartStock,
} from '../lib/variants';

interface CartAndCheckoutPageProps {
  mode: 'cart' | 'checkout';
  cart: CartItem[];
  profile: Profile | null;
  accessToken: string | null;
  storeConfig: PublicStoreConfig;
  addresses: Address[];
  detectedLocation?: DetectedGpsLocation | null;
  onChangeQty: (productId: string, qty: number, variantId?: string | null) => void;
  onRemoveItem: (productId: string, variantId?: string | null) => void;
  onProceedToCheckout: () => void;
  onBackToCart: () => void;
  onBackToHome: () => void;
  onRequireLogin: () => void;
  onOpenAddressSettings?: () => void;
  onAddressesChanged?: () => Promise<void> | void;
  onOrderCreated: (order: Order) => void;
}

const PHONE_REGEX = /^(\+62|62|0)8\d{7,12}$/;
const normalizePhone = (raw: string) => raw.replace(/[\s().-]/g, '');

export const CartAndCheckoutPage: React.FC<CartAndCheckoutPageProps> = ({
  mode,
  cart,
  profile,
  accessToken,
  storeConfig,
  addresses,
  detectedLocation,
  onChangeQty,
  onRemoveItem,
  onProceedToCheckout,
  onBackToCart,
  onBackToHome,
  onRequireLogin,
  onOpenAddressSettings,
  onAddressesChanged,
  onOrderCreated,
}) => {
  const subtotal = cart.reduce(
    (sum, it) => sum + getEffectiveCartPrice(it) * it.quantity,
    0
  );

  // ---------------------------------------------------------------------------
  // Checkout form states
  // ---------------------------------------------------------------------------
  const [recipientName, setRecipientName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [province, setProvince] = useState('');
  const [regency, setRegency] = useState('');
  const [district, setDistrict] = useState('');
  const [village, setVillage] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [courierNote, setCourierNote] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [pinConfirmed, setPinConfirmed] = useState(false);
  const [codAgreed, setCodAgreed] = useState(false);

  // Quote disimpan bersama key-nya, sehingga quote lama otomatis dianggap
  // tidak berlaku saat koordinat atau isi keranjang berubah.
  const cartSignature = cart
    .map((c) => `${c.product.id}:${c.variant?.id ?? ''}:${c.quantity}`)
    .join('|');
  const quoteKey = `${latitude ?? ''},${longitude ?? ''}|${cartSignature}`;

  const [quoteState, setQuote] = useState<{
    key: string;
    data: CheckoutQuoteResponse;
  } | null>(null);
  const quote =
    quoteState && quoteState.key === quoteKey ? quoteState.data : null;

  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const [gpsFilling, setGpsFilling] = useState(false);
  const [gpsFillMsg, setGpsFillMsg] = useState<string | null>(null);
  const [gpsFillStatus, setGpsFillStatus] = useState<'success' | 'warning' | null>(null);
  const [gpsAlertInfo, setGpsAlertInfo] = useState<GeolocationErrorInfo | null>(null);
  const [gpsModalInfo, setGpsModalInfo] = useState<GeolocationErrorInfo | null>(null);
  const [gpsRetryNote, setGpsRetryNote] = useState<string | null>(null);
  const hasAppliedDetectedRef = useRef(false);
  const lastAutoRetryRef = useRef(0);

  const activeAddress = useMemo(
    () => addresses.find((a) => a.is_primary) || addresses[0] || null,
    [addresses]
  );

  // Sinkronkan hanya nama & nomor HP dari akun Google apabila masih kosong
  const hasSyncedProfileRef = useRef(false);
  useEffect(() => {
    if (hasSyncedProfileRef.current || !profile) return;
    hasSyncedProfileRef.current = true;
    if (!recipientName && profile.full_name) {
      setRecipientName(profile.full_name);
    }
    if (!phone && profile.phone) {
      setPhone(profile.phone);
    }
  }, [profile, recipientName, phone]);

  // ---------------------------------------------------------------------------
  // Alamat & GPS (Kunci ke alamat aktif saat checkout)
  // ---------------------------------------------------------------------------
  const applySavedAddress = (addr: Address) => {
    hasAppliedDetectedRef.current = true;
    setRecipientName(addr.recipient_name ?? '');
    setPhone(addr.phone ?? '');
    setProvince(addr.province ?? '');
    setRegency(addr.regency ?? '');
    setDistrict(addr.district ?? '');
    setVillage(addr.village ?? '');
    setStreetAddress(addr.street_address ?? '');
    setLandmark(addr.landmark ?? '');
    setLatitude(addr.latitude ?? null);
    setLongitude(addr.longitude ?? null);
    setPinConfirmed(addr.latitude != null && addr.longitude != null);
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setGpsRetryNote(null);
    setQuote(null);
    setQuoteError(null);
  };

  useEffect(() => {
    if (mode !== 'checkout' || !activeAddress) return;
    applySavedAddress(activeAddress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode,
    activeAddress?.id,
    activeAddress?.recipient_name,
    activeAddress?.phone,
    activeAddress?.street_address,
    activeAddress?.village,
    activeAddress?.district,
    activeAddress?.regency,
    activeAddress?.province,
    activeAddress?.landmark,
    activeAddress?.latitude,
    activeAddress?.longitude,
  ]);

  const applyResolvedGpsAddress = (resolved: ResolvedIndonesiaAddress) => {
    const regencyChanged =
      Boolean(resolved.regency) &&
      Boolean(regency.trim()) &&
      normalizeRegionText(resolved.regency) !== normalizeRegionText(regency);

    if (resolved.province) setProvince(resolved.province);
    if (resolved.regency) setRegency(resolved.regency);
    if (regencyChanged) {
      setDistrict(resolved.district || '');
      setVillage(resolved.village || '');
    } else {
      if (resolved.district) setDistrict(resolved.district);
      if (resolved.village) setVillage(resolved.village);
    }
    if (resolved.streetAddress) setStreetAddress(resolved.streetAddress);
    const hint = resolved.landmarkHint;
    if (hint) {
      setLandmark((prev) =>
        !prev.trim() || prev.trim().startsWith('Dekat ') ? hint : prev
      );
    }
  };

  useEffect(() => {
    if (
      mode !== 'checkout' ||
      activeAddress ||
      hasAppliedDetectedRef.current ||
      !detectedLocation ||
      latitude !== null ||
      longitude !== null
    ) {
      return;
    }
    hasAppliedDetectedRef.current = true;
    setLatitude(detectedLocation.lat);
    setLongitude(detectedLocation.lng);
    setPinConfirmed(true);
    if (detectedLocation.address) {
      applyResolvedGpsAddress(detectedLocation.address);
      setGpsFillStatus('success');
      setGpsFillMsg(
        'Alamat dan titik peta terisi otomatis dari izin lokasi GPS Anda.'
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, activeAddress, detectedLocation]);

  const handleQuickGpsFill = async (fromActivation = false) => {
    if (gpsFilling) return;
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      const info = analyzeGeolocationError(new Error('secure origin'));
      setGpsFillStatus('warning');
      setGpsFillMsg(info.message);
      setGpsAlertInfo(info);
      setGpsModalInfo(info);
      setGpsRetryNote(null);
      return;
    }
    if (
      !fromActivation &&
      (typeof navigator === 'undefined' || !navigator.geolocation)
    ) {
      const info = analyzeGeolocationError(new Error('UNSUPPORTED'));
      setGpsFillStatus('warning');
      setGpsFillMsg(info.message);
      setGpsAlertInfo(info);
      setGpsModalInfo(info);
      setGpsRetryNote(null);
      return;
    }

    hasAppliedDetectedRef.current = true;
    setGpsFilling(true);
    setGpsRetryNote(null);
    if (!fromActivation) {
      setGpsFillMsg(null);
      setGpsFillStatus(null);
    }

    try {
      const result = await requestLocationSmart({
        fresh: true,
        allowNetworkFallback: fromActivation,
      });

      setLatitude(result.lat);
      setLongitude(result.lng);
      setPinConfirmed(true);
      setGpsAlertInfo(null);
      setGpsModalInfo(null);
      setGpsRetryNote(null);
      setQuote(null);
      setQuoteError(null);

      let resolved: ResolvedIndonesiaAddress | null =
        result.preResolvedAddress ?? null;
      if (!resolved) {
        try {
          resolved = await reverseGeocodeIndonesia(result.lat, result.lng);
        } catch {
          resolved = null;
        }
      }

      if (result.source === 'network') {
        if (resolved) {
          applyResolvedGpsAddress(resolved);
        }
        setGpsFillStatus('warning');
        setGpsFillMsg(
          'Lokasi wilayah terdeteksi otomatis via jaringan karena izin GPS presisi browser sedang dibatasi. Pastikan detail jalan & geser pin peta ke titik rumah Anda.'
        );
      } else if (resolved) {
        applyResolvedGpsAddress(resolved);
        setGpsFillStatus('success');
        setGpsFillMsg(
          'Semua baris alamat & titik peta berhasil diisi otomatis dari GPS.'
        );
      } else {
        setGpsFillStatus('success');
        setGpsFillMsg(
          'Titik GPS ditemukan. Silakan lengkapi baris alamat secara manual.'
        );
      }
    } catch (err) {
      const info = analyzeGeolocationError(err);
      if (
        !fromActivation &&
        (info.kind === 'gps_off' || info.kind === 'permission_denied')
      ) {
        tryTriggerNativeGpsBridge();
      }
      setGpsFillStatus('warning');
      setGpsFillMsg(info.message);
      setGpsAlertInfo(info);
      setGpsModalInfo(info);
      if (fromActivation) {
        setGpsRetryNote(
          'Browser/perangkat masih menolak akses GPS dan deteksi jaringan belum merespons. Pastikan GPS & internet aktif, izinkan Lokasi di setelan browser, atau ketuk Isi Manual.'
        );
      } else {
        setGpsRetryNote(null);
      }
    } finally {
      setGpsFilling(false);
    }
  };

  // Deteksi otomatis saat pengguna kembali dari menyalakan GPS di setelan HP
  useEffect(() => {
    if (
      mode !== 'checkout' ||
      gpsFilling ||
      !gpsAlertInfo ||
      (gpsAlertInfo.kind !== 'gps_off' &&
        gpsAlertInfo.kind !== 'permission_denied' &&
        gpsAlertInfo.kind !== 'timeout')
    ) {
      return;
    }

    const handleReturnToApp = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastAutoRetryRef.current < 1800) return;
      lastAutoRetryRef.current = now;
      void handleQuickGpsFill();
    };

    document.addEventListener('visibilitychange', handleReturnToApp);
    window.addEventListener('focus', handleReturnToApp);
    return () => {
      document.removeEventListener('visibilitychange', handleReturnToApp);
      window.removeEventListener('focus', handleReturnToApp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, gpsFilling, gpsAlertInfo]);

  const clearAddressForm = () => {
    hasAppliedDetectedRef.current = true; // jangan diisi ulang otomatis
    setProvince('');
    setRegency('');
    setDistrict('');
    setVillage('');
    setStreetAddress('');
    setLandmark('');
    setCourierNote('');
    setLatitude(null);
    setLongitude(null);
    setPinConfirmed(false);
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setGpsRetryNote(null);
    setQuote(null);
    setQuoteError(null);
  };
  
  // ---------------------------------------------------------------------------
  // Quote ongkir
  // ---------------------------------------------------------------------------
  const quoteRequestIdRef = useRef(0);
  const hasProfile = Boolean(profile);

  const fetchQuote = async () => {
    if (latitude === null || longitude === null || cart.length === 0) return;
    const requestId = ++quoteRequestIdRef.current;
    const key = quoteKey; // key saat request dikirim
    setQuoteLoading(true);
    setQuoteError(null);
    try {
      const q = await apiClient.getCheckoutQuote(
        {
          items: cart.map((c) => ({
            product_id: c.product.id,
            variant_id: c.variant?.id,
            quantity: c.quantity,
          })),
          latitude,
          longitude,
        },
        accessToken
      );
      if (requestId !== quoteRequestIdRef.current) return;
      setQuote({ key, data: q });
    } catch (err) {
      if (requestId !== quoteRequestIdRef.current) return;
      setQuote(null);
      setQuoteError(
        err instanceof ApiError
          ? err.message
          : 'Gagal menghitung estimasi ongkir.'
      );
    } finally {
      if (requestId === quoteRequestIdRef.current) setQuoteLoading(false);
    }
  };

  useEffect(() => {
    if (
      mode === 'checkout' &&
      pinConfirmed &&
      latitude !== null &&
      longitude !== null &&
      cart.length > 0 &&
      hasProfile
    ) {
      fetchQuote();
    } else {
      setQuoteLoading(false);
      setQuote(null);
      setQuoteError(null);
    }
    return () => {
      // batalkan hasil request lama agar tidak menimpa data terbaru
      quoteRequestIdRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode,
    pinConfirmed,
    latitude,
    longitude,
    cartSignature,
    hasProfile,
    accessToken,
  ]);

  const canSubmit =
    !submitting &&
    pinConfirmed &&
    !quoteLoading &&
    !quoteError &&
    !!quote &&
    codAgreed;
    
  // ---------------------------------------------------------------------------
  // Submit pesanan
  // ---------------------------------------------------------------------------
  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setSubmitError(null);

    if (!profile || (!IS_DEMO_MODE && !accessToken)) {
      onRequireLogin();
      return;
    }
    if (cart.some((c) => c.quantity > getEffectiveCartStock(c))) {
      setSubmitError(
        'Ada barang yang melebihi stok. Kembali ke keranjang untuk menyesuaikan jumlah.'
      );
      return;
    }
    if (recipientName.trim().length < 2) {
      setSubmitError('Nama penerima minimal 2 karakter.');
      return;
    }
    if (!pinConfirmed || latitude === null || longitude === null) {
      setSubmitError(
        'Silakan pilih dan konfirmasi pin lokasi pada peta terlebih dahulu.'
      );
      return;
    }
    if (
      !province.trim() ||
      !regency.trim() ||
      !district.trim() ||
      !village.trim() ||
      !streetAddress.trim()
    ) {
      setSubmitError(
        'Lengkapi provinsi, kabupaten/kota, kecamatan, desa/kelurahan, dan alamat jalan.'
      );
      return;
    }
    if (landmark.trim().length < 3) {
      setSubmitError('Patokan lokasi wajib diisi (minimal 3 karakter).');
      return;
    }
    const normalizedPhone = normalizePhone(phone);
    if (!PHONE_REGEX.test(normalizedPhone)) {
      setSubmitError('Nomor telepon tidak valid. Contoh: 081234567890.');
      return;
    }
    // Urutan diperbaiki: error dicek lebih dulu agar pesan aslinya tampil
    if (quoteError) {
      setSubmitError(quoteError);
      return;
    }
    if (quoteLoading || !quote) {
      setSubmitError('Ongkir belum selesai dihitung. Mohon tunggu sebentar.');
      return;
    }
    if (!codAgreed) {
      setSubmitError(
        'Centang persetujuan pembayaran tunai (COD) saat barang diterima.'
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const created = await apiClient.createOrder(
        {
          items: cart.map((c) => ({
            product_id: c.product.id,
            variant_id: c.variant?.id,
            quantity: c.quantity,
          })),
          recipient_name: recipientName.trim(),
          phone: normalizedPhone,
          province: province.trim(),
          regency: regency.trim(),
          district: district.trim(),
          village: village.trim(),
          street_address: streetAddress.trim(),
          house_number: '',
          landmark: landmark.trim(),
          latitude,
          longitude,
          courier_note: courierNote.trim(),
          cod_confirmed: codAgreed,
        },
        accessToken
      );

      // Jika pembeli belum memiliki alamat tersimpan sama sekali, simpan otomatis sebagai Alamat Aktif
      if (!activeAddress) {
        try {
          await apiClient.createAddress(
            {
              label: 'Rumah',
              recipient_name: recipientName.trim(),
              phone: normalizedPhone,
              province: province.trim(),
              regency: regency.trim(),
              district: district.trim(),
              village: village.trim(),
              street_address: streetAddress.trim(),
              house_number: '',
              landmark: landmark.trim(),
              latitude,
              longitude,
              is_primary: true,
            },
            accessToken
          );
          await onAddressesChanged?.();
        } catch {
          // Pesanan sudah dibuat; abaikan jika penyimpanan alamat sekunder gagal
        }
      }

      onOrderCreated(created);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : 'Gagal membuat pesanan COD. Periksa kembali data Anda.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };
  
  // ---------------------------------------------------------------------------
  // KERANJANG KOSONG
  // ---------------------------------------------------------------------------
  if (cart.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-3.5 sm:px-4 pt-[max(2rem,env(safe-area-inset-top))] md:pt-12 pb-28 md:pb-14 text-center">
        <div className="rounded-2xl bg-white border border-zinc-200 p-8 sm:p-10 space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-800 border border-teal-200">
            <ShoppingBag className="w-7 h-7" />
          </div>
          <h1 className="font-display text-xl font-bold text-zinc-900">
            Keranjang Belanja Kosong
          </h1>
          <p className="text-sm text-zinc-500 max-w-md mx-auto">
            Tambahkan bahan pokok atau kebutuhan harian ke keranjang untuk
            memesan dengan pembayaran COD.
          </p>
          <button
            type="button"
            onClick={onBackToHome}
            style={{ backgroundColor: storeConfig.primary_color || '#0F4C46' }}
            className="inline-flex items-center justify-center rounded-xl px-6 py-3 text-sm font-semibold text-white hover:opacity-95 min-h-[44px] transition-opacity"
          >
            Mulai Belanja
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // MODE KERANJANG
  // ---------------------------------------------------------------------------
  if (mode === 'cart') {
    return (
      <div className="mx-auto max-w-6xl px-3.5 sm:px-4 md:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-28 md:pb-12 space-y-5 sm:space-y-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToHome}
            aria-label="Kembali ke beranda"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-50"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="font-display text-lg sm:text-xl font-bold text-zinc-900">
            Keranjang Belanja ({cart.reduce((s, i) => s + i.quantity, 0)}{' '}
            barang)
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 lg:gap-6 items-start">
          <div className="md:col-span-7 lg:col-span-8 space-y-3 min-w-0">
            {cart.map((item) => {
              const { product, variant, quantity } = item;
              const itemKey = getCartItemKey(product.id, variant?.id);
              const unitPrice = getEffectiveCartPrice(item);
              const maxStock = getEffectiveCartStock(item);
              const variantLabel = variant
                ? formatVariantDisplayLabel(product.variant_group_name, variant.name)
                : '';

              return (
                <div
                  key={itemKey}
                  className="flex gap-3 sm:gap-4 rounded-xl bg-white border border-zinc-200 p-3 sm:p-4"
                >
                  <img
                    src={product.image_url}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    className="h-20 w-20 sm:h-24 sm:w-24 rounded-lg object-cover bg-stone-100 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <h2 className="text-sm font-semibold text-zinc-900 line-clamp-2 break-words">
                      {product.name}
                    </h2>
                    {variantLabel && (
                      <span className="mt-1 inline-flex items-center rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-900">
                        {variantLabel}
                      </span>
                    )}
                    <p className="mt-1 text-sm font-bold text-zinc-900 font-mono tabular-nums">
                      {formatRupiah(unitPrice)}
                      <span className="text-xs font-sans font-normal text-zinc-500">
                        {' '}
                        / {product.unit}
                      </span>
                    </p>
                    {quantity > maxStock && (
                      <p className="mt-1 text-xs font-semibold text-rose-700">
                        {maxStock <= 0
                          ? 'Stok varian ini habis. Hapus barang ini dari keranjang.'
                          : `Stok tersisa ${maxStock}. Kurangi jumlah pesanan.`}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center rounded-lg border border-zinc-200 bg-stone-50">
                        <button
                          type="button"
                          disabled={quantity <= 1}
                          aria-label="Kurangi jumlah"
                          onClick={() =>
                            onChangeQty(product.id, quantity - 1, variant?.id ?? null)
                          }
                          className="flex h-10 w-10 items-center justify-center text-zinc-700 hover:text-zinc-900 disabled:opacity-40"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-8 text-center text-sm font-bold text-zinc-900 tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          disabled={quantity >= maxStock}
                          aria-label="Tambah jumlah"
                          onClick={() =>
                            onChangeQty(product.id, quantity + 1, variant?.id ?? null)
                          }
                          className="flex h-10 w-10 items-center justify-center text-zinc-700 hover:text-zinc-900 disabled:opacity-40"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="hidden sm:inline text-xs font-bold text-zinc-800 font-mono tabular-nums">
                          {formatRupiah(unitPrice * quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(product.id, variant?.id ?? null)}
                          aria-label={`Hapus ${product.name}`}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="md:col-span-5 lg:col-span-4 rounded-2xl bg-white border border-zinc-200 p-5 space-y-4 md:sticky md:top-20">
            <h2 className="font-display text-base font-bold text-zinc-900">
              Ringkasan Belanja
            </h2>
            <div className="flex items-center justify-between text-sm">
              <span className="text-zinc-600">Subtotal Barang</span>
              <span className="font-bold text-zinc-900 font-mono tabular-nums">
                {formatRupiah(subtotal)}
              </span>
            </div>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Ongkir COD akan ditampilkan pada langkah berikutnya sesuai alamat
              pengantaran Anda.
            </p>
            <button
              type="button"
              disabled={cart.some((c) => c.quantity > getEffectiveCartStock(c))}
              onClick={() => {
                if (!profile) {
                  onRequireLogin();
                } else {
                  onProceedToCheckout();
                }
              }}
              style={{ backgroundColor: storeConfig.primary_color || '#0F4C46' }}
              className="w-full min-h-[48px] rounded-xl px-5 py-3 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 transition-opacity"
            >
              Lanjut ke Checkout COD
            </button>
          </div>
        </div>
      </div>
    );
  }
  
  // ---------------------------------------------------------------------------
  // MODE CHECKOUT
  // ---------------------------------------------------------------------------
  return (
    <div className="mx-auto max-w-6xl px-3.5 sm:px-4 md:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-28 md:pb-12">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBackToCart}
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Keranjang</span>
        </button>
      </div>

      <h1 className="mt-3 font-display text-xl sm:text-2xl font-bold text-zinc-900">
        Checkout Pesanan COD
      </h1>

      {!profile ? (
        <div className="mt-4 rounded-2xl bg-amber-50 border border-amber-200 p-6 space-y-3">
          <p className="text-sm font-bold text-amber-900">
            Pendaftaran Akun Diperlukan Sebelum Checkout
          </p>
          <p className="text-sm text-amber-800">
            Silakan daftar atau masuk terlebih dahulu agar riwayat pesanan dan
            alamat pengantaran Anda terlindungi.
          </p>
          <button
            type="button"
            onClick={onRequireLogin}
            className="rounded-xl bg-teal-800 hover:bg-teal-900 px-5 py-2.5 text-sm font-semibold text-white min-h-[44px]"
          >
            Daftar / Masuk Sekarang
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmitOrder}
          className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-5 lg:gap-6 items-start"
        >
          <div className="md:col-span-7 lg:col-span-8 space-y-5 sm:space-y-6 min-w-0">
            {activeAddress ? (
              <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-teal-800 shrink-0" />
                    <h2 className="font-display text-base font-bold text-zinc-900">
                      1. Alamat Pengiriman COD
                    </h2>
                  </div>
                  {onOpenAddressSettings && (
                    <button
                      type="button"
                      onClick={onOpenAddressSettings}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-800/30 bg-teal-50 hover:bg-teal-100 px-3.5 py-2 text-xs font-semibold text-teal-900 min-h-[40px] transition-colors shrink-0"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>Ganti / Tambah Alamat di Pengaturan</span>
                    </button>
                  )}
                </div>

                <div className="rounded-xl border-2 border-teal-700/70 bg-teal-50/35 p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-zinc-900">
                        {activeAddress.label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-teal-800 px-2 py-0.5 text-[11px] font-semibold text-white">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Alamat Aktif · Sedang Digunakan</span>
                      </span>
                    </div>
                    {addresses.length > 1 && (
                      <span className="text-[11px] font-medium text-teal-900">
                        {addresses.length} alamat tersimpan
                      </span>
                    )}
                  </div>

                  <p className="font-semibold text-zinc-900">
                    {activeAddress.recipient_name} · {activeAddress.phone}
                  </p>
                  <p className="text-zinc-700 leading-relaxed">
                    {activeAddress.street_address}, {activeAddress.village},{' '}
                    {activeAddress.district}, {activeAddress.regency},{' '}
                    {activeAddress.province}
                  </p>
                  {activeAddress.landmark && (
                    <p className="text-zinc-500">Patokan: {activeAddress.landmark}</p>
                  )}
                  <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] text-teal-900">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Alamat tetap sesuai pengaturan akun. Ingin ubah atau pakai alamat lain? Buka menu Pengaturan di tab Profil.
                      </span>
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Catatan untuk Kurir (Opsional)
                  </label>
                  <input
                    maxLength={300}
                    value={courierNote}
                    onChange={(e) => setCourierNote(e.target.value)}
                    placeholder="Contoh: Titip di pos satpam atau hubungi saat sudah di depan pagar"
                    className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <>
                {/* Form Alamat Pertama Kali (Jika akun belum punya alamat) */}
                <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-4">
                  <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs text-teal-950 leading-relaxed">
                    Isi alamat COD Anda sekali saja. Setelah pesanan dibuat, alamat ini otomatis tersimpan sebagai <strong>Alamat Aktif</strong> untuk belanja berikutnya.
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <h2 className="font-display text-base font-bold text-zinc-900">
                      1. Data Penerima &amp; Alamat Lengkap
                    </h2>
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => void handleQuickGpsFill(false)}
                        disabled={gpsFilling}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-800/30 bg-teal-50 hover:bg-teal-100 px-3 py-2 text-xs font-semibold text-teal-900 min-h-[42px] disabled:opacity-70 transition-colors whitespace-nowrap"
                      >
                        {gpsFilling ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {gpsFilling ? 'Mendeteksi...' : 'Isi via GPS'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={clearAddressForm}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-stone-50 hover:bg-stone-100 px-3 py-2 text-xs font-semibold text-zinc-700 min-h-[42px] whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        <span className="truncate">Kosongkan</span>
                      </button>
                    </div>
                  </div>

                  {gpsFillMsg && (
                    <div
                      role={gpsFillStatus === 'warning' ? 'alert' : 'status'}
                      className={`rounded-xl border px-3.5 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        gpsFillStatus === 'warning'
                          ? 'border-amber-200 bg-amber-50 text-amber-950'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        {gpsFillStatus === 'warning' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          {gpsFillStatus === 'warning' && gpsAlertInfo?.title && (
                            <p className="font-bold text-amber-950">
                              {gpsAlertInfo.title}
                            </p>
                          )}
                          <p className="leading-relaxed break-words">{gpsFillMsg}</p>
                        </div>
                      </div>
                      {gpsFillStatus === 'warning' && gpsAlertInfo?.canRetry && (
                        <button
                          type="button"
                          onClick={() => {
                            void handleQuickGpsFill(true);
                          }}
                          disabled={gpsFilling}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 px-3 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 min-h-[38px] disabled:opacity-60"
                        >
                          <LocateFixed className="w-3.5 h-3.5" />
                          <span>Aktifkan &amp; Coba GPS</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Nama Penerima *
                      </label>
                      <input
                        required
                        minLength={2}
                        maxLength={100}
                        value={recipientName}
                        onChange={(e) => setRecipientName(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 mb-1">
                        Nomor Telepon / WhatsApp *
                      </label>
                      <input
                        required
                        type="tel"
                        inputMode="tel"
                        maxLength={20}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Contoh: 081234567890"
                        className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                      />
                    </div>
                  </div>

                  <IndonesiaAddressFields
                    province={province}
                    regency={regency}
                    district={district}
                    village={village}
                    streetAddress={streetAddress}
                    storeRegencyHint={storeConfig.regency_name}
                    onChange={(patch) => {
                      if (patch.province !== undefined) setProvince(patch.province);
                      if (patch.regency !== undefined) setRegency(patch.regency);
                      if (patch.district !== undefined) setDistrict(patch.district);
                      if (patch.village !== undefined) setVillage(patch.village);
                      if (patch.streetAddress !== undefined)
                        setStreetAddress(patch.streetAddress);
                    }}
                  />

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Patokan Lokasi * (Wajib diisi agar kurir mudah menemukan
                      rumah)
                    </label>
                    <input
                      required
                      minLength={3}
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Contoh: Rumah pagar hijau sebelah masjid"
                      className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Catatan untuk Kurir (Opsional)
                    </label>
                    <input
                      maxLength={300}
                      value={courierNote}
                      onChange={(e) => setCourierNote(e.target.value)}
                      placeholder="Contoh: Titip di pos satpam jika rumah sepi"
                      className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Pin Lokasi Pada Peta */}
                <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-teal-800" />
                    <h2 className="font-display text-base font-bold text-zinc-900">
                      2. Pin Lokasi Pengantaran di Peta
                    </h2>
                  </div>

                  <MapPinPicker
                    latitude={latitude}
                    longitude={longitude}
                    storeLat={storeConfig.latitude}
                    storeLng={storeConfig.longitude}
                    confirmed={pinConfirmed}
                    autoDetectGps={false}
                    autoConfirmOnGps
                    onChangeCoords={(lat, lng) => {
                      setLatitude(lat);
                      setLongitude(lng);
                      setPinConfirmed(false);
                      setQuote(null);
                      setQuoteError(null);
                    }}
                    onConfirmCoords={() => setPinConfirmed(true)}
                    onAutoFillAddress={applyResolvedGpsAddress}
                  />
                </div>
              </>
            )}
          </div>
          
          {/* Ringkasan & Total COD */}
          <div className="md:col-span-5 lg:col-span-4 rounded-2xl bg-white border border-zinc-200 p-5 space-y-4 md:sticky md:top-20">
            <h2 className="font-display text-base font-bold text-zinc-900">
              Ringkasan &amp; Ongkir COD
            </h2>

            <div className="space-y-2 text-xs text-zinc-600 border-b border-zinc-100 pb-3">
              {cart.map((c) => (
                <div
                  key={getCartItemKey(c.product.id, c.variant?.id)}
                  className="flex justify-between gap-2"
                >
                  <span className="min-w-0 break-words">
                    {c.product.name}
                    {c.variant ? ` (${c.variant.name})` : ''} × {c.quantity}
                  </span>
                  <span className="font-semibold text-zinc-900 font-mono tabular-nums shrink-0">
                    {formatRupiah(getEffectiveCartPrice(c) * c.quantity)}
                  </span>
                </div>
              ))}
            </div>

            {!pinConfirmed ? (
              <div className="rounded-xl bg-stone-50 border border-zinc-200 p-3.5 text-xs text-zinc-600">
                Ketuk peta dan klik <strong>Konfirmasi Titik Lokasi</strong>{' '}
                untuk menghitung estimasi ongkir pengantaran.
              </div>
            ) : quoteLoading ? (
              <div className="rounded-xl bg-stone-50 p-4 text-xs text-zinc-600 animate-pulse">
                Menghitung estimasi ongkir...
              </div>
            ) : quoteError ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <span>{quoteError}</span>
                  <button
                    type="button"
                    onClick={fetchQuote}
                    className="block font-bold underline"
                  >
                    Coba lagi
                  </button>
                </div>
              </div>
            ) : quote ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-stone-50 border border-zinc-200 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-zinc-900">
                    <Truck className="w-4 h-4 text-teal-800" />
                    <span>
                      {quote.route_distance_km != null
                        ? `Jarak Rute Jalan: ${quote.route_distance_km} km`
                        : 'Ongkir Perlu Konfirmasi Admin'}
                    </span>
                  </div>
                  <p className="text-zinc-600 leading-relaxed">
                    {quote.formula_explanation}
                  </p>
                  {quote.shipping_status === 'pending_confirmation' && (
                    <p className="font-semibold text-amber-800">
                      {quote.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-zinc-600">Subtotal Barang</span>
                    <span className="font-semibold font-mono tabular-nums text-zinc-900">
                      {formatRupiah(quote.subtotal_idr)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-600">
                      {quote.shipping_status === 'pending_confirmation'
                        ? 'Ongkir Sementara'
                        : 'Ongkos Kirim'}
                    </span>
                    <span className="font-semibold font-mono tabular-nums text-zinc-900">
                      {formatRupiah(quote.shipping_fee_idr)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-bold text-zinc-900">
                    <span>Total COD</span>
                    <span className="font-mono tabular-nums text-teal-800">
                      {formatRupiah(quote.total_cod_idr)}
                    </span>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Alamat ringkas preview */}
            {streetAddress && (
              <div className="rounded-xl bg-stone-50 border border-zinc-200/80 p-3 text-xs text-zinc-600 space-y-1 break-words">
                <p className="font-semibold text-zinc-900">Dikirim ke:</p>
                <p>
                  {recipientName} ({phone})
                </p>
                <p>
                  {streetAddress}, {village}, {district}, {regency}
                </p>
                {landmark.trim() && (
                  <p className="text-zinc-500">Patokan: {landmark}</p>
                )}
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-xl border border-zinc-200 p-3 cursor-pointer hover:bg-stone-50">
              <input
                type="checkbox"
                checked={codAgreed}
                onChange={(e) => setCodAgreed(e.target.checked)}
                className="mt-0.5 h-5 w-5 rounded border-zinc-300 accent-teal-800"
              />
              <span className="text-xs text-zinc-700 leading-relaxed">
                Saya menyetujui bahwa pembayaran dilakukan secara{' '}
                <strong>tunai (COD)</strong> saat barang diterima di alamat di
                atas.
              </span>
            </label>

            {submitError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-medium text-rose-800">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              style={
                canSubmit
                  ? { backgroundColor: storeConfig.primary_color || '#0F4C46' }
                  : undefined
              }
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-95 disabled:bg-zinc-200 disabled:text-zinc-500"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'Memproses Pesanan...' : 'Buat Pesanan'}</span>
            </button>
          </div>
        </form>
      )}

      <GpsActivationModal
        info={gpsModalInfo}
        busy={gpsFilling}
        retryNote={gpsRetryNote}
        primaryColor={storeConfig.primary_color}
        onRetry={() => {
          void handleQuickGpsFill(true);
        }}
        onClose={() => {
          setGpsModalInfo(null);
          setGpsRetryNote(null);
        }}
      />
    </div>
  );
};
