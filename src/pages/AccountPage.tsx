import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Plus,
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
  onRefreshAuthAndData,
  onOpenLogin,
  onLoggedOut,
}) => {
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
  const [gpsFilling, setGpsFilling] = useState(false);
  const [gpsFillMsg, setGpsFillMsg] = useState<string | null>(null);
  const [gpsFillStatus, setGpsFillStatus] = useState<'success' | 'warning' | null>(null);
  const [gpsAlertInfo, setGpsAlertInfo] = useState<GeolocationErrorInfo | null>(null);
  const [gpsModalInfo, setGpsModalInfo] = useState<GeolocationErrorInfo | null>(null);
  const [gpsRetryNote, setGpsRetryNote] = useState<string | null>(null);
  const lastAutoRetryRef = useRef(0);

  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);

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
    setAddrLabel('Rumah');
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
    setGpsFillMsg(null);
    setGpsFillStatus(null);
    setGpsAlertInfo(null);
    setGpsModalInfo(null);
    setShowAddAddr(true);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    if (!addrPinConfirmed || addrLat === null || addrLng === null) {
      setErrMsg('Harap konfirmasi titik pin lokasi pada peta.');
      return;
    }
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
      is_primary: addresses.length === 0,
    };
    try {
      if (editingAddrId) {
        await apiClient.updateAddress(editingAddrId, payload, accessToken);
        setMsg('Alamat berhasil diperbarui.');
      } else {
        await apiClient.createAddress(payload, accessToken);
        setMsg('Alamat baru berhasil ditambahkan.');
      }
      setShowAddAddr(false);
      setEditingAddrId(null);
      await onRefreshAuthAndData();
    } catch (err) {
      setErrMsg(
        err instanceof ApiError ? err.message : 'Gagal menyimpan alamat.'
      );
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      await apiClient.deleteAddress(id, accessToken);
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

  return (
    <div className="mx-auto max-w-5xl px-3.5 sm:px-4 md:px-6 pt-[max(1rem,env(safe-area-inset-top))] md:pt-7 pb-28 md:pb-12 space-y-5 sm:space-y-6">
      <h1 className="font-display text-xl font-bold text-zinc-900">Akun &amp; Alamat</h1>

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
            Daftar akun baru atau masuk dengan Google untuk menyimpan alamat pengantaran dan menyelesaikan pesanan COD dengan lebih cepat.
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
      ) : (
        <>
          {/* Kartu Profil */}
          <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-zinc-500 break-words">
                  {profile.email}
                </p>
                <h2 className="font-display text-lg font-bold text-zinc-900 mt-0.5 break-words">
                  {profile.full_name || 'Profil Pembeli'}
                </h2>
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

          {/* Alamat Saya */}
          <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-zinc-900">
                Alamat Pengiriman Tersimpan
              </h2>
              <button
                type="button"
                onClick={() => (showAddAddr ? setShowAddAddr(false) : openNewAddressForm())}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-800 hover:bg-teal-900 px-3.5 py-2 text-xs font-semibold text-white min-h-[40px] transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Alamat</span>
              </button>
            </div>

            {showAddAddr && (
              <form
                onSubmit={handleSaveAddress}
                className="rounded-xl border border-zinc-200 bg-stone-50 p-4 space-y-3.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
                  <p className="text-xs font-bold text-zinc-900">
                    {editingAddrId ? 'Ubah Alamat Tersimpan' : 'Tambah Alamat Pengiriman'}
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

                <div className="grid grid-cols-2 sm:flex gap-2">
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-800 hover:bg-teal-900 px-4 py-2 text-xs font-semibold text-white min-h-[44px] transition-colors"
                  >
                    Simpan Alamat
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

            {addresses.length === 0 ? (
              <p className="text-sm text-zinc-500">
                Belum ada alamat tersimpan.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {addresses.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 rounded-xl border border-zinc-200 p-3.5 sm:p-4 text-xs"
                  >
                    <div className="space-y-1 min-w-0 break-words">
                      <div className="flex items-center gap-2 font-bold text-zinc-900">
                        <MapPin className="w-3.5 h-3.5 text-teal-800 shrink-0" />
                        <span>
                          {a.label} {a.is_primary ? '(Utama)' : ''}
                        </span>
                      </div>
                      <p className="text-zinc-700 font-medium">
                        {a.recipient_name} · {a.phone}
                      </p>
                      <p className="text-zinc-600">
                        {a.street_address}, {a.village}, {a.district},{' '}
                        {a.regency}, {a.province}
                      </p>
                      <p className="text-zinc-500">Patokan: {a.landmark}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => openEditAddress(a)}
                        className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50 min-h-[40px]"
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAddress(a.id)}
                        aria-label={`Hapus alamat ${a.label}`}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            {/* Pengaturan Notifikasi di Luar Aplikasi */}
            <NotificationPermissionControl
              role="buyer"
              variant="card"
              storeName={storeConfig.store_name}
              accentColor={storeConfig.primary_color}
            />

            {/* Privasi & Kebijakan Penghapusan Data */}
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
        </>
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
