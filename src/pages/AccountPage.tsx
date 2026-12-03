import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Loader2,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Plus,
  Settings,
  ShieldAlert,
  Trash2,
  User,
} from 'lucide-react';
import { IS_DEMO_MODE } from '../config/storeConfig';
import {
  Address,
  Profile,
  PublicStoreConfig,
} from '../types/marketplace';
import { ApiError, apiClient, setDemoRole } from '../lib/apiClient';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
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
import { MapPinPicker } from '../components/MapPinPicker';
import { IndonesiaAddressFields } from '../components/IndonesiaAddressFields';
import { GpsActivationModal } from '../components/GpsActivationModal';
import { NotificationPermissionControl } from '../components/NotificationPermissionControl';

interface AccountPageProps {
  profile: Profile | null;
  accessToken: string | null;
  storeConfig: PublicStoreConfig;
  addresses: Address[];
  detectedLocation?: DetectedGpsLocation | null;
  initialView?: 'overview' | 'settings';
  onViewChange?: (view: 'overview' | 'settings') => void;
  onRefreshAuthAndData: () => Promise<void>;
  onOpenLogin?: () => void;
  onLoggedOut: () => void;
}

export const AccountPage: React.FC<AccountPageProps> = ({
  profile,
  accessToken,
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
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [showAddAddr, setShowAddAddr] = useState(false);
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null);
  const [addrLabel, setAddrLabel] = useState('Rumah');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrProvince, setAddrProvince] = useState('');
  const [addrRegency, setAddrRegency] = useState('');
  const [addrDistrict, setAddrDistrict] = useState('');
  const [addrVillage, setAddrVillage] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [addrLat, setAddrLat] = useState<number | null>(null);
  const [addrLng, setAddrLng] = useState<number | null>(null);
  const [addrPinConfirmed, setAddrPinConfirmed] = useState(false);
  const [addrMakeActive, setAddrMakeActive] = useState(true);
  const [savingAddress, setSavingAddress] = useState(false);
  const [settingActiveId, setSettingActiveId] = useState<string | null>(null);
  const [gpsFilling, setGpsFilling] = useState(false);
  const [gpsFillMsg, setGpsFillMsg] = useState<string | null>(null);
  const [gpsFillStatus, setGpsFillStatus] = useState<'success' | 'warning' | null>(null);
  const [gpsAlertInfo, setGpsAlertInfo] = useState<GeolocationErrorInfo | null>(null);
  const [gpsModalInfo, setGpsModalInfo] = useState<GeolocationErrorInfo | null>(null);
  const [gpsRetryNote, setGpsRetryNote] = useState<string | null>(null);
  const lastAutoRetryRef = useRef(0);

  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  const changeView = (next: 'overview' | 'settings') => {
    setView(next);
    onViewChange?.(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeAddress = useMemo(
    () => addresses.find((a) => a.is_primary) || addresses[0] || null,
    [addresses]
  );

  const sortedAddresses = useMemo(
    () =>
      [...addresses].sort((a, b) => {
        const aIsActive = activeAddress ? a.id === activeAddress.id : a.is_primary;
        const bIsActive = activeAddress ? b.id === activeAddress.id : b.is_primary;
        return Number(bIsActive) - Number(aIsActive);
      }),
    [addresses, activeAddress]
  );

  useEffect(() => {
    setFullName(profile?.full_name || '');
    setPhone(profile?.phone || '');
  }, [profile?.id, profile?.full_name, profile?.phone]);

  const handleGoogleLogin = async () => {
    setErrMsg(null);
    if (IS_DEMO_MODE) {
      setDemoRole('buyer');
      await onRefreshAuthAndData();
      return;
    }
    if (!supabase || !isSupabaseConfigured) {
      setErrMsg(
        'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum dikonfigurasi.'
      );
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setErrMsg(error.message);
    }
  };

  const handleLogout = async () => {
    if (IS_DEMO_MODE) {
      setDemoRole('guest');
      await onRefreshAuthAndData();
      onLoggedOut();
      return;
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    await onRefreshAuthAndData();
    onLoggedOut();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setMsg(null);
    setErrMsg(null);
    try {
      await apiClient.updateMe(
        { full_name: fullName.trim(), phone: phone.trim() },
        accessToken
      );
      setMsg('Profil berhasil disimpan.');
      await onRefreshAuthAndData();
    } catch (err) {
      setErrMsg(
        err instanceof ApiError ? err.message : 'Gagal menyimpan profil.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const applyResolvedAddress = (resolved: ResolvedIndonesiaAddress) => {
    const regencyChanged =
      Boolean(resolved.regency) &&
      Boolean(addrRegency.trim()) &&
      normalizeRegionText(resolved.regency) !== normalizeRegionText(addrRegency);

    if (resolved.province) setAddrProvince(resolved.province);
    if (resolved.regency) setAddrRegency(resolved.regency);
    if (regencyChanged) {
      setAddrDistrict(resolved.district || '');
      setAddrVillage(resolved.village || '');
    } else {
      if (resolved.district) setAddrDistrict(resolved.district);
      if (resolved.village) setAddrVillage(resolved.village);
    }
    if (resolved.streetAddress) setAddrStreet(resolved.streetAddress);
    if (resolved.landmarkHint) {
      setAddrLandmark((prev) =>
        !prev.trim() || prev.trim().startsWith('Dekat ')
          ? resolved.landmarkHint
          : prev
      );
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

      setAddrLat(result.lat);
      setAddrLng(result.lng);
      setAddrPinConfirmed(true);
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
          'Lokasi wilayah terdeteksi otomatis via jaringan karena izin GPS presisi browser sedang dibatasi. Pastikan detail jalan & geser pin peta ke titik rumah Anda.'
        );
      } else if (resolved) {
        applyResolvedAddress(resolved);
        setGpsFillStatus('success');
        setGpsFillMsg('Alamat dan titik peta berhasil diisi otomatis dari GPS.');
      } else {
        setGpsFillStatus('success');
        setGpsFillMsg('Titik GPS ditemukan. Silakan lengkapi baris alamat secara manual.');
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
    setAddrLabel(addresses.length === 0 ? 'Rumah' : 'Alamat Baru');
    setAddrRecipient(profile?.full_name || '');
    setAddrPhone(profile?.phone || '');
    setAddrProvince(detectedLocation?.address?.province || '');
    setAddrRegency(detectedLocation?.address?.regency || '');
    setAddrDistrict(detectedLocation?.address?.district || '');
    setAddrVillage(detectedLocation?.address?.village || '');
    setAddrStreet(detectedLocation?.address?.streetAddress || '');
    setAddrLandmark(detectedLocation?.address?.landmarkHint || '');
    setAddrLat(detectedLocation ? detectedLocation.lat : null);
    setAddrLng(detectedLocation ? detectedLocation.lng : null);
    setAddrPinConfirmed(Boolean(detectedLocation));
    setAddrMakeActive(addresses.length === 0);
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setGpsRetryNote(null);
    setShowAddAddr(true);
  };

  const openEditAddress = (a: Address) => {
    setEditingAddrId(a.id);
    setAddrLabel(a.label);
    setAddrRecipient(a.recipient_name);
    setAddrPhone(a.phone);
    setAddrProvince(a.province);
    setAddrRegency(a.regency);
    setAddrDistrict(a.district);
    setAddrVillage(a.village);
    setAddrStreet(a.street_address);
    setAddrLandmark(a.landmark);
    setAddrLat(a.latitude);
    setAddrLng(a.longitude);
    setAddrPinConfirmed(true);
    setAddrMakeActive(a.is_primary || addresses.length <= 1);
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setShowAddAddr(true);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setMsg(null);
    if (!addrPinConfirmed || addrLat === null || addrLng === null) {
      setErrMsg('Harap konfirmasi titik pin lokasi pada peta.');
      return;
    }
    const mustBeActive =
      addresses.length === 0 ||
      (editingAddrId !== null && addresses.length === 1) ||
      addrMakeActive;

    const payload = {
      label: addrLabel.trim() || 'Rumah',
      recipient_name: addrRecipient.trim(),
      phone: addrPhone.trim(),
      province: addrProvince.trim(),
      regency: addrRegency.trim(),
      district: addrDistrict.trim(),
      village: addrVillage.trim(),
      street_address: addrStreet.trim(),
      house_number: '',
      landmark: addrLandmark.trim(),
      latitude: addrLat,
      longitude: addrLng,
      is_primary: mustBeActive,
    };
    setSavingAddress(true);
    try {
      if (editingAddrId) {
        await apiClient.updateAddress(editingAddrId, payload, accessToken);
        setMsg('Alamat pengiriman berhasil diperbarui.');
      } else {
        await apiClient.createAddress(payload, accessToken);
        setMsg(
          mustBeActive
            ? 'Alamat baru ditambahkan dan langsung dijadikan alamat COD aktif.'
            : 'Alamat cadangan baru berhasil ditambahkan.'
        );
      }
      setShowAddAddr(false);
      setEditingAddrId(null);
      await onRefreshAuthAndData();
    } catch (err) {
      setErrMsg(
        err instanceof ApiError ? err.message : 'Gagal menyimpan alamat.'
      );
    } finally {
      setSavingAddress(false);
    }
  };

  const handleSetActiveAddress = async (id: string) => {
    if (settingActiveId) return;
    setErrMsg(null);
    setMsg(null);
    setSettingActiveId(id);
    try {
      const updated = await apiClient.setActiveAddress(id, addresses, accessToken);
      await onRefreshAuthAndData();
      setMsg(
        `Alamat "${updated.label}" sekarang aktif dan akan digunakan otomatis saat checkout COD.`
      );
    } catch (err) {
      setErrMsg(
        err instanceof ApiError ? err.message : 'Gagal mengganti alamat aktif.'
      );
    } finally {
      setSettingActiveId(null);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    setErrMsg(null);
    setMsg(null);
    try {
      await apiClient.deleteAddress(id, accessToken);
      setMsg('Alamat berhasil dihapus.');
      await onRefreshAuthAndData();
    } catch (err) {
      setErrMsg(
        err instanceof ApiError ? err.message : 'Gagal menghapus alamat.'
      );
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await apiClient.deleteMe(accessToken);
      if (IS_DEMO_MODE) {
        setDemoRole('guest');
      }
      if (supabase) await supabase.auth.signOut();
      setConfirmDeleteAccount(false);
      await onRefreshAuthAndData();
      onLoggedOut();
    } catch (err) {
      setErrMsg(
        err instanceof ApiError ? err.message : 'Gagal menghapus akun.'
      );
    }
  };

  const isEditingLastPrimary =
    editingAddrId !== null &&
    addresses.length === 1 &&
    addresses[0].id === editingAddrId;
  const forcePrimaryCheckbox = addresses.length === 0 || isEditingLastPrimary;

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-[calc(78px+env(safe-area-inset-bottom,0px)+20px)] md:pb-12 space-y-4 sm:space-y-5">
      {/* Header Profil Pembeli + Ikon Pengaturan */}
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
              {profile && view === 'settings' ? 'Pengaturan' : 'Profil Pembeli'}
            </h1>
            {profile && view === 'settings' && (
              <p className="text-[13px] text-zinc-500">
                Kelola alamat pengiriman, notifikasi, dan privasi akun.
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
              Daftar atau Masuk sebagai Pembeli
            </h2>
            <p className="text-[13px] text-zinc-600 max-w-md mx-auto leading-relaxed">
              Simpan alamat pengiriman Anda sekali saja agar checkout COD berikutnya lebih cepat.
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
            <span>Daftar / Masuk Akun</span>
          </button>
        </div>
      ) : view === 'overview' ? (
        <>
          {/* Kartu Identitas Profil */}
          <div className="rounded-2xl bg-white border border-zinc-200/90 p-4 sm:p-5 space-y-4 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)] text-white font-display font-bold text-[16px]">
                  {(profile.full_name || 'P').trim().charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-zinc-500 break-words">
                    {profile.email}
                  </p>
                  <h2 className="font-display text-[16px] font-bold text-zinc-900 mt-0.5 break-words">
                    {profile.full_name || 'Profil Pembeli'}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-[13px] font-semibold text-zinc-700 hover:bg-stone-50 min-h-[44px] transition duration-150"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar</span>
              </button>
            </div>

            <form
              onSubmit={handleSaveProfile}
              className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end"
            >
              <div>
                <label className="block text-[12px] font-semibold text-zinc-700 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-zinc-700 mb-1.5">
                  Nomor WhatsApp
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812..."
                  className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 pt-0.5">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="btn-brand w-full sm:w-auto rounded-xl px-6 text-[14px] font-semibold min-h-[48px] transition duration-150 active:scale-[0.99]"
                >
                  {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
                </button>
              </div>
            </form>
          </div>

          {/* Ringkasan Alamat COD Aktif */}
          <div className="rounded-2xl bg-white border border-zinc-200/90 p-4 sm:p-5 space-y-3 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-brand-deep shrink-0" />
                <h2 className="font-display text-[16px] font-semibold text-zinc-900">
                  Alamat COD Aktif
                </h2>
              </div>
              <button
                type="button"
                onClick={() => changeView('settings')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft hover:brightness-95 px-3 text-[12px] font-semibold text-brand-deep min-h-[44px] transition duration-150"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Ganti / Atur Alamat</span>
              </button>
            </div>

            {activeAddress ? (
              <div className="rounded-xl border border-[var(--brand)]/35 bg-brand-soft/60 p-3.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[14px] text-zinc-900">
                      {activeAddress.label}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--brand)] px-2 py-0.5 text-[11px] font-semibold text-white">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Aktif</span>
                    </span>
                  </div>
                  {addresses.length > 1 && (
                    <span className="text-[11px] font-medium text-brand-deep">
                      {addresses.length} alamat tersimpan
                    </span>
                  )}
                </div>

                <p className="text-[13px] font-semibold text-zinc-800">
                  {activeAddress.recipient_name} · {activeAddress.phone}
                </p>
                <p className="text-[13px] text-zinc-700 leading-snug line-clamp-2">
                  {activeAddress.street_address}, {activeAddress.village},{' '}
                  {activeAddress.district}, {activeAddress.regency},{' '}
                  {activeAddress.province}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-[13px] text-amber-950 space-y-0.5">
                  <p className="font-semibold">Belum ada alamat COD tersimpan</p>
                  <p className="text-[12px] text-amber-800">
                    Tambahkan alamat pengantaran di menu Pengaturan.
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
                  <span>Atur Alamat</span>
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
                      Alamat Pengiriman COD
                    </p>
                    <p className="text-[12px] text-zinc-500 truncate">
                      {addresses.length > 0
                        ? `${addresses.length} alamat · Aktif: ${activeAddress?.label || '-'}`
                        : 'Tambah alamat utama untuk pengantaran COD'}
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
                      Atur izin pemberitahuan status kurir &amp; balasan penjual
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
                    <ShieldAlert className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-zinc-900">
                      Privasi Lokasi &amp; Keamanan Akun
                    </p>
                    <p className="text-[12px] text-zinc-500 truncate">
                      Kebijakan GPS dan opsi penghapusan akun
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
                  Alamat Pengiriman COD
                </h2>
                <p className="text-[13px] text-zinc-500 leading-relaxed">
                  Alamat berlabel <strong className="text-brand-deep">Aktif</strong> otomatis digunakan saat checkout COD.
                </p>
              </div>
              <button
                type="button"
                onClick={() => (showAddAddr ? setShowAddAddr(false) : openNewAddressForm())}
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
                    {editingAddrId ? 'Ubah Alamat Tersimpan' : 'Tambah Alamat Pengiriman Baru'}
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
                      <span className="leading-relaxed break-words">{gpsFillMsg}</span>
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

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                      Label Alamat *
                    </label>
                    <input
                      required
                      value={addrLabel}
                      onChange={(e) => setAddrLabel(e.target.value)}
                      placeholder="Rumah / Kantor"
                      className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-semibold text-zinc-700 mb-1">
                      Nama Penerima *
                    </label>
                    <input
                      required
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
                      value={addrPhone}
                      onChange={(e) => setAddrPhone(e.target.value)}
                      placeholder="0812..."
                      className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>
                </div>

                <IndonesiaAddressFields
                  compact
                  province={addrProvince}
                  regency={addrRegency}
                  district={addrDistrict}
                  village={addrVillage}
                  streetAddress={addrStreet}
                  storeRegencyHint={storeConfig.regency_name}
                  onChange={(patch) => {
                    if (patch.province !== undefined) setAddrProvince(patch.province);
                    if (patch.regency !== undefined) setAddrRegency(patch.regency);
                    if (patch.district !== undefined) setAddrDistrict(patch.district);
                    if (patch.village !== undefined) setAddrVillage(patch.village);
                    if (patch.streetAddress !== undefined)
                      setAddrStreet(patch.streetAddress);
                  }}
                />
                <input
                  required
                  value={addrLandmark}
                  onChange={(e) => setAddrLandmark(e.target.value)}
                  placeholder="Patokan Alamat * (misal: Sebelah apotek)"
                  className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                />

                <MapPinPicker
                  latitude={addrLat}
                  longitude={addrLng}
                  storeLat={storeConfig.latitude}
                  storeLng={storeConfig.longitude}
                  confirmed={addrPinConfirmed}
                  autoDetectGps={false}
                  autoConfirmOnGps
                  onChangeCoords={(lat, lng) => {
                    setAddrLat(lat);
                    setAddrLng(lng);
                    setAddrPinConfirmed(false);
                  }}
                  onConfirmCoords={() => setAddrPinConfirmed(true)}
                  onAutoFillAddress={(resolved) => {
                    if (resolved.province) setAddrProvince(resolved.province);
                    if (resolved.regency) setAddrRegency(resolved.regency);
                    if (resolved.district) setAddrDistrict(resolved.district);
                    if (resolved.village) setAddrVillage(resolved.village);
                    if (resolved.streetAddress) setAddrStreet(resolved.streetAddress);
                    if (resolved.landmarkHint) {
                      setAddrLandmark((prev) =>
                        !prev.trim() || prev.trim().startsWith('Dekat ')
                          ? resolved.landmarkHint
                          : prev
                      );
                    }
                  }}
                />

                <label className="flex items-start gap-2.5 rounded-xl border border-zinc-200 bg-white p-3 cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={forcePrimaryCheckbox || addrMakeActive}
                    disabled={forcePrimaryCheckbox}
                    onChange={(e) => setAddrMakeActive(e.target.checked)}
                    className="mt-0.5 h-5 w-5 rounded border-zinc-300 accent-[var(--brand)]"
                  />
                  <span className="text-[12px] text-zinc-700 leading-relaxed">
                    <strong>Jadikan sebagai alamat aktif untuk checkout COD</strong>
                    {forcePrimaryCheckbox && ' (otomatis aktif karena ini satu-satunya alamat)'}
                  </span>
                </label>

                <div className="grid grid-cols-2 sm:flex gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={savingAddress}
                    className="btn-brand rounded-xl px-5 text-[14px] font-semibold min-h-[48px] disabled:opacity-70 transition duration-150"
                  >
                    {savingAddress ? 'Menyimpan...' : 'Simpan Alamat'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddAddr(false)}
                    className="rounded-xl border border-zinc-300 bg-white px-5 text-[14px] font-semibold text-zinc-700 hover:bg-stone-50 min-h-[48px]"
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

            {sortedAddresses.length === 0 ? (
              <p className="text-[13px] text-zinc-500">
                Belum ada alamat tersimpan. Klik <strong>Tambah Alamat Baru</strong> untuk mengatur alamat COD.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {sortedAddresses.map((a) => {
                  const isActive = activeAddress ? a.id === activeAddress.id : a.is_primary;
                  const isSwitchingThis = settingActiveId === a.id;

                  return (
                    <div
                      key={a.id}
                      className={`flex flex-col justify-between gap-3 rounded-2xl p-4 text-[13px] transition-colors ${
                        isActive
                          ? 'border-2 border-[var(--brand)] bg-brand-soft/60'
                          : 'border border-zinc-200 bg-white'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0 break-words">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-semibold text-[14px] text-zinc-900">
                            <MapPin
                              className={`w-4 h-4 shrink-0 ${
                                isActive ? 'text-brand-deep' : 'text-zinc-500'
                              }`}
                            />
                            <span>{a.label}</span>
                          </div>
                          {isActive ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--brand)] px-2 py-0.5 text-[11px] font-semibold text-white">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Aktif</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-md bg-stone-100 border border-zinc-200 px-2 py-0.5 text-[11px] font-semibold text-zinc-600">
                              Cadangan
                            </span>
                          )}
                        </div>

                        <p className="text-zinc-800 font-semibold">
                          {a.recipient_name} · {a.phone}
                        </p>
                        <p className="text-zinc-600 leading-relaxed">
                          {a.street_address}, {a.village}, {a.district},{' '}
                          {a.regency}, {a.province}
                        </p>
                        {a.landmark && (
                          <p className="text-[12px] text-zinc-500">Patokan: {a.landmark}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-zinc-200/70">
                        <div>
                          {!isActive && (
                            <button
                              type="button"
                              disabled={Boolean(settingActiveId)}
                              onClick={() => void handleSetActiveAddress(a.id)}
                              className="btn-brand inline-flex items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold min-h-[44px] disabled:opacity-60 transition duration-150"
                            >
                              {isSwitchingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isSwitchingThis ? 'Mengaktifkan...' : 'Jadikan Aktif'}
                              </span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditAddress(a)}
                            className="rounded-xl border border-zinc-300 bg-white px-3.5 text-[12px] font-semibold text-zinc-700 hover:bg-stone-50 min-h-[44px]"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(a.id)}
                            aria-label={`Hapus alamat ${a.label}`}
                            className="flex h-11 w-11 items-center justify-center rounded-xl text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Pengaturan Notifikasi & Privasi Lokasi */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <NotificationPermissionControl
              role="buyer"
              variant="card"
              storeName={storeConfig.store_name}
              accentColor={storeConfig.primary_color}
            />

            <div className="rounded-2xl bg-white border border-zinc-200/90 p-4 sm:p-5 space-y-3.5 shadow-card">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-zinc-900">
                <ShieldAlert className="w-4 h-4 text-zinc-700 shrink-0" />
                <span>Privasi Lokasi &amp; Hapus Akun</span>
              </div>
              <p className="text-[13px] text-zinc-600 leading-relaxed">
                GPS hanya digunakan untuk mendeteksi alamat pengantaran dan menghitung ongkir COD. Anda dapat menghapus profil serta semua alamat kapan saja.
              </p>

              {!confirmDeleteAccount ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAccount(true)}
                  className="w-full sm:w-auto rounded-xl border border-rose-200 bg-rose-50 px-5 text-[13px] font-semibold text-rose-700 hover:bg-rose-100 min-h-[48px] transition duration-150"
                >
                  Hapus Profil &amp; Semua Alamat
                </button>
              ) : (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 space-y-3">
                  <p className="text-[13px] font-bold text-rose-900">
                    Yakin menghapus semua alamat tersimpan dan menganonimkan profil akun Anda?
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={handleDeleteAccount}
                      className="rounded-xl bg-rose-700 hover:bg-rose-800 px-4 text-[13px] font-semibold text-white min-h-[48px]"
                    >
                      Ya, Hapus Data
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(false)}
                      className="rounded-xl bg-white border border-zinc-300 px-4 text-[13px] font-semibold text-zinc-700 min-h-[48px]"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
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
