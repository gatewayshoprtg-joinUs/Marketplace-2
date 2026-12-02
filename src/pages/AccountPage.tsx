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
  Lock,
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
    <div className="mx-auto max-w-5xl px-3.5 sm:px-4 md:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-28 md:pb-12 space-y-5 sm:space-y-6">
      {/* Header Profil Pembeli + Ikon Pengaturan */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {profile && view === 'settings' && (
            <button
              type="button"
              onClick={() => changeView('overview')}
              aria-label="Kembali ke Profil"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-stone-50 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-zinc-900 truncate">
              {profile && view === 'settings' ? 'Pengaturan' : 'Profil Pembeli'}
            </h1>
            {profile && view === 'settings' && (
              <p className="text-xs text-zinc-500">
                Kelola alamat pengiriman COD aktif, notifikasi, dan privasi akun.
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
            className={`inline-flex items-center gap-2 rounded-xl border px-3 sm:px-3.5 py-2 text-xs font-semibold min-h-[42px] transition-colors shrink-0 ${
              view === 'settings'
                ? 'border-teal-800 bg-teal-800 text-white hover:bg-teal-900'
                : 'border-zinc-200 bg-white text-zinc-800 hover:border-teal-800/40 hover:bg-teal-50/50'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>{view === 'settings' ? 'Tutup Pengaturan' : 'Pengaturan'}</span>
          </button>
        )}
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800">
          {errMsg}
        </div>
      )}

      {!profile ? (
        <div className="rounded-2xl bg-white border border-zinc-200 p-6 sm:p-8 text-center space-y-4">
          <User className="w-10 h-10 text-teal-800 mx-auto" />
          <h2 className="font-display text-lg font-bold text-zinc-900">
            Daftar atau Masuk sebagai Pembeli
          </h2>
          <p className="text-sm text-zinc-600 max-w-md mx-auto">
            Daftar akun baru sekali saja lengkap dengan alamat rumah Anda agar proses checkout COD berikutnya cepat dan langsung menggunakan alamat tetap Anda.
          </p>
          <button
            type="button"
            onClick={() => {
              if (onOpenLogin) {
                onOpenLogin();
              } else {
                void handleGoogleLogin();
              }
            }}
            style={{ backgroundColor: storeConfig.primary_color || '#0F4C46' }}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white min-h-[48px]"
          >
            <LogIn className="w-4 h-4" />
            <span>Daftar / Masuk Akun</span>
          </button>
        </div>
      ) : view === 'overview' ? (
        <>
          {/* Kartu Identitas Profil */}
          <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  style={{ backgroundColor: storeConfig.primary_color || '#0F4C46' }}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white font-display font-bold text-base"
                >
                  {(profile.full_name || 'P').trim().charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-zinc-500 break-words">
                    {profile.email}
                  </p>
                  <h2 className="font-display text-lg font-bold text-zinc-900 mt-0.5 break-words">
                    {profile.full_name || 'Profil Pembeli'}
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[40px]"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Keluar</span>
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSaveProfile}
              className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Nama Lengkap
                </label>
                <input
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Nomor WhatsApp
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812..."
                  className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3.5 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  style={{ backgroundColor: storeConfig.primary_color || '#0F4C46' }}
                  className="w-full sm:w-auto rounded-lg px-5 py-2.5 text-xs font-semibold text-white hover:opacity-95 min-h-[44px]"
                >
                  {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
                </button>
              </div>
            </form>
          </div>

          {/* Ringkasan Alamat COD Aktif */}
          <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-teal-800 shrink-0" />
                <h2 className="font-display text-base font-bold text-zinc-900">
                  Alamat COD Aktif
                </h2>
              </div>
              <button
                type="button"
                onClick={() => changeView('settings')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-800/30 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 text-xs font-semibold text-teal-900 min-h-[36px] transition-colors"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Ganti / Tambah Alamat</span>
              </button>
            </div>

            {activeAddress ? (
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

                <p className="font-semibold text-zinc-800">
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
                <p className="pt-1 text-[11px] text-teal-900 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Digunakan otomatis secara tetap setiap checkout. Ubah atau pilih alamat lain di menu{' '}
                    <button
                      type="button"
                      onClick={() => changeView('settings')}
                      className="font-bold underline hover:text-teal-950"
                    >
                      Pengaturan
                    </button>
                    .
                  </span>
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-amber-950 space-y-1">
                  <p className="font-bold">Belum ada alamat COD tersimpan</p>
                  <p className="text-amber-800">
                    Tambahkan alamat pengantaran Anda sekali di Pengaturan agar langsung siap saat checkout.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    changeView('settings');
                    openNewAddressForm();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-800 hover:bg-teal-900 px-4 py-2 text-xs font-semibold text-white min-h-[40px] shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Atur Alamat</span>
                </button>
              </div>
            )}
          </div>

          {/* Menu Cepat ke Pengaturan */}
          <div className="rounded-2xl bg-white border border-zinc-200 overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-zinc-100 flex items-center gap-2">
              <Settings className="w-4 h-4 text-zinc-700" />
              <h2 className="font-display text-sm font-bold text-zinc-900">
                Pengaturan Akun &amp; Preferensi
              </h2>
            </div>
            <div className="divide-y divide-zinc-100">
              <button
                type="button"
                onClick={() => changeView('settings')}
                className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-stone-50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-800">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900">
                      Alamat Pengiriman COD
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {addresses.length > 0
                        ? `${addresses.length} alamat tersimpan · Aktif: ${activeAddress?.label || '-'}`
                        : 'Tambah alamat utama untuk pengantaran COD'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => changeView('settings')}
                className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-stone-50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-800">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900">
                      Notifikasi Pesanan &amp; Obrolan
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Atur izin pemberitahuan status kurir &amp; balasan penjual
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => changeView('settings')}
                className="w-full px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-stone-50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-zinc-700">
                    <ShieldAlert className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900">
                      Privasi Lokasi &amp; Keamanan Akun
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Kebijakan penggunaan GPS dan opsi penghapusan data akun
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
        <div className="space-y-5 sm:space-y-6">
          {/* 1. Pengaturan Alamat Pengiriman COD */}
          <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <h2 className="font-display text-base font-bold text-zinc-900">
                  Alamat Pengiriman COD
                </h2>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Alamat berlabel <strong className="text-teal-900">Alamat Aktif</strong> otomatis digunakan tetap setiap kali Anda checkout. Tambahkan alamat lain atau pilih mana yang aktif di sini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => (showAddAddr ? setShowAddAddr(false) : openNewAddressForm())}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-800 hover:bg-teal-900 px-3.5 py-2 text-xs font-semibold text-white min-h-[40px] transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{showAddAddr ? 'Tutup Form' : 'Tambah Alamat Baru'}</span>
              </button>
            </div>

            {showAddAddr && (
              <form
                onSubmit={handleSaveAddress}
                className="rounded-xl border border-zinc-200 bg-stone-50 p-4 space-y-3.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
                  <p className="text-xs font-bold text-zinc-900">
                    {editingAddrId ? 'Ubah Alamat Tersimpan' : 'Tambah Alamat Pengiriman Baru'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleQuickGpsFill(false)}
                    disabled={gpsFilling}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-800/30 bg-teal-50 hover:bg-teal-100 px-3.5 py-2 text-xs font-semibold text-teal-900 min-h-[42px] disabled:opacity-70 transition-colors"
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
                    className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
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
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 min-h-[38px] disabled:opacity-60"
                      >
                        <LocateFixed className="w-3.5 h-3.5" />
                        <span>Aktifkan &amp; Coba GPS</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Label Alamat *
                    </label>
                    <input
                      required
                      value={addrLabel}
                      onChange={(e) => setAddrLabel(e.target.value)}
                      placeholder="Rumah / Kantor"
                      className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Nama Penerima *
                    </label>
                    <input
                      required
                      value={addrRecipient}
                      onChange={(e) => setAddrRecipient(e.target.value)}
                      placeholder="Nama lengkap penerima"
                      className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Nomor WhatsApp *
                    </label>
                    <input
                      required
                      value={addrPhone}
                      onChange={(e) => setAddrPhone(e.target.value)}
                      placeholder="0812..."
                      className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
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
                  className="w-full h-11 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-teal-800 focus:outline-none"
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

                <label className="flex items-start gap-2.5 rounded-xl border border-zinc-200 bg-white p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={forcePrimaryCheckbox || addrMakeActive}
                    disabled={forcePrimaryCheckbox}
                    onChange={(e) => setAddrMakeActive(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-teal-800"
                  />
                  <span className="text-xs text-zinc-700 leading-relaxed">
                    <strong>Jadikan sebagai alamat aktif untuk checkout COD</strong>
                    {forcePrimaryCheckbox && ' (otomatis aktif karena ini satu-satunya alamat)'}
                  </span>
                </label>

                <div className="grid grid-cols-2 sm:flex gap-2">
                  <button
                    type="submit"
                    disabled={savingAddress}
                    className="rounded-lg bg-teal-800 hover:bg-teal-900 px-4 py-2 text-xs font-semibold text-white min-h-[44px] disabled:opacity-70 transition-colors"
                  >
                    {savingAddress ? 'Menyimpan...' : 'Simpan Alamat'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddAddr(false)}
                    className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[44px]"
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

            {sortedAddresses.length === 0 ? (
              <p className="text-sm text-zinc-500">
                Belum ada alamat tersimpan. Klik <strong>Tambah Alamat Baru</strong> di atas untuk mengatur alamat COD pertama Anda.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {sortedAddresses.map((a) => {
                  const isActive = activeAddress ? a.id === activeAddress.id : a.is_primary;
                  const isSwitchingThis = settingActiveId === a.id;

                  return (
                    <div
                      key={a.id}
                      className={`flex flex-col justify-between gap-3 rounded-xl p-4 text-xs transition-colors ${
                        isActive
                          ? 'border-2 border-teal-700 bg-teal-50/40'
                          : 'border border-zinc-200 bg-white'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0 break-words">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-bold text-sm text-zinc-900">
                            <MapPin
                              className={`w-4 h-4 shrink-0 ${
                                isActive ? 'text-teal-800' : 'text-zinc-500'
                              }`}
                            />
                            <span>{a.label}</span>
                          </div>
                          {isActive ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-teal-800 px-2 py-0.5 text-[11px] font-semibold text-white">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Alamat Aktif · Sedang Digunakan</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-md bg-stone-100 border border-zinc-200 px-2 py-0.5 text-[11px] font-semibold text-zinc-600">
                              Alamat Cadangan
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
                          <p className="text-zinc-500">Patokan: {a.landmark}</p>
                        )}
                        {isActive && (
                          <p className="pt-0.5 text-[11px] font-medium text-teal-900">
                            Digunakan otomatis saat checkout COD
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/70">
                        <div>
                          {!isActive && (
                            <button
                              type="button"
                              disabled={Boolean(settingActiveId)}
                              onClick={() => void handleSetActiveAddress(a.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-800 hover:bg-teal-900 px-3 py-1.5 text-xs font-semibold text-white min-h-[36px] disabled:opacity-60 transition-colors"
                            >
                              {isSwitchingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isSwitchingThis ? 'Mengaktifkan...' : 'Jadikan Alamat Aktif'}
                              </span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditAddress(a)}
                            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[36px]"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(a.id)}
                            aria-label={`Hapus alamat ${a.label}`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50"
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            <NotificationPermissionControl
              role="buyer"
              variant="card"
              storeName={storeConfig.store_name}
              accentColor={storeConfig.primary_color}
            />

            <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
                <ShieldAlert className="w-4 h-4 text-zinc-700 shrink-0" />
                <span>Privasi Lokasi &amp; Penghapusan Akun</span>
              </div>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Aplikasi tidak melacak lokasi Anda di latar belakang. Izin GPS hanya digunakan saat Anda mengisi atau mendeteksi titik pengantaran untuk menghitung ongkir COD dan memandu kurir. Anda dapat menghapus alamat tersimpan kapan saja atau mengajukan penghapusan data akun berikut:
              </p>

              {!confirmDeleteAccount ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAccount(true)}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 min-h-[42px]"
                >
                  Hapus Profil &amp; Semua Alamat Saya
                </button>
              ) : (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 space-y-3">
                  <p className="text-xs font-bold text-rose-900">
                    Apakah Anda yakin ingin menghapus semua alamat tersimpan dan menganonimkan profil akun Anda?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteAccount}
                      className="rounded-lg bg-rose-700 hover:bg-rose-800 px-4 py-2 text-xs font-semibold text-white min-h-[40px]"
                    >
                      Ya, Hapus Data Saya
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(false)}
                      className="rounded-lg bg-white border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 min-h-[40px]"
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
