import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  Settings,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  Address,
  CartItem,
  Order,
  Profile,
  PublicStoreConfig,
} from '../types/marketplace';
import { apiClient } from '../lib/apiClient';
import { translateSupabaseError } from '../lib/supabase';
import { formatRupiah } from '../lib/format';
import { GpsActivationModal } from '../components/GpsActivationModal';
import {
  DetectedGpsLocation,
  GeolocationErrorInfo,
  ResolvedIndonesiaAddress,
  analyzeGeolocationError,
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

function computeHaversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export const CartAndCheckoutPage: React.FC<CartAndCheckoutPageProps> = ({
  mode,
  cart,
  profile,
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

  // Satu pesanan COD hanya boleh berisi produk dari satu seller_id
  const sellerIds = useMemo(
    () =>
      Array.from(
        new Set(
          cart
            .map((c) => c.product.seller_id)
            .filter((id): id is string => Boolean(id && id.trim()))
        )
      ),
    [cart]
  );
  const hasMultipleSellers = sellerIds.length > 1;
  const hasMissingSeller = cart.length > 0 && sellerIds.length === 0;
  const singleSellerId = sellerIds.length === 1 ? sellerIds[0] : '';

  // Pilihan alamat tersimpan vs alamat baru
  const [selectedAddressId, setSelectedAddressId] = useState<string | 'new'>(
    addresses.length > 0 ? addresses[0].id : 'new'
  );

  const [recipientName, setRecipientName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [province, setProvince] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [addressDetail, setAddressDetail] = useState('');
  const [addrLatitude, setAddrLatitude] = useState<number | null>(null);
  const [addrLongitude, setAddrLongitude] = useState<number | null>(null);
  const [courierNote, setCourierNote] = useState('');
  const [codAgreed, setCodAgreed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const [gpsFilling, setGpsFilling] = useState(false);
  const [gpsFillMsg, setGpsFillMsg] = useState<string | null>(null);
  const [gpsFillStatus, setGpsFillStatus] = useState<'success' | 'warning' | null>(
    null
  );
  const [gpsAlertInfo, setGpsAlertInfo] = useState<GeolocationErrorInfo | null>(
    null
  );
  const [gpsModalInfo, setGpsModalInfo] = useState<GeolocationErrorInfo | null>(
    null
  );
  const [gpsRetryNote, setGpsRetryNote] = useState<string | null>(null);
  const hasAppliedDetectedRef = useRef(false);
  const lastAutoRetryRef = useRef(0);

  const applySavedAddress = (addr: Address) => {
    hasAppliedDetectedRef.current = true;
    setRecipientName(addr.recipient_name ?? '');
    setPhone(addr.phone ?? '');
    setProvince(addr.province ?? '');
    setCity(addr.city ?? addr.regency ?? '');
    setDistrict(addr.district ?? '');
    setPostalCode(addr.postal_code ?? '');
    setAddressDetail(addr.address_detail ?? addr.street_address ?? '');
    setAddrLatitude(
      typeof addr.latitude === 'number' && Number.isFinite(addr.latitude)
        ? addr.latitude
        : null
    );
    setAddrLongitude(
      typeof addr.longitude === 'number' && Number.isFinite(addr.longitude)
        ? addr.longitude
        : null
    );
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setGpsRetryNote(null);
  };

  // Sinkronkan pilihan alamat tersimpan saat daftar alamat dimuat/berubah
  useEffect(() => {
    if (addresses.length === 0) {
      setSelectedAddressId('new');
      return;
    }
    if (selectedAddressId === 'new') return;
    const found = addresses.find((a) => a.id === selectedAddressId) || addresses[0];
    if (found) {
      if (found.id !== selectedAddressId) {
        setSelectedAddressId(found.id);
      }
      applySavedAddress(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addresses, selectedAddressId]);

  // Isi nama & nomor HP dari profil saat masuk mode alamat baru
  useEffect(() => {
    if (!profile) return;
    if (!recipientName && profile.full_name) {
      setRecipientName(profile.full_name);
    }
    if (!phone && profile.phone) {
      setPhone(profile.phone);
    }
  }, [profile, recipientName, phone]);

  const applyResolvedGpsAddress = (resolved: ResolvedIndonesiaAddress) => {
    if (resolved.province) setProvince(resolved.province);
    if (resolved.regency) setCity(resolved.regency);
    if (resolved.district) setDistrict(resolved.district);
    const combined = [
      resolved.streetAddress,
      resolved.village,
      resolved.landmarkHint,
    ]
      .filter((s) => Boolean(s && s.trim()))
      .join(', ');
    if (combined) setAddressDetail(combined);
  };

  useEffect(() => {
    if (
      mode !== 'checkout' ||
      addresses.length > 0 ||
      hasAppliedDetectedRef.current ||
      !detectedLocation?.address
    ) {
      return;
    }
    hasAppliedDetectedRef.current = true;
    applyResolvedGpsAddress(detectedLocation.address);
    if (Number.isFinite(detectedLocation.lat) && Number.isFinite(detectedLocation.lng)) {
      setAddrLatitude(detectedLocation.lat);
      setAddrLongitude(detectedLocation.lng);
    }
    setGpsFillStatus('success');
    setGpsFillMsg(
      'Wilayah alamat terisi otomatis dari lokasi perangkat. Silakan lengkapi kode pos dan detail alamat.'
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, addresses.length, detectedLocation]);

  const handleSelectSavedAddress = (addr: Address) => {
    setSelectedAddressId(addr.id);
    applySavedAddress(addr);
    setSubmitError(null);
  };

  const handleUseNewAddress = () => {
    setSelectedAddressId('new');
    hasAppliedDetectedRef.current = true;
    setRecipientName(profile?.full_name || '');
    setPhone(profile?.phone || '');
    setProvince('');
    setCity('');
    setDistrict('');
    setPostalCode('');
    setAddressDetail('');
    setAddrLatitude(null);
    setAddrLongitude(null);
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setGpsRetryNote(null);
    setSubmitError(null);
  };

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

      setAddrLatitude(Number.isFinite(result.lat) ? result.lat : null);
      setAddrLongitude(Number.isFinite(result.lng) ? result.lng : null);
      setGpsAlertInfo(null);
      setGpsModalInfo(null);
      setGpsRetryNote(null);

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
          'Lokasi wilayah terdeteksi via jaringan. Pastikan kecamatan, kode pos, dan detail rumah Anda sudah sesuai.'
        );
      } else if (resolved) {
        applyResolvedGpsAddress(resolved);
        setGpsFillStatus('success');
        setGpsFillMsg(
          'Provinsi, kota/kabupaten, kecamatan, dan detail jalan terisi dari GPS. Lengkapi kode pos bila diperlukan.'
        );
      } else {
        setGpsFillStatus('warning');
        setGpsFillMsg(
          'Titik GPS ditemukan, tetapi detail wilayah belum terbaca. Silakan lengkapi alamat secara manual.'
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
          'Browser/perangkat masih menolak akses GPS dan deteksi jaringan belum merespons. Pastikan GPS & internet aktif, izinkan Lokasi di setelan browser, atau isi secara manual.'
        );
      } else {
        setGpsRetryNote(null);
      }
    } finally {
      setGpsFilling(false);
    }
  };

  useEffect(() => {
    if (
      mode !== 'checkout' ||
      selectedAddressId !== 'new' ||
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
  }, [mode, selectedAddressId, gpsFilling, gpsAlertInfo]);

  const clearAddressForm = () => {
    hasAppliedDetectedRef.current = true;
    setProvince('');
    setCity('');
    setDistrict('');
    setPostalCode('');
    setAddressDetail('');
    setAddrLatitude(null);
    setAddrLongitude(null);
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setGpsRetryNote(null);
  };

  const shippingEstimate = useMemo(() => {
    const storeLat =
      storeConfig.latitude !== null && storeConfig.latitude !== undefined
        ? Number(storeConfig.latitude)
        : NaN;
    const storeLng =
      storeConfig.longitude !== null && storeConfig.longitude !== undefined
        ? Number(storeConfig.longitude)
        : NaN;
    const hasStoreCoords = Number.isFinite(storeLat) && Number.isFinite(storeLng);
    const hasBuyerCoords =
      addrLatitude !== null &&
      addrLongitude !== null &&
      Number.isFinite(addrLatitude) &&
      Number.isFinite(addrLongitude);

    if (hasStoreCoords && hasBuyerCoords) {
      const rawKm = computeHaversineKm(storeLat, storeLng, addrLatitude, addrLongitude);
      const distanceKm = Math.round(rawKm * 100) / 100;
      const billedKm = storeConfig.round_up_km
        ? Math.max(1, Math.ceil(distanceKm))
        : distanceKm;
      const feeIdr =
        (Number(storeConfig.base_shipping_fee_idr) || 0) +
        Math.round(billedKm * (Number(storeConfig.per_km_fee_idr) || 0));
      const outOfRadius =
        storeConfig.service_radius_km > 0 && distanceKm > storeConfig.service_radius_km;
      return {
        hasCoords: true,
        distanceKm,
        billedKm,
        feeIdr,
        totalCodIdr: subtotal + feeIdr,
        shippingStatus: 'calculated' as const,
        outOfRadius,
      };
    }

    const provisionalFee = Number(storeConfig.provisional_shipping_fee_idr) || 0;
    return {
      hasCoords: false,
      distanceKm: null,
      billedKm: null,
      feeIdr: provisionalFee,
      totalCodIdr: subtotal + provisionalFee,
      shippingStatus: 'pending_confirmation' as const,
      outOfRadius: false,
    };
  }, [
    addrLatitude,
    addrLongitude,
    storeConfig.latitude,
    storeConfig.longitude,
    storeConfig.round_up_km,
    storeConfig.base_shipping_fee_idr,
    storeConfig.per_km_fee_idr,
    storeConfig.provisional_shipping_fee_idr,
    storeConfig.service_radius_km,
    subtotal,
  ]);

  const hasStockError = cart.some(
    (c) => c.quantity > getEffectiveCartStock(c)
  );
  const canSubmit =
    !submitting &&
    !hasStockError &&
    !hasMultipleSellers &&
    !hasMissingSeller &&
    codAgreed;

  // ---------------------------------------------------------------------------
  // Submit pesanan via Supabase RPC create_order
  // ---------------------------------------------------------------------------
  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setSubmitError(null);

    if (!profile) {
      onRequireLogin();
      return;
    }
    if (hasMultipleSellers) {
      setSubmitError(
        'Satu pesanan COD hanya berlaku untuk produk dari satu penjual. Hapus produk dari penjual lain terlebih dahulu.'
      );
      return;
    }
    if (!singleSellerId) {
      setSubmitError(
        'Data penjual pada produk tidak tersedia. Muat ulang katalog lalu coba lagi.'
      );
      return;
    }
    if (hasStockError) {
      setSubmitError(
        'Ada barang yang melebihi stok. Kembali ke keranjang untuk menyesuaikan jumlah.'
      );
      return;
    }

    const cleanRecipient = recipientName.trim();
    const cleanPhone = normalizePhone(phone);
    const cleanProvince = province.trim();
    const cleanCity = city.trim();
    const cleanDistrict = district.trim();
    const cleanPostalCode = postalCode.trim();
    const cleanAddressDetail = addressDetail.trim();

    if (cleanRecipient.length < 2) {
      setSubmitError('Nama penerima minimal 2 karakter.');
      return;
    }
    if (!PHONE_REGEX.test(cleanPhone)) {
      setSubmitError('Nomor telepon tidak valid. Contoh: 081234567890.');
      return;
    }
    if (
      !cleanProvince ||
      !cleanCity ||
      !cleanDistrict ||
      !cleanPostalCode ||
      !cleanAddressDetail
    ) {
      setSubmitError(
        'Lengkapi provinsi, kota/kabupaten, kecamatan, kode pos, dan detail alamat pengiriman.'
      );
      return;
    }
    if (!/^\d{5}$/.test(cleanPostalCode)) {
      setSubmitError('Kode pos harus terdiri dari 5 digit angka.');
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
      const addressPayload = {
        recipient_name: cleanRecipient,
        phone: cleanPhone,
        province: cleanProvince,
        city: cleanCity,
        district: cleanDistrict,
        postal_code: cleanPostalCode,
        address_detail: cleanAddressDetail,
        ...(addrLatitude !== null && addrLongitude !== null
          ? { latitude: addrLatitude, longitude: addrLongitude }
          : {}),
      };

      const created = await apiClient.createOrder({
        seller_id: singleSellerId,
        items: cart.map((c) => ({
          product_id: c.product.id,
          variant_id: c.variant?.id,
          quantity: c.quantity,
        })),
        address: addressPayload,
        courier_note: courierNote.trim(),
        route_distance_km: shippingEstimate.distanceKm,
        shipping_status: shippingEstimate.shippingStatus,
      });

      // Jika pembeli belum memiliki alamat tersimpan sama sekali, simpan otomatis
      if (addresses.length === 0) {
        try {
          await apiClient.createAddress(addressPayload);
          await onAddressesChanged?.();
        } catch {
          // Pesanan sudah dibuat; abaikan jika penyimpanan alamat otomatis gagal
        }
      }

      onOrderCreated(created);
    } catch (err) {
      // Tampilkan pesan error server apa adanya (stok tidak cukup, dsb.)
      setSubmitError(
        err instanceof Error && err.message
          ? err.message
          : translateSupabaseError(err, {
              preserveBusinessMessage: true,
              fallback: 'Gagal membuat pesanan COD. Periksa kembali data Anda.',
            })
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
      <div className="mx-auto max-w-2xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] md:pt-12 pb-[calc(78px+env(safe-area-inset-bottom,0px)+20px)] md:pb-14 text-center">
        <div className="rounded-2xl bg-white border border-zinc-200/90 p-7 sm:p-10 space-y-4 shadow-card">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand-deep border border-[var(--brand)]/20">
            <ShoppingBag className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-[20px] font-bold text-zinc-900 leading-tight">
              Keranjang Belanja Kosong
            </h1>
            <p className="text-[13px] text-zinc-500 max-w-sm mx-auto leading-relaxed">
              Pilih produk kebutuhan harian Anda dan bayar tunai (COD) saat pesanan tiba.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToHome}
            className="btn-brand inline-flex items-center justify-center rounded-xl px-6 text-[14px] font-semibold min-h-[48px] transition duration-150 active:scale-[0.99]"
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
      <div className="mx-auto max-w-6xl px-4 md:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-[calc(78px+env(safe-area-inset-bottom,0px)+20px)] md:pb-12 space-y-4 sm:space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToHome}
            aria-label="Kembali ke beranda"
            className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-50 active:scale-[0.98] transition duration-150 after:absolute after:-inset-0.5"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="font-display text-[20px] font-bold text-zinc-900 leading-tight">
            Keranjang ({cart.reduce((s, i) => s + i.quantity, 0)} item)
          </h1>
        </div>

        {hasMultipleSellers && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3 text-rose-900"
          >
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div className="space-y-1 text-[13px]">
              <p className="font-bold">
                Produk Berasal dari Lebih dari Satu Penjual
              </p>
              <p className="leading-relaxed">
                Satu pesanan COD hanya berlaku untuk produk dari satu penjual. Silakan hapus produk dari penjual lain sebelum melanjutkan ke checkout.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 lg:gap-6 items-start">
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
                  className="flex gap-3 sm:gap-3.5 rounded-2xl bg-white border border-zinc-200/90 p-3.5 shadow-card"
                >
                  <img
                    src={variant?.image_url || product.image_url}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    className="h-20 w-20 sm:h-24 sm:w-24 rounded-xl object-cover bg-stone-100 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <h2 className="text-[14px] font-semibold text-zinc-900 line-clamp-2 break-words leading-snug">
                      {product.name}
                    </h2>
                    {variantLabel && (
                      <span className="mt-1 inline-flex items-center rounded-md border border-[var(--brand)]/20 bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-deep">
                        {variantLabel}
                      </span>
                    )}
                    <p className="mt-1 text-[15px] font-bold text-zinc-900 tabular-nums">
                      {formatRupiah(unitPrice)}
                      <span className="text-[12px] font-normal text-zinc-500">
                        {' '}
                        / {product.unit}
                      </span>
                    </p>
                    {quantity > maxStock && (
                      <p className="mt-1 text-[12px] font-semibold text-rose-700">
                        {maxStock <= 0
                          ? 'Stok varian ini habis. Hapus barang ini dari keranjang.'
                          : `Stok tersisa ${maxStock}. Kurangi jumlah pesanan.`}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center rounded-xl border border-zinc-200 bg-stone-50">
                        <button
                          type="button"
                          disabled={quantity <= 1}
                          aria-label="Kurangi jumlah"
                          onClick={() =>
                            onChangeQty(product.id, quantity - 1, variant?.id ?? null)
                          }
                          className="flex h-11 w-11 items-center justify-center text-zinc-700 hover:text-zinc-900 disabled:opacity-40 active:scale-95 transition duration-150"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-8 text-center text-[14px] font-bold text-zinc-900 tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          disabled={quantity >= maxStock}
                          aria-label="Tambah jumlah"
                          onClick={() =>
                            onChangeQty(product.id, quantity + 1, variant?.id ?? null)
                          }
                          className="flex h-11 w-11 items-center justify-center text-zinc-700 hover:text-zinc-900 disabled:opacity-40 active:scale-95 transition duration-150"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="hidden sm:inline text-[14px] font-bold text-zinc-800 tabular-nums">
                          {formatRupiah(unitPrice * quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(product.id, variant?.id ?? null)}
                          aria-label={`Hapus ${product.name}`}
                          className="flex h-11 w-11 items-center justify-center rounded-xl text-rose-700 hover:bg-rose-50 active:scale-95 transition duration-150"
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

          <div className="md:col-span-5 lg:col-span-4 rounded-2xl bg-white border border-zinc-200/90 p-4 space-y-3.5 shadow-card md:sticky md:top-20">
            <h2 className="font-display text-[16px] font-semibold text-zinc-900">
              Ringkasan Belanja
            </h2>
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="text-zinc-600">Subtotal Barang</span>
              <span className="text-[16px] font-bold text-zinc-900 tabular-nums">
                {formatRupiah(subtotal)}
              </span>
            </div>
            <p className="text-[12px] text-zinc-500 leading-relaxed">
              Harga final, stok terbaru, dan ongkos kirim COD dihitung langsung oleh server saat pesanan dibuat.
            </p>
            <button
              type="button"
              disabled={hasStockError || hasMultipleSellers || hasMissingSeller}
              onClick={() => {
                if (!profile) {
                  onRequireLogin();
                } else {
                  onProceedToCheckout();
                }
              }}
              className="btn-brand w-full min-h-[48px] rounded-xl px-5 text-[14px] font-semibold disabled:opacity-50 transition duration-150 active:scale-[0.99]"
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
    <div className="mx-auto max-w-6xl px-4 md:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-[calc(78px+env(safe-area-inset-bottom,0px)+24px)] md:pb-12">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBackToCart}
          aria-label="Kembali ke Keranjang"
          className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-50 active:scale-[0.98] transition duration-150 after:absolute after:-inset-0.5"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-[20px] font-bold text-zinc-900 leading-tight">
          Checkout Pesanan COD
        </h1>
      </div>

      {hasMultipleSellers && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3 text-rose-900"
        >
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div className="space-y-1.5 text-[13px]">
            <p className="font-bold">
              Satu Pesanan COD Hanya Berlaku untuk Satu Penjual
            </p>
            <p className="leading-relaxed">
              Keranjang Anda berisi produk dari beberapa penjual berbeda. Kembali ke keranjang dan sisakan produk dari satu penjual saja.
            </p>
            <button
              type="button"
              onClick={onBackToCart}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 px-3.5 text-[12px] font-semibold text-white min-h-[40px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Atur Ulang Keranjang</span>
            </button>
          </div>
        </div>
      )}

      {!profile ? (
        <div className="mt-4 rounded-2xl bg-amber-50 border border-amber-200 p-5 space-y-3">
          <p className="text-[15px] font-semibold text-amber-950">
            Masuk Akun Diperlukan Sebelum Checkout
          </p>
          <p className="text-[13px] text-amber-900 leading-relaxed">
            Masuk dengan Google atau kode email agar alamat pengantaran dan riwayat pesanan COD Anda tersimpan aman.
          </p>
          <button
            type="button"
            onClick={onRequireLogin}
            className="btn-brand w-full sm:w-auto rounded-xl px-5 text-[14px] font-semibold min-h-[48px] transition duration-150 active:scale-[0.99]"
          >
            Masuk Sekarang
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmitOrder}
          className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4 lg:gap-6 items-start"
        >
          <div className="md:col-span-7 lg:col-span-8 space-y-4 min-w-0">
            <div className="rounded-2xl bg-white border border-zinc-200/90 p-3.5 sm:p-5 space-y-4 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-5 h-5 text-brand-deep shrink-0" />
                  <h2 className="font-display text-[16px] font-semibold text-zinc-900">
                    Alamat Pengiriman COD
                  </h2>
                </div>
                {onOpenAddressSettings && (
                  <button
                    type="button"
                    onClick={onOpenAddressSettings}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft hover:brightness-95 px-3 text-[12px] font-semibold text-brand-deep min-h-[44px] transition duration-150 active:scale-[0.98] shrink-0"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Kelola Alamat</span>
                  </button>
                )}
              </div>

              {/* Pilihan Alamat Tersimpan */}
              {addresses.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[12px] font-semibold text-zinc-600">
                    Pilih alamat tersimpan atau isi alamat baru:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {addresses.map((addr, idx) => {
                      const isSelected = selectedAddressId === addr.id;
                      return (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => handleSelectSavedAddress(addr)}
                          className={`text-left rounded-xl p-3.5 transition-colors space-y-1 ${
                            isSelected
                              ? 'border-2 border-[var(--brand)] bg-brand-soft/60'
                              : 'border border-zinc-200 bg-white hover:bg-stone-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[13px] text-zinc-900 truncate">
                              {addr.recipient_name}
                            </span>
                            {idx === 0 && (
                              <span className="rounded-md bg-[var(--brand)] px-2 py-0.5 text-[10px] font-semibold text-white shrink-0">
                                Utama
                              </span>
                            )}
                          </div>
                          <p className="text-[12px] text-zinc-700 font-medium">
                            {addr.phone}
                          </p>
                          <p className="text-[12px] text-zinc-600 line-clamp-2 leading-snug">
                            {addr.address_detail}, Kec. {addr.district},{' '}
                            {addr.city}, {addr.province} {addr.postal_code}
                          </p>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={handleUseNewAddress}
                      className={`flex items-center justify-center gap-2 rounded-xl p-3.5 min-h-[76px] text-[13px] font-semibold transition-colors ${
                        selectedAddressId === 'new'
                          ? 'border-2 border-[var(--brand)] bg-brand-soft/60 text-brand-deep'
                          : 'border border-dashed border-zinc-300 bg-stone-50 text-zinc-700 hover:bg-stone-100'
                      }`}
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span>Gunakan Alamat Baru</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Form Alamat (tampil bila memilih Alamat Baru atau belum ada alamat tersimpan) */}
              {(selectedAddressId === 'new' || addresses.length === 0) && (
                <div className="space-y-3.5 rounded-xl border border-zinc-200 bg-stone-50/70 p-3.5 sm:p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-zinc-900">
                      Isi Detail Alamat Pengantaran
                    </p>
                    <div className="grid grid-cols-2 sm:flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleQuickGpsFill(false)}
                        disabled={gpsFilling}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft hover:brightness-95 px-3 text-[12px] font-semibold text-brand-deep min-h-[44px] disabled:opacity-70 transition duration-150 whitespace-nowrap"
                      >
                        {gpsFilling ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{gpsFilling ? 'Mendeteksi...' : 'Isi via GPS'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={clearAddressForm}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white hover:bg-stone-100 px-3 text-[12px] font-semibold text-zinc-700 min-h-[44px] whitespace-nowrap transition duration-150"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        <span>Kosongkan</span>
                      </button>
                    </div>
                  </div>

                  {gpsFillMsg && (
                    <div
                      role={gpsFillStatus === 'warning' ? 'alert' : 'status'}
                      className={`rounded-xl border px-3.5 py-2.5 text-[12px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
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
                        <span className="leading-relaxed break-words">
                          {gpsFillMsg}
                        </span>
                      </div>
                      {gpsFillStatus === 'warning' && gpsAlertInfo?.canRetry && (
                        <button
                          type="button"
                          onClick={() => {
                            void handleQuickGpsFill(true);
                          }}
                          disabled={gpsFilling}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-3 text-[12px] font-semibold text-white whitespace-nowrap shrink-0 min-h-[44px] disabled:opacity-60"
                        >
                          <LocateFixed className="w-3.5 h-3.5" />
                          <span>Aktifkan &amp; Coba GPS</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                        Nama Penerima *
                      </label>
                      <input
                        required
                        minLength={2}
                        maxLength={100}
                        value={recipientName}
                        onChange={(e) => setRecipientName(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                        Nomor WhatsApp *
                      </label>
                      <input
                        required
                        type="tel"
                        inputMode="tel"
                        maxLength={20}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Contoh: 081234567890"
                        className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                        Provinsi *
                      </label>
                      <input
                        required
                        value={province}
                        onChange={(e) => setProvince(e.target.value)}
                        placeholder="Contoh: Jawa Barat"
                        className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                        Kota / Kabupaten *
                      </label>
                      <input
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Contoh: Kabupaten Garut"
                        className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                        Kecamatan *
                      </label>
                      <input
                        required
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                        placeholder="Contoh: Tarogong Kidul"
                        className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                        Kode Pos *
                      </label>
                      <input
                        required
                        inputMode="numeric"
                        maxLength={10}
                        value={postalCode}
                        onChange={(e) =>
                          setPostalCode(e.target.value.replace(/[^\d]/g, ''))
                        }
                        placeholder="Contoh: 44151"
                        className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 tabular-nums focus:border-[var(--brand)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                      Detail Alamat Lengkap *
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={addressDetail}
                      onChange={(e) => setAddressDetail(e.target.value)}
                      placeholder="Nama jalan, nomor rumah, RT/RW, desa/kelurahan, dan patokan lokasi..."
                      className="w-full rounded-xl border border-zinc-300 bg-white p-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                  Catatan untuk Penjual / Kurir (Opsional)
                </label>
                <input
                  maxLength={300}
                  value={courierNote}
                  onChange={(e) => setCourierNote(e.target.value)}
                  placeholder="Contoh: Titip di pos satpam atau hubungi lewat WhatsApp saat tiba"
                  className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--brand)] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Ringkasan & Konfirmasi COD */}
          <div className="md:col-span-5 lg:col-span-4 rounded-2xl bg-white border border-zinc-200/90 p-4 space-y-3.5 shadow-card md:sticky md:top-20">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[16px] font-semibold text-zinc-900">
                Ringkasan Pesanan COD
              </h2>
              {singleSellerId && (
                <span className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                  <Store className="w-3 h-3" />
                  <span>1 Penjual</span>
                </span>
              )}
            </div>

            <div className="space-y-2 text-[13px] text-zinc-600 border-b border-zinc-100 pb-3">
              {cart.map((c) => (
                <div
                  key={getCartItemKey(c.product.id, c.variant?.id)}
                  className="flex justify-between gap-2.5"
                >
                  <span className="min-w-0 break-words">
                    {c.product.name}
                    {c.variant ? ` (${c.variant.name})` : ''} × {c.quantity}
                  </span>
                  <span className="font-semibold text-zinc-900 tabular-nums shrink-0">
                    {formatRupiah(getEffectiveCartPrice(c) * c.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-600">Subtotal Barang</span>
                <span className="font-semibold tabular-nums text-zinc-900">
                  {formatRupiah(subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-600">
                  {shippingEstimate.hasCoords && shippingEstimate.distanceKm !== null
                    ? `Estimasi Ongkir (${shippingEstimate.distanceKm} km${
                        shippingEstimate.billedKm !== null &&
                        shippingEstimate.billedKm !== shippingEstimate.distanceKm
                          ? ` · dibulatkan ${shippingEstimate.billedKm} km`
                          : ''
                      })`
                    : 'Estimasi Ongkir Sementara'}
                </span>
                <span className="font-semibold tabular-nums text-zinc-900">
                  {formatRupiah(shippingEstimate.feeIdr)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-200">
                <span className="font-bold text-zinc-900">Estimasi Total COD</span>
                <span className="text-[16px] font-bold tabular-nums text-brand-deep">
                  {formatRupiah(shippingEstimate.totalCodIdr)}
                </span>
              </div>

              {shippingEstimate.outOfRadius && shippingEstimate.distanceKm !== null && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-950 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Jarak pengantaran ({shippingEstimate.distanceKm} km) melebihi radius layanan toko ({storeConfig.service_radius_km} km). Ongkos kirim final akan dikonfirmasi oleh penjual/server.
                  </span>
                </div>
              )}

              <div className="rounded-xl bg-stone-50 border border-zinc-200 p-3 text-[12px] text-zinc-600 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
                  <Truck className="w-4 h-4 text-brand-deep shrink-0" />
                  <span>Verifikasi Harga &amp; Ongkir Server</span>
                </div>
                <p className="leading-relaxed">
                  {shippingEstimate.hasCoords
                    ? `Estimasi menggunakan tarif dasar ${formatRupiah(
                        storeConfig.base_shipping_fee_idr
                      )} + ${formatRupiah(
                        storeConfig.per_km_fee_idr
                      )}/km. Ongkos kirim & total COD final diverifikasi langsung oleh server saat pesanan dibuat.`
                    : 'Titik GPS alamat belum terdeteksi sehingga ongkir memakai tarif sementara dan dapat dikonfirmasi ulang oleh admin.'}
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-zinc-200 p-3 cursor-pointer hover:bg-stone-50 min-h-[44px] transition duration-150">
              <input
                type="checkbox"
                checked={codAgreed}
                onChange={(e) => setCodAgreed(e.target.checked)}
                className="mt-0.5 h-5 w-5 rounded border-zinc-300 accent-[var(--brand)] shrink-0"
              />
              <span className="text-[12px] text-zinc-700 leading-relaxed">
                Saya setuju membayar secara <strong>tunai (COD)</strong> saat pesanan tiba.
              </span>
            </label>

            {submitError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-[12px] font-medium text-rose-800"
              >
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className={`w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl px-5 text-[15px] font-semibold transition duration-150 active:scale-[0.99] ${
                canSubmit
                  ? 'btn-brand'
                  : 'bg-zinc-200 text-zinc-500 cursor-not-allowed'
              }`}
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{submitting ? 'Memproses Pesanan...' : 'Buat Pesanan COD'}</span>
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
