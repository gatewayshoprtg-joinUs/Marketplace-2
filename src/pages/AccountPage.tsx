import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Loader2,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { Address, Profile, PublicStoreConfig } from '../types/marketplace';
import { ApiError, apiClient } from '../lib/apiClient';
import { supabase, translateSupabaseError } from '../lib/supabase';
import {
  DetectedGpsLocation,
  GeolocationErrorInfo,
  ResolvedIndonesiaAddress,
  analyzeGeolocationError,
  requestLocationSmart,
  reverseGeocodeIndonesia,
  tryTriggerNativeGpsBridge,
} from '../lib/indonesiaRegions';
import { GpsActivationModal } from '../components/GpsActivationModal';
import { NotificationPermissionControl } from '../components/NotificationPermissionControl';

interface AccountPageProps {
  profile: Profile | null;
  storeConfig: PublicStoreConfig;
  addresses: Address[];
  detectedLocation?: DetectedGpsLocation | null;
  initialView?: 'overview' | 'settings';
  onViewChange?: (view: 'overview' | 'settings') => void;
  onRefreshAuthAndData: () => Promise<void>;
  onOpenLogin?: () => void;
  onLoggedOut: () => void;
}

const PHONE_REGEX = /^(\+62|62|0)8\d{7,12}$/;
const normalizePhone = (raw: string) => raw.replace(/[\s().-]/g, '');

export const AccountPage: React.FC<AccountPageProps> = ({
  profile,
  storeConfig,
  addresses,
  detectedLocation,
  initialView = 'overview',
  onViewChange,
  onRefreshAuthAndData,
  onOpenLogin,
  onLoggedOut,
}) => {
  const [view, setView] = useState<'overview' | 'settings'>(initialView);
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [showAddAddr, setShowAddAddr] = useState(false);
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null);
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrProvince, setAddrProvince] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrDistrict, setAddrDistrict] = useState('');
  const [addrPostalCode, setAddrPostalCode] = useState('');
  const [addrDetail, setAddrDetail] = useState('');
  const [addrLatitude, setAddrLatitude] = useState<number | null>(null);
  const [addrLongitude, setAddrLongitude] = useState<number | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);
  const [deletingAddressId, setDeletingAddressId] = useState<string | null>(null);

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
  const lastAutoRetryRef = useRef(0);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  useEffect(() => {
    setFullName(profile?.full_name || '');
    setPhone(profile?.phone || '');
  }, [profile?.id, profile?.full_name, profile?.phone]);

  const changeView = (next: 'overview' | 'settings') => {
    setView(next);
    onViewChange?.(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const primaryAddress = addresses[0] || null;

  const handleGoogleLogin = async () => {
    setErrMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setErrMsg(translateSupabaseError(error));
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setErrMsg(null);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setErrMsg(translateSupabaseError(error));
        return;
      }
      await onRefreshAuthAndData();
      onLoggedOut();
    } catch (err) {
      setErrMsg(translateSupabaseError(err, { fallback: 'Gagal keluar dari akun.' }));
    } finally {
      setLoggingOut(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErrMsg(null);

    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setErrMsg('Nama lengkap minimal 2 karakter.');
      return;
    }
    const cleanPhone = phone.trim() ? normalizePhone(phone) : '';
    if (cleanPhone && !PHONE_REGEX.test(cleanPhone)) {
      setErrMsg('Format nomor WhatsApp tidak valid. Contoh: 081234567890.');
      return;
    }

    setSavingProfile(true);
    try {
      await apiClient.updateMe({
        full_name: cleanName,
        phone: cleanPhone,
      });
      setMsg('Profil berhasil disimpan.');
      await onRefreshAuthAndData();
    } catch (err) {
      setErrMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menyimpan profil.' })
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const applyResolvedAddress = (resolved: ResolvedIndonesiaAddress) => {
    if (resolved.province) setAddrProvince(resolved.province);
    if (resolved.regency) setAddrCity(resolved.regency);
    if (resolved.district) setAddrDistrict(resolved.district);
    const combinedDetail = [
      resolved.streetAddress,
      resolved.village,
      resolved.landmarkHint,
    ]
      .filter((s) => Boolean(s && s.trim()))
      .join(', ');
    if (combinedDetail) {
      setAddrDetail(combinedDetail);
    }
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
          applyResolvedAddress(resolved);
        }
        setGpsFillStatus('warning');
        setGpsFillMsg(
          'Lokasi wilayah terdeteksi via jaringan. Pastikan kecamatan, kode pos, dan detail alamat sesuai rumah Anda.'
        );
      } else if (resolved) {
        applyResolvedAddress(resolved);
        setGpsFillStatus('success');
        setGpsFillMsg(
          'Provinsi, kota/kabupaten, kecamatan, dan detail jalan terisi dari GPS. Lengkapi kode pos bila diperlukan.'
        );
      } else {
        setGpsFillStatus('warning');
        setGpsFillMsg(
          'Titik GPS ditemukan, tetapi detail wilayah belum terbaca. Silakan isi alamat secara manual.'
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
      !showAddAddr ||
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
  }, [showAddAddr, gpsFilling, gpsAlertInfo]);

  const openNewAddressForm = () => {
    setEditingAddrId(null);
    setAddrRecipient(profile?.full_name || '');
    setAddrPhone(profile?.phone || '');
    setAddrProvince(detectedLocation?.address?.province || '');
    setAddrCity(detectedLocation?.address?.regency || '');
    setAddrDistrict(detectedLocation?.address?.district || '');
    setAddrPostalCode('');
    const detectedDetail = detectedLocation?.address
      ? [
          detectedLocation.address.streetAddress,
          detectedLocation.address.village,
          detectedLocation.address.landmarkHint,
        ]
          .filter((s) => Boolean(s && s.trim()))
          .join(', ')
      : '';
    setAddrDetail(detectedDetail);
    setAddrLatitude(
      detectedLocation && Number.isFinite(detectedLocation.lat)
        ? detectedLocation.lat
        : null
    );
    setAddrLongitude(
      detectedLocation && Number.isFinite(detectedLocation.lng)
        ? detectedLocation.lng
        : null
    );
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setGpsRetryNote(null);
    setErrMsg(null);
    setShowAddAddr(true);
  };

  const openEditAddress = (a: Address) => {
    setEditingAddrId(a.id);
    setAddrRecipient(a.recipient_name || '');
    setAddrPhone(a.phone || '');
    setAddrProvince(a.province || '');
    setAddrCity(a.city || a.regency || '');
    setAddrDistrict(a.district || '');
    setAddrPostalCode(a.postal_code || '');
    setAddrDetail(a.address_detail || a.street_address || '');
    setAddrLatitude(
      typeof a.latitude === 'number' && Number.isFinite(a.latitude)
        ? a.latitude
        : null
    );
    setAddrLongitude(
      typeof a.longitude === 'number' && Number.isFinite(a.longitude)
        ? a.longitude
        : null
    );
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setGpsRetryNote(null);
    setErrMsg(null);
    setShowAddAddr(true);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setMsg(null);

    const recipient_name = addrRecipient.trim();
    const cleanPhone = normalizePhone(addrPhone);
    const province = addrProvince.trim();
    const city = addrCity.trim();
    const district = addrDistrict.trim();
    const postal_code = addrPostalCode.trim();
    const address_detail = addrDetail.trim();

    if (recipient_name.length < 2) {
      setErrMsg('Nama penerima minimal 2 karakter.');
      return;
    }
    if (!PHONE_REGEX.test(cleanPhone)) {
      setErrMsg('Nomor WhatsApp penerima tidak valid. Contoh: 081234567890.');
      return;
    }
    if (!province || !city || !district || !postal_code || !address_detail) {
      setErrMsg(
        'Lengkapi provinsi, kota/kabupaten, kecamatan, kode pos, dan detail alamat.'
      );
      return;
    }
    if (!/^\d{5}$/.test(postal_code)) {
      setErrMsg('Kode pos harus terdiri dari 5 digit angka.');
      return;
    }

    const payload: Omit<Address, 'id'> = {
      recipient_name,
      phone: cleanPhone,
      province,
      city,
      district,
      postal_code,
      address_detail,
      ...(addrLatitude !== null && addrLongitude !== null
        ? { latitude: addrLatitude, longitude: addrLongitude }
        : {}),
    };

    setSavingAddress(true);
    try {
      if (editingAddrId) {
        await apiClient.updateAddress(editingAddrId, payload);
        setMsg('Alamat pengiriman berhasil diperbarui.');
      } else {
        await apiClient.createAddress(payload);
        setMsg('Alamat pengiriman baru berhasil disimpan.');
      }
      setShowAddAddr(false);
      setEditingAddrId(null);
      await onRefreshAuthAndData();
    } catch (err) {
      setErrMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menyimpan alamat.' })
      );
    } finally {
      setSavingAddress(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    if (deletingAddressId) return;
    setErrMsg(null);
    setMsg(null);
    setDeletingAddressId(id);
    try {
      await apiClient.deleteAddress(id);
      setMsg('Alamat berhasil dihapus.');
      if (editingAddrId === id) {
        setShowAddAddr(false);
        setEditingAddrId(null);
      }
      await onRefreshAuthAndData();
    } catch (err) {
      setErrMsg(
        err instanceof ApiError
          ? err.message
          : translateSupabaseError(err, { fallback: 'Gagal menghapus alamat.' })
      );
    } finally {
      setDeletingAddressId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-[calc(78px+env(safe-area-inset-bottom,0px)+20px)] md:pb-12 space-y-4 sm:space-y-5">
      {/* Header Profil Pembeli + Pengaturan */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {profile && view === 'settings' && (
            <button
              type="button"
              onClick={() => changeView('overview')}
              aria-label="Kembali ke Profil"
              className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-50 active:scale-[0.98] transition duration-150 after:absolute after:-inset-0.5"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-[20px] font-bold text-zinc-900 leading-tight truncate">
              {profile && view === 'settings' ? 'Pengaturan' : 'Akun Saya'}
            </h1>
            {profile && view === 'settings' && (
              <p className="text-[13px] text-zinc-500">
                Kelola alamat pengiriman COD, notifikasi, dan keamanan akun.
              </p>
            )}
          </div>
        </div>

        {profile && (
          <button
            type="button"
            onClick={() =>
              changeView(view === 'settings' ? 'overview' : 'settings')
            }
            aria-label={
              view === 'settings'
                ? 'Kembali ke tampilan profil'
                : 'Buka pengaturan akun dan alamat'
            }
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 text-[13px] font-semibold min-h-[44px] transition duration-150 active:scale-[0.98] shrink-0 ${
              view === 'settings'
                ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                : 'border-zinc-200 bg-white text-zinc-800 hover:border-[var(--brand)]/40 hover:bg-brand-soft/60'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>{view === 'settings' ? 'Tutup' : 'Pengaturan'}</span>
          </button>
        )}
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-[13px] font-semibold text-emerald-800">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-[13px] font-semibold text-rose-800">
          {errMsg}
        </div>
      )}

      {!profile ? (
        <div className="rounded-2xl bg-white border border-zinc-200/90 p-6 sm:p-8 text-center space-y-4 shadow-card">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand-deep border border-[var(--brand)]/20">
            <User className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-[18px] font-bold text-zinc-900">
              Masuk untuk Melanjutkan Belanja COD
            </h2>
            <p className="text-[13px] text-zinc-600 max-w-md mx-auto leading-relaxed">
              Simpan alamat pengiriman Anda sekali saja agar checkout COD berikutnya lebih cepat dan riwayat pesanan tercatat aman.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (onOpenLogin) {
                onOpenLogin();
              } else {
                void handleGoogleLogin();
              }
            }}
            className="btn-brand w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-6 text-[14px] font-semibold min-h-[48px] transition duration-150 active:scale-[0.99]"
          >
            <LogIn className="w-4 h-4" />
            <span>Masuk dengan Google / Email</span>
          </button>
        </div>
      ) : view === 'overview' ? (
        <>
          {/* Kartu Identitas Profil */}
          <div className="rounded-2xl bg-white border border-zinc-200/90 p-4 sm:p-5 space-y-4 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)] text-white font-display font-bold text-[16px]">
                  {(profile.full_name || profile.email || 'P')
                    .trim()
                    .charAt(0)
                    .toUpperCase()}
                </div>
                <div className="min-w-0">
                  {profile.email && (
                    <p className="text-[12px] font-medium text-zinc-500 break-words">
                      {profile.email}
                    </p>
                  )}
                  <h2 className="font-display text-[16px] font-bold text-zinc-900 mt-0.5 break-words">
                    {profile.full_name || 'Pengguna Pasar Lokal'}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-[13px] font-semibold text-zinc-700 hover:bg-stone-50 min-h-[44px] transition duration-150 disabled:opacity-60"
              >
                {loggingOut ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogOut className="w-4 h-4" />
                )}
                <span>{loggingOut ? 'Keluar...' : 'Keluar'}</span>
              </button>
            </div>

            <form
              onSubmit={handleSaveProfile}
              className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end"
            >
              <div>
                <label className="block text-[12px] font-semibold text-zinc-700 mb-1.5">
                  Nama Lengkap *
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama lengkap Anda"
                  className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-zinc-700 mb-1.5">
                  Nomor WhatsApp
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  maxLength={20}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 pt-0.5">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="btn-brand w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-6 text-[14px] font-semibold min-h-[48px] transition duration-150 active:scale-[0.99] disabled:opacity-70"
                >
                  {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{savingProfile ? 'Menyimpan...' : 'Simpan Profil'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Ringkasan Alamat Pengiriman COD */}
          <div className="rounded-2xl bg-white border border-zinc-200/90 p-4 sm:p-5 space-y-3 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-brand-deep shrink-0" />
                <h2 className="font-display text-[16px] font-semibold text-zinc-900">
                  Alamat Pengiriman COD
                </h2>
              </div>
              <button
                type="button"
                onClick={() => changeView('settings')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft hover:brightness-95 px-3 text-[12px] font-semibold text-brand-deep min-h-[44px] transition duration-150"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Kelola Alamat</span>
              </button>
            </div>

            {primaryAddress ? (
              <div className="rounded-xl border border-[var(--brand)]/35 bg-brand-soft/60 p-3.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--brand)] px-2 py-0.5 text-[11px] font-semibold text-white">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Alamat Utama</span>
                  </span>
                  {addresses.length > 1 && (
                    <span className="text-[11px] font-medium text-brand-deep">
                      {addresses.length} alamat tersimpan
                    </span>
                  )}
                </div>

                <p className="text-[13px] font-semibold text-zinc-800 pt-0.5">
                  {primaryAddress.recipient_name} · {primaryAddress.phone}
                </p>
                <p className="text-[13px] text-zinc-700 leading-snug line-clamp-2">
                  {primaryAddress.address_detail}, Kec. {primaryAddress.district},{' '}
                  {primaryAddress.city}, {primaryAddress.province}{' '}
                  {primaryAddress.postal_code}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-[13px] text-amber-950 space-y-0.5">
                  <p className="font-semibold">Belum ada alamat tersimpan</p>
                  <p className="text-[12px] text-amber-800">
                    Tambahkan alamat pengantaran agar checkout COD lebih cepat.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    changeView('settings');
                    openNewAddressForm();
                  }}
                  className="btn-brand inline-flex items-center justify-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold min-h-[48px] shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Alamat</span>
                </button>
              </div>
            )}
          </div>

          {/* Menu Cepat ke Pengaturan */}
          <div className="rounded-2xl bg-white border border-zinc-200/90 overflow-hidden shadow-card">
            <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-100 flex items-center gap-2">
              <Settings className="w-4 h-4 text-zinc-700" />
              <h2 className="font-display text-[16px] font-semibold text-zinc-900">
                Pengaturan Akun &amp; Preferensi
              </h2>
            </div>
            <div className="divide-y divide-zinc-100">
              <button
                type="button"
                onClick={() => changeView('settings')}
                className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3.5 text-left hover:bg-stone-50 transition duration-150"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-deep">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-zinc-900">
                      Daftar Alamat Pengiriman
                    </p>
                    <p className="text-[12px] text-zinc-500 truncate">
                      {addresses.length > 0
                        ? `${addresses.length} alamat tersimpan (${primaryAddress?.city || '-'})`
                        : 'Tambah alamat untuk pengantaran COD'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => changeView('settings')}
                className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3.5 text-left hover:bg-stone-50 transition duration-150"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-zinc-900">
                      Notifikasi Pesanan &amp; Obrolan
                    </p>
                    <p className="text-[12px] text-zinc-500 truncate">
                      Atur izin pemberitahuan status kurir &amp; balasan admin
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => changeView('settings')}
                className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3.5 text-left hover:bg-stone-50 transition duration-150"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-zinc-700">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-zinc-900">
                      Privasi &amp; Keamanan Akun
                    </p>
                    <p className="text-[12px] text-zinc-500 truncate">
                      Informasi perlindungan data pribadi dan sesi masuk
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>
            </div>
          </div>
        </>
      ) : (
        /* TAB PENGATURAN LENGKAP */
        <div className="space-y-4 sm:space-y-5">
          {/* 1. Pengaturan Alamat Pengiriman COD */}
          <div className="rounded-2xl bg-white border border-zinc-200/90 p-4 sm:p-5 space-y-4 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <h2 className="font-display text-[16px] font-semibold text-zinc-900">
                  Daftar Alamat Pengiriman COD
                </h2>
                <p className="text-[13px] text-zinc-500 leading-relaxed">
                  Simpan alamat rumah, kantor, atau keluarga untuk mempercepat checkout COD.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  showAddAddr ? setShowAddAddr(false) : openNewAddressForm()
                }
                className="btn-brand inline-flex items-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold min-h-[48px] transition duration-150 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{showAddAddr ? 'Tutup Form' : 'Tambah Alamat Baru'}</span>
              </button>
            </div>

            {showAddAddr && (
              <form
                onSubmit={handleSaveAddress}
                className="rounded-xl border border-zinc-200 bg-stone-50 p-4 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
                  <p className="text-[14px] font-semibold text-zinc-900">
                    {editingAddrId
                      ? 'Ubah Alamat Tersimpan'
                      : 'Tambah Alamat Pengiriman Baru'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleQuickGpsFill(false)}
                    disabled={gpsFilling}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft hover:brightness-95 px-3.5 text-[12px] font-semibold text-brand-deep min-h-[44px] disabled:opacity-70 transition duration-150"
                  >
                    {gpsFilling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{gpsFilling ? 'Mendeteksi...' : 'Isi via GPS'}</span>
                  </button>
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
                      value={addrRecipient}
                      onChange={(e) => setAddrRecipient(e.target.value)}
                      placeholder="Nama lengkap penerima"
                      className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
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
                      value={addrPhone}
                      onChange={(e) => setAddrPhone(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                      Provinsi *
                    </label>
                    <input
                      required
                      value={addrProvince}
                      onChange={(e) => setAddrProvince(e.target.value)}
                      placeholder="Contoh: Jawa Barat"
                      className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                      Kota / Kabupaten *
                    </label>
                    <input
                      required
                      value={addrCity}
                      onChange={(e) => setAddrCity(e.target.value)}
                      placeholder="Contoh: Kabupaten Garut"
                      className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                      Kecamatan *
                    </label>
                    <input
                      required
                      value={addrDistrict}
                      onChange={(e) => setAddrDistrict(e.target.value)}
                      placeholder="Contoh: Tarogong Kidul"
                      className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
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
                      value={addrPostalCode}
                      onChange={(e) =>
                        setAddrPostalCode(e.target.value.replace(/[^\d]/g, ''))
                      }
                      placeholder="Contoh: 44151"
                      className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 tabular-nums focus:border-[var(--brand)] focus:outline-none"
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
                    value={addrDetail}
                    onChange={(e) => setAddrDetail(e.target.value)}
                    placeholder="Nama jalan, nomor rumah, RT/RW, kelurahan/desa, serta patokan rumah..."
                    className="w-full rounded-xl border border-zinc-300 bg-white p-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 sm:flex gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={savingAddress}
                    className="btn-brand inline-flex items-center justify-center gap-2 rounded-xl px-5 text-[14px] font-semibold min-h-[48px] disabled:opacity-70 transition duration-150"
                  >
                    {savingAddress && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{savingAddress ? 'Menyimpan...' : 'Simpan Alamat'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddAddr(false);
                      setEditingAddrId(null);
                    }}
                    className="rounded-xl border border-zinc-300 bg-white px-5 text-[14px] font-semibold text-zinc-700 hover:bg-stone-50 min-h-[48px]"
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

            {addresses.length === 0 ? (
              <p className="text-[13px] text-zinc-500">
                Belum ada alamat tersimpan. Klik <strong>Tambah Alamat Baru</strong>{' '}
                untuk mengatur alamat pengantaran COD Anda.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {addresses.map((a, idx) => {
                  const isFirst = idx === 0;
                  const isDeletingThis = deletingAddressId === a.id;
                  return (
                    <div
                      key={a.id}
                      className={`flex flex-col justify-between gap-3 rounded-2xl p-4 text-[13px] transition-colors ${
                        isFirst
                          ? 'border-2 border-[var(--brand)] bg-brand-soft/60'
                          : 'border border-zinc-200 bg-white'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0 break-words">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-semibold text-[14px] text-zinc-900">
                            <MapPin
                              className={`w-4 h-4 shrink-0 ${
                                isFirst ? 'text-brand-deep' : 'text-zinc-500'
                              }`}
                            />
                            <span className="truncate">{a.recipient_name}</span>
                          </div>
                          {isFirst && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--brand)] px-2 py-0.5 text-[11px] font-semibold text-white">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Alamat Utama</span>
                            </span>
                          )}
                        </div>

                        <p className="text-zinc-800 font-semibold">{a.phone}</p>
                        <p className="text-zinc-600 leading-relaxed">
                          {a.address_detail}
                        </p>
                        <p className="text-[12px] text-zinc-500">
                          Kec. {a.district}, {a.city}, {a.province} {a.postal_code}
                        </p>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-zinc-200/70">
                        <button
                          type="button"
                          onClick={() => openEditAddress(a)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 text-[12px] font-semibold text-zinc-700 hover:bg-stone-50 min-h-[44px]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Ubah</span>
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingThis}
                          onClick={() => void handleDeleteAddress(a.id)}
                          aria-label={`Hapus alamat ${a.recipient_name}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-[12px] font-semibold text-rose-700 hover:bg-rose-100 min-h-[44px] disabled:opacity-60"
                        >
                          {isDeletingThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isDeletingThis ? 'Menghapus...' : 'Hapus'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Pengaturan Notifikasi & Privasi Keamanan Akun */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <NotificationPermissionControl
              role="buyer"
              variant="card"
              storeName={storeConfig.store_name}
              accentColor={storeConfig.primary_color}
            />

            <div className="rounded-2xl bg-white border border-zinc-200/90 p-4 sm:p-5 space-y-3.5 shadow-card">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-zinc-900">
                <ShieldCheck className="w-4 h-4 text-brand-deep shrink-0" />
                <span>Privasi &amp; Keamanan Akun</span>
              </div>
              <p className="text-[13px] text-zinc-600 leading-relaxed">
                Akun Anda terlindungi oleh autentikasi tanpa kata sandi dan aturan akses data tingkat baris di server. Data alamat dan profil hanya dapat dilihat serta diubah oleh akun Anda sendiri.
              </p>
              <p className="text-[12px] text-zinc-500 leading-relaxed">
                Izin GPS hanya dipakai atas permintaan Anda untuk mengisi provinsi, kota/kabupaten, dan kecamatan secara cepat.
              </p>
            </div>
          </div>
        </div>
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
