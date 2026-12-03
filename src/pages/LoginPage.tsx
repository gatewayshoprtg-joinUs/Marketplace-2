import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  LocateFixed,
  Mail,
  MapPin,
  MapPinned,
  Phone,
  ShoppingBag,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { IS_DEMO_MODE } from '../config/storeConfig';
import { PublicStoreConfig } from '../types/marketplace';
import {
  apiClient,
  findSavedDemoBuyerByEmail,
  loginDemoAdminByEmail,
  loginDemoBuyerWithGoogle,
  registerDemoBuyer,
  setDemoRole,
} from '../lib/apiClient';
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
import { DEMO_BUYER_PROFILE } from '../lib/demoData';
import { StoreLogo } from '../components/StoreLogo';
import { IndonesiaAddressFields } from '../components/IndonesiaAddressFields';
import { MapPinPicker } from '../components/MapPinPicker';
import { GpsActivationModal } from '../components/GpsActivationModal';

interface LoginPageProps {
  storeConfig: PublicStoreConfig;
  redirectedFromCheckout?: boolean;
  detectedLocation?: DetectedGpsLocation | null;
  onBack?: () => void;
  backLabel?: string;
  onLoginSuccess: () => Promise<void>;
}

type LoginStep = 'email' | 'buyer_details' | 'otp';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^(\+62|62|0)8\d{7,12}$/;
const normalizePhone = (raw: string) => raw.replace(/[\s().-]/g, '');

const GoogleIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const LoginPage: React.FC<LoginPageProps> = ({
  storeConfig,
  redirectedFromCheckout = false,
  detectedLocation,
  onBack,
  backLabel = 'Kembali ke Toko',
  onLoginSuccess,
}) => {
  const accent = storeConfig.primary_color || '#356B65';

  const [step, setStep] = useState<LoginStep>('email');
  const [email, setEmail] = useState('');
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [stayLoggedIn, setStayLoggedIn] = useState(true);

  // Alamat wajib diisi sekali saat daftar akun pembeli baru
  const [addrLabel, setAddrLabel] = useState('Rumah');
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
  const hasAppliedDetectedRef = useRef(false);
  const lastAutoRetryRef = useRef(0);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);

  const applyResolvedGpsAddress = (resolved: ResolvedIndonesiaAddress) => {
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

  useEffect(() => {
    if (
      step !== 'buyer_details' ||
      hasAppliedDetectedRef.current ||
      !detectedLocation ||
      addrLat !== null ||
      addrLng !== null
    ) {
      return;
    }
    hasAppliedDetectedRef.current = true;
    setAddrLat(detectedLocation.lat);
    setAddrLng(detectedLocation.lng);
    setAddrPinConfirmed(true);
    if (detectedLocation.address) {
      applyResolvedGpsAddress(detectedLocation.address);
      setGpsFillStatus('success');
      setGpsFillMsg('Alamat & pin peta terisi otomatis dari lokasi GPS Anda.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, detectedLocation]);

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
          applyResolvedGpsAddress(resolved);
        }
        setGpsFillStatus('warning');
        setGpsFillMsg(
          'Lokasi wilayah terdeteksi via jaringan. Pastikan detail jalan & geser pin peta ke titik rumah Anda.'
        );
      } else if (resolved) {
        applyResolvedGpsAddress(resolved);
        setGpsFillStatus('success');
        setGpsFillMsg('Alamat & titik peta berhasil diisi otomatis dari GPS.');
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
          'Browser/perangkat masih menolak akses GPS dan deteksi jaringan belum merespons. Pastikan GPS & internet aktif, atau isi alamat secara manual.'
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
      step !== 'buyer_details' ||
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
  }, [step, gpsFilling, gpsAlertInfo]);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleLoading(true);
    try {
      if (IS_DEMO_MODE) {
        loginDemoBuyerWithGoogle(stayLoggedIn);
        const savedAddrs = await apiClient.listAddresses();
        if (savedAddrs.length === 0) {
          setDemoRole('guest');
          setEmail(DEMO_BUYER_PROFILE.email);
          setRegName(DEMO_BUYER_PROFILE.full_name);
          setRegPhone(DEMO_BUYER_PROFILE.phone);
          setInfoMsg(
            'Isi alamat pengantaran COD Anda satu kali saja untuk menyelesaikan pendaftaran.'
          );
          setStep('buyer_details');
          return;
        }
        await onLoginSuccess();
        return;
      }
      if (!supabase || !isSupabaseConfigured) {
        setErrorMsg(
          'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum dikonfigurasi.'
        );
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) {
        setErrorMsg(error.message);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setErrorMsg('Masukkan alamat email yang valid (contoh: nama@email.com).');
      return;
    }

    setLoading(true);
    try {
      if (IS_DEMO_MODE) {
        if (loginDemoAdminByEmail(cleanEmail, stayLoggedIn)) {
          await onLoginSuccess();
          return;
        }

        const existingBuyer = findSavedDemoBuyerByEmail(cleanEmail);
        if (existingBuyer) {
          registerDemoBuyer(
            {
              full_name: existingBuyer.full_name,
              phone: existingBuyer.phone,
              email: cleanEmail,
            },
            stayLoggedIn
          );
          const savedAddrs = await apiClient.listAddresses();
          if (savedAddrs.length === 0) {
            setDemoRole('guest');
            setRegName(existingBuyer.full_name);
            setRegPhone(existingBuyer.phone);
            setInfoMsg(
              'Lengkapi alamat pengiriman COD Anda satu kali saja agar checkout berikutnya lebih cepat.'
            );
            setStep('buyer_details');
            return;
          }
          await onLoginSuccess();
          return;
        }

        setStep('buyer_details');
        return;
      }

      if (!supabase || !isSupabaseConfigured) {
        setErrorMsg(
          'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum dikonfigurasi.'
        );
        return;
      }

      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }

      setInfoMsg(
        `Kode verifikasi telah dikirim ke ${cleanEmail}. Periksa kotak masuk atau folder spam.`
      );
      setStep('otp');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteBuyerDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = regName.trim();
    const normalizedPhone = normalizePhone(regPhone.trim());

    if (cleanName.length < 2) {
      setErrorMsg('Masukkan nama lengkap minimal 2 karakter.');
      return;
    }
    if (!PHONE_REGEX.test(normalizedPhone)) {
      setErrorMsg(
        'Masukkan nomor WhatsApp yang valid (contoh: 081234567890).'
      );
      return;
    }
    if (
      !addrProvince.trim() ||
      !addrRegency.trim() ||
      !addrDistrict.trim() ||
      !addrVillage.trim() ||
      !addrStreet.trim()
    ) {
      setErrorMsg(
        'Lengkapi provinsi, kabupaten/kota, kecamatan, desa/kelurahan, dan nama jalan alamat pengiriman.'
      );
      return;
    }
    if (addrLandmark.trim().length < 3) {
      setErrorMsg('Patokan lokasi wajib diisi (minimal 3 karakter).');
      return;
    }
    if (!addrPinConfirmed || addrLat === null || addrLng === null) {
      setErrorMsg(
        'Ketuk peta lalu klik "Konfirmasi Titik Lokasi" agar ongkir COD dan titik kurir akurat.'
      );
      return;
    }

    setLoading(true);
    try {
      if (IS_DEMO_MODE) {
        registerDemoBuyer(
          {
            full_name: cleanName,
            phone: normalizedPhone,
            email: cleanEmail,
          },
          stayLoggedIn
        );
      }
      await apiClient.createAddress({
        label: addrLabel.trim() || 'Rumah',
        recipient_name: cleanName,
        phone: normalizedPhone,
        province: addrProvince.trim(),
        regency: addrRegency.trim(),
        district: addrDistrict.trim(),
        village: addrVillage.trim(),
        street_address: addrStreet.trim(),
        house_number: '',
        landmark: addrLandmark.trim(),
        latitude: addrLat,
        longitude: addrLng,
        is_primary: true,
      });
      await onLoginSuccess();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan data pendaftaran dan alamat COD. Silakan coba lagi.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanToken = otpCode.trim();
    if (cleanToken.length < 6) {
      setErrorMsg('Masukkan kode verifikasi 6 digit dari email Anda.');
      return;
    }
    if (!supabase || !isSupabaseConfigured) {
      setErrorMsg('Konfigurasi autentikasi belum tersedia.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      });
      if (error) {
        setErrorMsg('Kode verifikasi tidak valid atau sudah kedaluwarsa.');
        return;
      }
      await onLoginSuccess();
    } finally {
      setLoading(false);
    }
  };

  const containerMaxWidth =
    step === 'buyer_details' ? 'max-w-2xl' : 'max-w-md';

  return (
    <div className="relative isolate min-h-dvh overflow-hidden text-zinc-900 flex flex-col justify-between px-4 sm:px-8 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {/* Latar gradasi merek */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[46dvh] hero-surface" />

      <div className={`w-full ${containerMaxWidth} mx-auto flex-1 flex flex-col justify-center py-2 sm:py-4 transition-all`}>
        {onBack && (
          <div className="mb-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 hover:bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 shadow-card backdrop-blur transition-colors min-h-[40px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{backLabel}</span>
            </button>
          </div>
        )}

        <div className="animate-rise-in rounded-3xl bg-white/95 backdrop-blur border border-white shadow-lift p-5 sm:p-7 space-y-4 sm:space-y-5">
          {/* Logo & Judul */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="rounded-3xl bg-white p-2 shadow-card ring-1 ring-brand/10">
              <StoreLogo
                size="lg"
                logoUrl={storeConfig.logo_url}
                logoText={storeConfig.logo_text}
                primaryColor={accent}
              />
            </div>

            <div className="space-y-1 pt-1">
              <h1 className="font-display text-xl font-bold text-zinc-900 tracking-tight">
                {step === 'buyer_details'
                  ? `Lengkapi Profil & Alamat COD`
                  : redirectedFromCheckout
                  ? `Daftar Akun ${storeConfig.store_name}`
                  : `Daftar atau Masuk ke ${storeConfig.store_name}`}
              </h1>
              <p className="text-xs text-zinc-500 leading-relaxed max-w-md mx-auto">
                {step === 'buyer_details'
                  ? 'Alamat pengiriman cukup diisi sekali saja saat mendaftar dan otomatis dipakai setiap Anda checkout COD.'
                  : 'Belanja kebutuhan harian satu kabupaten, bayar tunai di tempat (COD) saat pesanan tiba.'}
              </p>
              {step !== 'buyer_details' && (
                <ul className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {[
                    { Icon: Wallet, label: 'Bayar COD' },
                    { Icon: MapPinned, label: 'Antar ke pin rumah' },
                    { Icon: Truck, label: 'Ongkir sesuai rute' },
                  ].map(({ Icon, label }) => (
                    <li
                      key={label}
                      className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand-deep"
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {redirectedFromCheckout && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft px-3.5 py-2.5 text-[13px] text-brand-deep">
              <ShoppingBag className="w-4 h-4 text-brand-deep shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                Khusus pengguna baru, silakan daftar atau masuk terlebih dahulu untuk melanjutkan checkout COD. Keranjang Anda tetap tersimpan.
              </span>
            </div>
          )}

          {infoMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] font-medium text-emerald-800">
              {infoMsg}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {step === 'email' && (
            <div className="space-y-4">
              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-[12px] font-semibold text-zinc-700 mb-1.5"
                  >
                    Alamat Email *
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-[var(--brand)] bg-white px-3.5 h-12 transition-colors">
                    <Mail className="w-4 h-4 text-zinc-400 shrink-0" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      autoFocus
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full min-w-0 bg-transparent text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer select-none text-[13px] text-zinc-600 min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={stayLoggedIn}
                    onChange={(e) => setStayLoggedIn(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300 accent-[var(--brand)]"
                  />
                  <span>Tetap login di perangkat ini</span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  style={{ backgroundColor: accent }}
                  className="w-full h-12 rounded-xl text-sm font-semibold text-white hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {redirectedFromCheckout
                      ? 'Lanjutkan ke Checkout'
                      : 'Lanjutkan dengan Email'}
                  </span>
                </button>
              </form>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-zinc-200" />
                <span className="mx-3 shrink-0 text-[11px] font-medium text-zinc-400">
                  atau
                </span>
                <div className="flex-grow border-t border-zinc-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleLoading}
                className="relative w-full h-12 rounded-xl border border-zinc-200 bg-white shadow-card hover:shadow-lift hover:border-brand/40 hover:-translate-y-px active:translate-y-0 transition-all flex items-center justify-center px-4 text-sm font-semibold text-zinc-900"
              >
                <span className="absolute left-4 flex items-center justify-center">
                  {googleLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
                  ) : (
                    <GoogleIcon />
                  )}
                </span>
                <span>Daftar / Masuk dengan Google</span>
              </button>
            </div>
          )}

          {step === 'buyer_details' && (
            <form onSubmit={handleCompleteBuyerDetails} className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-stone-50 px-3.5 py-2 text-[13px]">
                <span className="text-zinc-700 font-medium truncate">
                  {email.trim().toLowerCase()}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="text-brand-deep font-semibold hover:underline shrink-0 min-h-[36px] px-1"
                >
                  Ubah email
                </button>
              </div>

              {/* Data Diri Pembeli */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="reg-full-name"
                    className="block text-[12px] font-semibold text-zinc-700 mb-1"
                  >
                    Nama Lengkap *
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-[var(--brand)] bg-white px-3.5 h-11 transition-colors">
                    <User className="w-4 h-4 text-zinc-400 shrink-0" />
                    <input
                      id="reg-full-name"
                      type="text"
                      required
                      autoFocus
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Masukkan nama lengkap Anda"
                      className="w-full min-w-0 bg-transparent text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-phone"
                    className="block text-[12px] font-semibold text-zinc-700 mb-1"
                  >
                    Nomor WhatsApp *
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-[var(--brand)] bg-white px-3.5 h-11 transition-colors">
                    <Phone className="w-4 h-4 text-zinc-400 shrink-0" />
                    <input
                      id="reg-phone"
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="081234567890"
                      className="w-full min-w-0 bg-transparent text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Alamat Pengiriman COD (Diisi sekali saat daftar) */}
              <div className="rounded-2xl border border-zinc-200 bg-stone-50/70 p-4 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-brand-deep shrink-0" />
                    <div>
                      <p className="text-[13px] font-semibold text-zinc-900">
                        Alamat Pengiriman COD Utama *
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Dapat diganti atau ditambah lewat menu Pengaturan di tab Profil.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleQuickGpsFill(false)}
                    disabled={gpsFilling}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft hover:brightness-95 px-3 text-[12px] font-semibold text-brand-deep min-h-[44px] disabled:opacity-70 transition duration-150 shrink-0"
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
                    className={`rounded-xl border px-3 py-2.5 text-[12px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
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
                        onClick={() => void handleQuickGpsFill(true)}
                        disabled={gpsFilling}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-3 text-[12px] font-semibold text-white whitespace-nowrap shrink-0 min-h-[44px]"
                      >
                        <LocateFixed className="w-3.5 h-3.5" />
                        <span>Coba GPS</span>
                      </button>
                    )}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="reg-addr-label"
                    className="block text-[12px] font-semibold text-zinc-700 mb-1"
                  >
                    Label Alamat *
                  </label>
                  <input
                    id="reg-addr-label"
                    required
                    value={addrLabel}
                    onChange={(e) => setAddrLabel(e.target.value)}
                    placeholder="Contoh: Rumah / Kos / Kantor"
                    className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                  />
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

                <div>
                  <label
                    htmlFor="reg-addr-landmark"
                    className="block text-[12px] font-semibold text-zinc-700 mb-1"
                  >
                    Patokan Lokasi *
                  </label>
                  <input
                    id="reg-addr-landmark"
                    required
                    minLength={3}
                    value={addrLandmark}
                    onChange={(e) => setAddrLandmark(e.target.value)}
                    placeholder="Contoh: Rumah pagar hijau sebelah masjid"
                    className="w-full h-11 rounded-xl border border-zinc-300 bg-white px-3 text-[14px] text-zinc-900 focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>

                <div className="pt-1">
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
                    onAutoFillAddress={applyResolvedGpsAddress}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                style={{ backgroundColor: accent }}
                className="w-full h-12 rounded-xl text-sm font-semibold text-white hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {redirectedFromCheckout
                    ? 'Simpan Alamat & Lanjut Checkout'
                    : 'Simpan Alamat & Daftar'}
                </span>
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-stone-50 px-3.5 py-2 text-[13px]">
                <span className="text-zinc-700 font-medium truncate">
                  {email.trim().toLowerCase()}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setOtpCode('');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="text-brand-deep font-semibold hover:underline shrink-0 min-h-[36px] px-1"
                >
                  Ubah email
                </button>
              </div>

              <div>
                <label
                  htmlFor="login-otp"
                  className="block text-[12px] font-semibold text-zinc-700 mb-1.5"
                >
                  Kode Verifikasi (6 Digit) *
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-zinc-300 focus-within:border-[var(--brand)] bg-white px-3.5 h-12 transition-colors">
                  <KeyRound className="w-4 h-4 text-zinc-400 shrink-0" />
                  <input
                    id="login-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={8}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="Masukkan 6 digit kode dari email"
                    className="w-full min-w-0 bg-transparent text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none tabular-nums tracking-widest"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !otpCode.trim()}
                style={{ backgroundColor: accent }}
                className="w-full h-12 rounded-xl text-[14px] font-semibold text-white hover:opacity-95 active:scale-[0.99] transition duration-150 flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Verifikasi &amp; Masuk</span>
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Footer Syarat Layanan & Kebijakan Privasi */}
      <footer className="w-full max-w-md mx-auto text-center text-[12px] text-zinc-500 leading-relaxed pt-4">
        <p>Dengan mendaftar atau masuk, kamu menyetujui</p>
        <p className="mt-0.5">
          <button
            type="button"
            onClick={() => setLegalModal('terms')}
            className="text-brand-deep hover:underline font-medium"
          >
            SYARAT LAYANAN
          </button>
          {' & '}
          <button
            type="button"
            onClick={() => setLegalModal('privacy')}
            className="text-brand-deep hover:underline font-medium"
          >
            KEBIJAKAN PRIVASI
          </button>
        </p>
      </footer>

      {legalModal && (
        <div className="fixed inset-0 z-50 bg-zinc-950/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-zinc-200 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[16px] font-semibold text-zinc-900">
                {legalModal === 'terms' ? 'Syarat Layanan' : 'Kebijakan Privasi'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Tutup"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl text-zinc-400 hover:bg-stone-100 hover:text-zinc-700 after:absolute after:-inset-0.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-zinc-600 leading-relaxed">
              {legalModal === 'terms'
                ? `${storeConfig.store_name} melayani pembelian kebutuhan harian dalam satu wilayah kabupaten dengan metode pembayaran tunai di tempat (COD) saat pesanan tiba.`
                : `${storeConfig.store_name} hanya menggunakan data profil dan titik lokasi GPS Anda untuk keperluan pengisian alamat pengantaran, perhitungan estimasi ongkir COD, serta kelancaran pengantaran pesanan.`}
            </p>
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              style={{ backgroundColor: accent }}
              className="w-full min-h-[48px] rounded-xl text-[14px] font-semibold text-white hover:opacity-95"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}

      <GpsActivationModal
        info={gpsModalInfo}
        busy={gpsFilling}
        retryNote={gpsRetryNote}
        primaryColor={accent}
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
