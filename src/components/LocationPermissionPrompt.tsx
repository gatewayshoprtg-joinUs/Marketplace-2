import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, LocateFixed, MapPin, X } from 'lucide-react';
import {
  DetectedGpsLocation,
  GpsPermissionState,
  checkGpsPermissionState,
  describeGeolocationError,
  getAccurateGpsCoordinates,
  reverseGeocodeIndonesia,
} from '../lib/indonesiaRegions';

interface LocationPermissionPromptProps {
  primaryColor: string;
  hasDetectedLocation: boolean;
  onLocationDetected: (loc: DetectedGpsLocation) => void;
}

export const LocationPermissionPrompt: React.FC<LocationPermissionPromptProps> = ({
  primaryColor,
  hasDetectedLocation,
  onLocationDetected,
}) => {
  const accent = primaryColor || '#EA580C';
  const [permState, setPermState] = useState<GpsPermissionState>('prompt');
  const [visible, setVisible] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const requestedInitialRef = useRef(false);
  const onLocationDetectedRef = useRef(onLocationDetected);
  onLocationDetectedRef.current = onLocationDetected;

  const requestLocation = useCallback(async (isSilentMount: boolean) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPermState('unsupported');
      setVisible(false);
      return;
    }

    setRequesting(true);
    setErrorMsg(null);
    try {
      const pos = await getAccurateGpsCoordinates();
      const address = await reverseGeocodeIndonesia(pos.lat, pos.lng).catch(
        () => null
      );
      setPermState('granted');
      setVisible(false);
      onLocationDetectedRef.current({
        lat: pos.lat,
        lng: pos.lng,
        accuracy: pos.accuracy,
        address,
      });
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? (err as GeolocationPositionError).code
          : 0;
      if (code === 1) {
        if (isSilentMount) {
          // Pada beberapa browser HP (mis. Safari iOS), panggilan tanpa ketukan user ditolak tanpa dialog.
          // Biarkan status tetap 'prompt' agar tombol "Izinkan Lokasi GPS" dapat memunculkan dialog asli HP.
          const current = await checkGpsPermissionState();
          setPermState(current === 'denied' ? 'denied' : 'prompt');
          setVisible(true);
          if (current === 'denied') {
            setErrorMsg(
              'Izin lokasi HP saat ini diblokir di browser. Buka setelan izin situs di browser Anda lalu izinkan Lokasi.'
            );
          }
        } else {
          setPermState('denied');
          setVisible(true);
          setErrorMsg(
            'Izin lokasi GPS HP ditolak. Ketuk ikon setelan/gembok di bilah alamat browser, pilih Izin Lokasi → Izinkan, lalu coba lagi.'
          );
        }
      } else {
        setVisible(true);
        if (!isSilentMount || code === 2 || code === 3) {
          setErrorMsg(describeGeolocationError(err));
        }
      }
    } finally {
      setRequesting(false);
    }
  }, []);

  useEffect(() => {
    if (hasDetectedLocation || requestedInitialRef.current) return;
    requestedInitialRef.current = true;

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPermState('unsupported');
      return;
    }

    let active = true;
    checkGpsPermissionState().then((state) => {
      if (!active) return;
      setPermState(state);
      if (state === 'unsupported') return;

      if (state === 'denied') {
        setVisible(true);
        setErrorMsg(
          'Izin lokasi HP saat ini diblokir di browser. Aktifkan izin Lokasi pada pengaturan situs browser lalu tekan Coba Lagi.'
        );
        return;
      }

      if (state === 'prompt') {
        setVisible(true);
      }
      requestLocation(true);
    });

    return () => {
      active = false;
    };
  }, [hasDetectedLocation, requestLocation]);

  useEffect(() => {
    if (!visible || hasDetectedLocation || permState === 'denied' || permState === 'unsupported') {
      return;
    }
    const retryOnReturn = () => {
      if (document.visibilityState === 'visible' && errorMsg) {
        requestLocation(true);
      }
    };
    document.addEventListener('visibilitychange', retryOnReturn);
    window.addEventListener('focus', retryOnReturn);
    return () => {
      document.removeEventListener('visibilitychange', retryOnReturn);
      window.removeEventListener('focus', retryOnReturn);
    };
  }, [visible, hasDetectedLocation, permState, errorMsg, requestLocation]);

  if (!visible || permState === 'unsupported' || hasDetectedLocation) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gps-permission-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-xs p-3 sm:p-4 pb-safe"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50"
              style={{ color: accent }}
            >
              {permState === 'denied' ? (
                <AlertCircle className="w-5 h-5 text-amber-600" />
              ) : (
                <MapPin className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="gps-permission-title"
                className="font-display text-base font-bold text-slate-900"
              >
                {permState === 'denied'
                  ? 'Aktifkan Izin Lokasi GPS HP'
                  : 'Izinkan Akses Lokasi GPS HP'}
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Aplikasi membutuhkan izin lokasi GPS ponsel Anda agar alamat pengantaran, titik pin peta, dan ongkir COD terisi otomatis dengan akurat.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setVisible(false)}
            aria-label="Tutup dialog izin GPS"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setVisible(false)}
            className="w-full sm:w-auto rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
          >
            Nanti Saja
          </button>
          <button
            type="button"
            disabled={requesting}
            onClick={() => requestLocation(false)}
            style={{ backgroundColor: accent }}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95 active:scale-[0.99] disabled:opacity-75 min-h-[48px]"
          >
            {requesting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LocateFixed className="w-4 h-4" />
            )}
            <span>
              {requesting
                ? 'Meminta Izin GPS...'
                : permState === 'denied'
                ? 'Coba Izinkan Lagi'
                : 'Izinkan Lokasi GPS'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
