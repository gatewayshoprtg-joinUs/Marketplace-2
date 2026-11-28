import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, LocateFixed, MapPin, X } from 'lucide-react';
import {
  DetectedGpsLocation,
  GpsPermissionState,
  checkGpsPermissionState,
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
        setPermState('denied');
        setVisible(true);
        setErrorMsg(
          'Izin lokasi GPS ditolak browser. Aktifkan izin lokasi di pengaturan situs/browser Anda lalu tekan "Coba Izinkan Lagi".'
        );
      } else {
        setVisible(true);
        if (!isSilentMount) {
          setErrorMsg(
            'Sinyal GPS belum terbaca. Pastikan GPS/Lokasi perangkat aktif lalu coba lagi.'
          );
        }
      }
    } finally {
      setRequesting(false);
    }
  }, []);

  useEffect(() => {
    if (hasDetectedLocation || requestedInitialRef.current) return;
    requestedInitialRef.current = true;

    let active = true;
    checkGpsPermissionState().then((state) => {
      if (!active) return;
      setPermState(state);
      if (state === 'unsupported') return;

      if (state === 'denied') {
        setVisible(true);
        setErrorMsg(
          'Akses lokasi GPS saat ini diblokir. Izinkan lokasi di pengaturan browser agar alamat & ongkir COD otomatis terisi.'
        );
        return;
      }

      // Langsung minta izin lokasi GPS saat pembeli masuk, sekaligus tampilkan banner jika menunggu izin
      if (state === 'prompt') {
        setVisible(true);
      }
      requestLocation(true);
    });

    return () => {
      active = false;
    };
  }, [hasDetectedLocation, requestLocation]);

  if (!visible || permState === 'unsupported' || hasDetectedLocation) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Izin Lokasi GPS"
      className="bg-white border-b border-slate-200 px-3.5 sm:px-6 py-2.5"
    >
      <div className="mx-auto max-w-7xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#EA580C]"
            style={{ color: primaryColor || '#EA580C' }}
          >
            {permState === 'denied' ? (
              <AlertCircle className="w-4 h-4 text-amber-600" />
            ) : (
              <MapPin className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 text-xs">
            <p className="font-bold text-slate-900">
              {permState === 'denied'
                ? 'Izin Lokasi GPS Belum Aktif'
                : 'Izinkan Akses Lokasi GPS'}
            </p>
            <p className="text-slate-600 leading-snug break-words">
              {errorMsg ||
                'Aktifkan lokasi GPS agar alamat pengiriman dan estimasi ongkir COD terisi otomatis.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <button
            type="button"
            disabled={requesting}
            onClick={() => requestLocation(false)}
            style={{ backgroundColor: primaryColor || '#EA580C' }}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-70 min-h-[38px] whitespace-nowrap"
          >
            {requesting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5" />
            )}
            <span>
              {requesting
                ? 'Meminta Izin...'
                : permState === 'denied'
                ? 'Coba Izinkan Lagi'
                : 'Izinkan Lokasi GPS'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setVisible(false)}
            aria-label="Tutup pemberitahuan GPS"
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
