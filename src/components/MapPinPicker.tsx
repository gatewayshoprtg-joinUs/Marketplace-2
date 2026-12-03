import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
} from 'lucide-react';
import { defaultStoreConfig } from '../config/storeConfig';
import { GpsActivationModal } from './GpsActivationModal';
import {
  GeocodeSearchResult,
  GeolocationErrorInfo,
  ResolvedIndonesiaAddress,
  analyzeGeolocationError,
  checkGpsPermissionState,
  describeGeolocationError,
  requestLocationSmart,
  reverseGeocodeIndonesia,
  searchIndonesiaLocations,
  tryTriggerNativeGpsBridge,
} from '../lib/indonesiaRegions';

interface MapPinPickerProps {
  latitude: number | null;
  longitude: number | null;
  storeLat?: number | null;
  storeLng?: number | null;
  confirmed: boolean;
  autoDetectGps?: boolean;
  autoConfirmOnGps?: boolean;
  onChangeCoords: (lat: number, lng: number) => void;
  onConfirmCoords: () => void;
  onAutoFillAddress?: (addr: ResolvedIndonesiaAddress) => void;
}

type AddressSource = 'gps' | 'map';

const FALLBACK_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_CENTER_LAT = -7.7652;
const DEFAULT_CENTER_LNG = 110.3775;
const RETRY_GAP_MS = 1500;
const COORD_EPSILON = 0.00001;

const roundCoord = (value: number): number => Number(value.toFixed(6));

const isValidCoord = (lat: number, lng: number): boolean =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  Math.abs(lat) <= 90 &&
  Math.abs(lng) <= 180;

const getGpsErrorCode = (err: unknown): number | null => {
  const code = (err as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'number' ? code : null;
};

const gpsErrorMessage = (err: unknown): string => {
  const code = getGpsErrorCode(err);
  if (code === 1) {
    return 'Izin lokasi ditolak. Buka pengaturan browser > Izin situs > Lokasi, izinkan, lalu ketuk "Gunakan GPS Saya" lagi.';
  }
  if (code === 2) {
    return 'GPS ponsel belum aktif. Nyalakan Lokasi/GPS di pengaturan HP, lalu ketuk "Gunakan GPS Saya" lagi.';
  }
  if (code === 3) {
    return 'Pencarian GPS terlalu lama. Pindah ke area terbuka lalu coba lagi.';
  }
  return describeGeolocationError(err);
};

const pinIcon = L.divIcon({
  className: 'pasar-lokal-pin',
  html: '<div style="width:28px;height:28px;border-radius:9999px;background:#356B65;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.28);"></div>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const storeIcon = L.divIcon({
  className: 'pasar-lokal-store-pin',
  html: '<div style="width:22px;height:22px;border-radius:6px;background:#18181B;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

export const MapPinPicker: React.FC<MapPinPickerProps> = ({
  latitude,
  longitude,
  storeLat,
  storeLng,
  confirmed,
  autoDetectGps = false,
  autoConfirmOnGps = false,
  onChangeCoords,
  onConfirmCoords,
  onAutoFillAddress,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const storeMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const autoRequestedRef = useRef(false);

  // Callback terbaru dari parent (hindari closure usang)
  const onChangeCoordsRef = useRef(onChangeCoords);
  onChangeCoordsRef.current = onChangeCoords;
  const onConfirmCoordsRef = useRef(onConfirmCoords);
  onConfirmCoordsRef.current = onConfirmCoords;
  const onAutoFillRef = useRef(onAutoFillAddress);
  onAutoFillRef.current = onAutoFillAddress;

  // Nilai props terbaru untuk dipakai di callback async
  const latestRef = useRef({ latitude, longitude, confirmed });
  latestRef.current = { latitude, longitude, confirmed };

  // Penomoran permintaan agar hasil basi diabaikan
  const resolveSeqRef = useRef(0);
  const gpsSeqRef = useRef(0);
  const searchSeqRef = useRef(0);

  // Antrean auto-konfirmasi: dijalankan setelah koordinat parent benar-benar berubah
  const pendingConfirmRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastGpsErrorCodeRef = useRef<number | null>(null);
  const lastRetryAtRef = useRef(0);

  const [locating, setLocating] = useState(false);
  const [manualLocating, setManualLocating] = useState(false);
  const [fillingAddress, setFillingAddress] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsModalInfo, setGpsModalInfo] = useState<GeolocationErrorInfo | null>(null);
  const [gpsRetryNote, setGpsRetryNote] = useState<string | null>(null);
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [mapQuery, setMapQuery] = useState('');
  const [searchingMap, setSearchingMap] = useState(false);
  const [searchResults, setSearchResults] = useState<GeocodeSearchResult[]>([]);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);

  const centerLat = latitude ?? storeLat ?? DEFAULT_CENTER_LAT;
  const centerLng = longitude ?? storeLng ?? DEFAULT_CENTER_LNG;

  // ---------- Pembatalan GPS yang sedang berjalan ----------
  // Dipanggil saat pengguna memilih titik manual (ketuk peta, geser pin, pilih hasil cari)
  // supaya hasil GPS yang datang terlambat tidak menimpa pilihan tersebut.
  const cancelPendingGps = useCallback(() => {
    gpsSeqRef.current += 1;
    pendingConfirmRef.current = null;
    setLocating(false);
    setManualLocating(false);
  }, []);

  // ---------- Pindahkan tampilan peta ----------
  const focusMap = useCallback((lat: number, lng: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.invalidateSize();
    map.setView([lat, lng], 17, { animate: true });
  }, []);

  // ---------- Auto-konfirmasi yang aman ----------
  // Konfirmasi baru dijalankan setelah koordinat dari parent benar-benar berubah,
  // sehingga onConfirmCoords tidak memakai koordinat lama.
  const queueAutoConfirm = useCallback((lat: number, lng: number) => {
    const cur = latestRef.current;
    const sameAsProps =
      cur.latitude !== null &&
      cur.longitude !== null &&
      Math.abs(cur.latitude - lat) <= COORD_EPSILON &&
      Math.abs(cur.longitude - lng) <= COORD_EPSILON;

    if (sameAsProps) {
      // Koordinat tidak berubah, jadi tidak ada render baru yang memicu effect.
      pendingConfirmRef.current = null;
      if (!cur.confirmed) {
        onConfirmCoordsRef.current();
      }
      return;
    }
    pendingConfirmRef.current = { lat, lng };
  }, []);

  useEffect(() => {
    const pending = pendingConfirmRef.current;
    if (!pending || latitude === null || longitude === null) return;
    if (
      Math.abs(pending.lat - latitude) <= COORD_EPSILON &&
      Math.abs(pending.lng - longitude) <= COORD_EPSILON
    ) {
      pendingConfirmRef.current = null;
      onConfirmCoordsRef.current();
    }
  }, [latitude, longitude]);

  // ---------- Isi alamat otomatis dari koordinat ----------
  const fillAddressFromCoords = useCallback(
    async (lat: number, lng: number, source: AddressSource) => {
      if (!onAutoFillRef.current) return;
      const seq = ++resolveSeqRef.current;
      setFillingAddress(true);
      try {
        const resolved = await reverseGeocodeIndonesia(lat, lng);
        if (seq !== resolveSeqRef.current) return;
        if (resolved) {
          onAutoFillRef.current?.(resolved);
          setGpsNotice(
            source === 'gps'
              ? 'Alamat dan titik GPS berhasil diisi otomatis. Anda tetap dapat mengeditnya manual.'
              : 'Alamat diperbarui otomatis sesuai titik pin pada peta.'
          );
        } else if (source === 'gps') {
          setGpsNotice(
            'Titik GPS ditemukan, silakan lengkapi baris alamat secara manual.'
          );
        }
      } catch {
        // Gagal ambil alamat BUKAN kegagalan GPS, jadi jangan tampilkan sebagai error GPS.
        if (seq !== resolveSeqRef.current) return;
        setGpsNotice(
          'Titik lokasi tersimpan, tetapi alamat otomatis gagal diambil. Silakan lengkapi alamat secara manual.'
        );
      } finally {
        if (seq === resolveSeqRef.current) {
          setFillingAddress(false);
        }
      }
    },
    []
  );

  // ---------- Marker pin pengguna + lingkaran akurasi ----------
  const upsertUserMarker = useCallback(
    (lat: number, lng: number, accuracy?: number | null) => {
      const map = mapRef.current;
      if (!map || !isValidCoord(lat, lng)) return;

      if (!markerRef.current) {
        const marker = L.marker([lat, lng], {
          icon: pinIcon,
          draggable: true,
        }).addTo(map);

        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          const nextLat = roundCoord(pos.lat);
          const nextLng = roundCoord(pos.lng);
          cancelPendingGps();
          setGpsAccuracyM(null);
          setGpsNotice(null);
          setGpsError(null);
          if (accuracyCircleRef.current) {
            accuracyCircleRef.current.remove();
            accuracyCircleRef.current = null;
          }
          onChangeCoordsRef.current(nextLat, nextLng);
          void fillAddressFromCoords(nextLat, nextLng, 'map');
        });
        markerRef.current = marker;
      } else {
        markerRef.current.setLatLng([lat, lng]);
      }

      if (accuracyCircleRef.current) {
        accuracyCircleRef.current.remove();
        accuracyCircleRef.current = null;
      }
      if (accuracy && accuracy > 0 && accuracy <= 2000) {
        accuracyCircleRef.current = L.circle([lat, lng], {
          radius: accuracy,
          color: '#356B65',
          fillColor: '#356B65',
          fillOpacity: 0.12,
          weight: 1,
          interactive: false,
        }).addTo(map);
      }
    },
    [fillAddressFromCoords, cancelPendingGps]
  );

  // ---------- Minta lokasi GPS ----------
  const requestGpsLocation = useCallback(
    (isAuto = false, fromActivation = false) => {
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setGpsError(
          'GPS hanya bisa dipakai lewat koneksi https. Buka halaman ini dengan alamat https.'
        );
        if (!isAuto) {
          setGpsModalInfo(
            analyzeGeolocationError(new Error('Only secure origins are allowed'))
          );
          setGpsRetryNote(null);
        }
        return;
      }
      if (
        !fromActivation &&
        (typeof navigator === 'undefined' || !navigator.geolocation)
      ) {
        setGpsError(
          'Browser atau perangkat ini tidak mendukung deteksi lokasi GPS.'
        );
        if (!isAuto) {
          setGpsModalInfo(
            analyzeGeolocationError(new Error('Geolocation unsupported'))
          );
          setGpsRetryNote(null);
        }
        return;
      }

      const seq = ++gpsSeqRef.current;
      lastGpsErrorCodeRef.current = null;
      setLocating(true);
      setManualLocating(!isAuto);
      setGpsRetryNote(null);
      if (!isAuto && !fromActivation) {
        setGpsNotice(null);
        setGpsError(null);
        setGpsModalInfo(null);
      }

      requestLocationSmart({
        fresh: !isAuto,
        allowNetworkFallback: fromActivation,
      })
        .then(({ lat, lng, accuracy, source, preResolvedAddress }) => {
          if (seq !== gpsSeqRef.current) return;
          setLocating(false);
          setManualLocating(false);

          if (!isValidCoord(lat, lng)) {
            setGpsError(
              'Koordinat GPS yang diterima tidak valid. Coba ketuk "Gunakan GPS Saya" lagi.'
            );
            return;
          }

          const nextLat = roundCoord(lat);
          const nextLng = roundCoord(lng);
          const acc =
            source === 'gps' && Number.isFinite(accuracy) && accuracy > 0
              ? Math.round(accuracy)
              : null;

          setGpsError(null);
          setGpsModalInfo(null);
          setGpsRetryNote(null);
          setGpsAccuracyM(acc);

          upsertUserMarker(nextLat, nextLng, acc);
          focusMap(nextLat, nextLng);
          onChangeCoordsRef.current(nextLat, nextLng);
          if (autoConfirmOnGps) {
            queueAutoConfirm(nextLat, nextLng);
          }

          if (source === 'network') {
            if (preResolvedAddress) {
              onAutoFillRef.current?.(preResolvedAddress);
            } else {
              void fillAddressFromCoords(nextLat, nextLng, 'gps');
            }
            setGpsNotice(
              'Lokasi wilayah terisi otomatis via jaringan karena izin GPS presisi browser masih dibatasi. Geser pin peta ke titik rumah Anda.'
            );
            return;
          }

          if (preResolvedAddress) {
            onAutoFillRef.current?.(preResolvedAddress);
            setGpsNotice(
              'Alamat dan titik GPS berhasil diisi otomatis. Anda tetap dapat mengeditnya manual.'
            );
          } else {
            // Tidak di-await di dalam rantai GPS: error geocode tidak boleh
            // tampil sebagai error GPS (sudah ditangani di fillAddressFromCoords).
            void fillAddressFromCoords(nextLat, nextLng, 'gps');
          }
        })
        .catch((err: unknown) => {
          if (seq !== gpsSeqRef.current) return;
          lastGpsErrorCodeRef.current = getGpsErrorCode(err);
          setLocating(false);
          setManualLocating(false);
          setGpsError(gpsErrorMessage(err));
          if (!isAuto) {
            const info = analyzeGeolocationError(err);
            if (
              !fromActivation &&
              (info.kind === 'gps_off' || info.kind === 'permission_denied')
            ) {
              tryTriggerNativeGpsBridge();
            }
            setGpsModalInfo(info);
            if (fromActivation) {
              setGpsRetryNote(
                'Browser/perangkat masih menolak akses GPS dan deteksi jaringan belum merespons. Pastikan GPS & internet aktif, izinkan Lokasi di setelan browser, atau ketuk Isi Manual.'
              );
            } else {
              setGpsRetryNote(null);
            }
          }
        });
    },
    [
      upsertUserMarker,
      fillAddressFromCoords,
      focusMap,
      queueAutoConfirm,
      autoConfirmOnGps,
    ]
  );

  // ---------- Pencarian lokasi ----------
  const handleMapSearch = useCallback(async () => {
    const q = mapQuery.trim();
    if (q.length < 3) {
      setSearchMessage(
        'Ketik minimal 3 huruf (nama jalan, desa, kecamatan, atau kota).'
      );
      setSearchResults([]);
      return;
    }
    const seq = ++searchSeqRef.current;
    setSearchingMap(true);
    setSearchMessage(null);
    try {
      const results = await searchIndonesiaLocations(q);
      if (seq !== searchSeqRef.current) return;
      const valid = (results ?? []).filter((r) =>
        isValidCoord(Number(r.lat), Number(r.lng))
      );
      setSearchResults(valid);
      if (valid.length === 0) {
        setSearchMessage(
          'Lokasi tidak ditemukan. Coba tambah nama kecamatan atau kabupaten.'
        );
      }
    } catch {
      if (seq !== searchSeqRef.current) return;
      setSearchResults([]);
      setSearchMessage('Pencarian gagal. Cek koneksi internet lalu coba lagi.');
    } finally {
      if (seq === searchSeqRef.current) {
        setSearchingMap(false);
      }
    }
  }, [mapQuery]);

  const handleSelectSearchResult = useCallback(
    async (item: GeocodeSearchResult) => {
      const rawLat = Number(item.lat);
      const rawLng = Number(item.lng);
      if (!isValidCoord(rawLat, rawLng)) {
        setSearchMessage('Koordinat hasil pencarian tidak valid.');
        return;
      }
      const lat = roundCoord(rawLat);
      const lng = roundCoord(rawLng);

      cancelPendingGps();
      searchSeqRef.current += 1;
      setSearchingMap(false);
      setSearchResults([]);
      setSearchMessage(null);
      setGpsError(null);
      setGpsAccuracyM(null);
      setGpsNotice(null);

      upsertUserMarker(lat, lng, null);
      focusMap(lat, lng);
      onChangeCoordsRef.current(lat, lng);
      if (autoConfirmOnGps) {
        queueAutoConfirm(lat, lng);
      }
      await fillAddressFromCoords(lat, lng, 'map');
    },
    [
      cancelPendingGps,
      upsertUserMarker,
      focusMap,
      queueAutoConfirm,
      autoConfirmOnGps,
      fillAddressFromCoords,
    ]
  );

  // ---------- Bersihkan permintaan async saat komponen dilepas ----------
  useEffect(() => {
    return () => {
      gpsSeqRef.current += 1;
      resolveSeqRef.current += 1;
      searchSeqRef.current += 1;
      pendingConfirmRef.current = null;
      // Agar auto-detect bisa jalan lagi bila komponen dipasang ulang (StrictMode)
      autoRequestedRef.current = false;
    };
  }, []);

  // ---------- Inisialisasi peta (sekali) ----------
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const hasPoint = latitude !== null && longitude !== null;
    const map = L.map(container, {
      center: [centerLat, centerLng],
      zoom: hasPoint ? 16 : 14,
      zoomControl: true,
    });

    L.tileLayer(defaultStoreConfig.mapTileUrl || FALLBACK_TILE_URL, {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    // PENTING: mapRef harus terisi SEBELUM upsertUserMarker dipanggil
    mapRef.current = map;

    if (hasPoint && isValidCoord(latitude, longitude)) {
      upsertUserMarker(latitude, longitude, null);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      const ll = e.latlng.wrap();
      const lat = roundCoord(ll.lat);
      const lng = roundCoord(ll.lng);
      cancelPendingGps();
      setGpsError(null);
      setGpsNotice(null);
      setGpsAccuracyM(null);
      setSearchResults([]);
      upsertUserMarker(lat, lng, null);
      onChangeCoordsRef.current(lat, lng);
      void fillAddressFromCoords(lat, lng, 'map');
    });

    // Perbaiki ukuran peta otomatis (modal, stepper, rotasi layar)
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        map.invalidateSize();
      });
      observer.observe(container);
    }
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 250);

    return () => {
      observer?.disconnect();
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      storeMarkerRef.current = null;
      accuracyCircleRef.current = null;
    };
    // Peta sengaja hanya dibuat sekali; nilai terbaru dibaca lewat ref/callback stabil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Marker lokasi toko (ikut berubah bila props berubah) ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (storeMarkerRef.current) {
      storeMarkerRef.current.remove();
      storeMarkerRef.current = null;
    }

    if (
      storeLat != null &&
      storeLng != null &&
      isValidCoord(storeLat, storeLng)
    ) {
      storeMarkerRef.current = L.marker([storeLat, storeLng], {
        icon: storeIcon,
        keyboard: false,
      })
        .addTo(map)
        .bindTooltip('Lokasi Toko', { direction: 'top' });
    }
  }, [storeLat, storeLng]);

  // ---------- Sinkronkan pin dengan koordinat dari parent ----------
  useEffect(() => {
    if (!mapRef.current) return;

    if (latitude === null || longitude === null) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      if (accuracyCircleRef.current) {
        accuracyCircleRef.current.remove();
        accuracyCircleRef.current = null;
      }
      setGpsAccuracyM(null);
      setGpsNotice(null);
      return;
    }

    if (!isValidCoord(latitude, longitude)) return;

    const cur = markerRef.current?.getLatLng();
    if (
      !cur ||
      Math.abs(cur.lat - latitude) > COORD_EPSILON ||
      Math.abs(cur.lng - longitude) > COORD_EPSILON
    ) {
      upsertUserMarker(latitude, longitude, null);
      mapRef.current.setView([latitude, longitude], 17, { animate: true });
    }
  }, [latitude, longitude, upsertUserMarker]);

  // ---------- Deteksi GPS otomatis (sekali) ----------
  useEffect(() => {
    if (
      autoDetectGps &&
      !autoRequestedRef.current &&
      latitude === null &&
      longitude === null
    ) {
      autoRequestedRef.current = true;
      requestGpsLocation(true);
    }
  }, [autoDetectGps, latitude, longitude, requestGpsLocation]);

  // ---------- Coba lagi setelah pengguna kembali dari pengaturan ----------
  // Hanya untuk error izin ditolak (1) atau GPS mati (2), dengan jeda
  // agar visibilitychange + focus tidak memicu dua permintaan sekaligus.
  useEffect(() => {
    if (!gpsError || manualLocating || locating) return;
    const code = lastGpsErrorCodeRef.current;
    if (code !== 1 && code !== 2) return;

    let disposed = false;

    const handleReturnFromSettings = async () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastRetryAtRef.current < RETRY_GAP_MS) return;
      lastRetryAtRef.current = now;
      try {
        const perm = await checkGpsPermissionState();
        if (disposed) return;
        if (perm === 'granted' || (code === 2 && perm !== 'denied')) {
          requestGpsLocation(true);
        }
      } catch {
        // abaikan: pengguna tetap bisa mengetuk tombol GPS manual
      }
    };

    document.addEventListener('visibilitychange', handleReturnFromSettings);
    window.addEventListener('focus', handleReturnFromSettings);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleReturnFromSettings);
      window.removeEventListener('focus', handleReturnFromSettings);
    };
  }, [gpsError, manualLocating, locating, requestGpsLocation]);

  const busy = locating || fillingAddress;
  const poorAccuracy = gpsAccuracyM !== null && gpsAccuracyM > 100;
  const hasPoint = latitude !== null && longitude !== null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
        <p className="leading-relaxed">
          Ketuk ikon GPS, cari nama jalan/desa di bawah, atau ketuk peta
          langsung untuk memilih titik.
        </p>
      </div>

      {/* Pencarian lokasi cepat di peta */}
      <div className="relative space-y-1.5">
        <div className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={mapQuery}
              onChange={(e) => {
                const value = e.target.value;
                setMapQuery(value);
                if (!value.trim()) {
                  // Batalkan pencarian yang sedang berjalan
                  searchSeqRef.current += 1;
                  setSearchingMap(false);
                  setSearchResults([]);
                  setSearchMessage(null);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleMapSearch();
                }
              }}
              placeholder="Cari jalan, desa/kelurahan, atau patokan..."
              aria-label="Cari lokasi di peta"
              enterKeyHint="search"
              className="w-full h-11 rounded-xl border border-zinc-300 bg-white pl-8 pr-3 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--brand)] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleMapSearch()}
            disabled={searchingMap}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white hover:bg-stone-50 px-3.5 text-[13px] font-semibold text-zinc-700 min-h-[44px] shrink-0 disabled:opacity-60"
          >
            {searchingMap ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-deep" />
            ) : (
              <Search className="w-3.5 h-3.5 text-zinc-500" />
            )}
            <span>Cari</span>
          </button>
        </div>

        {searchMessage && (
          <p className="text-[12px] text-zinc-500 px-1" role="status">
            {searchMessage}
          </p>
        )}

        {searchResults.length > 0 && (
          <ul className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100 shadow-card max-h-48 overflow-y-auto">
            {searchResults.map((res, idx) => (
              <li key={`${res.lat}-${res.lng}-${idx}`}>
                <button
                  type="button"
                  onClick={() => void handleSelectSearchResult(res)}
                  className="w-full text-left px-3 py-2.5 text-[13px] text-zinc-700 hover:bg-brand-soft hover:text-zinc-900 flex items-start gap-2 min-h-[44px]"
                >
                  <MapPin className="w-3.5 h-3.5 text-brand-deep shrink-0 mt-0.5" />
                  <span className="leading-snug break-words">{res.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Peta */}
      <div className="relative h-60 sm:h-64 w-full rounded-xl border border-zinc-200 overflow-hidden z-0">
        <div ref={containerRef} className="relative z-0 h-full w-full" />

        {/* Tombol ikon deteksi GPS & isi alamat otomatis */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            requestGpsLocation(false);
          }}
          disabled={manualLocating}
          aria-label="Deteksi lokasi GPS dan isi alamat otomatis"
          title="Deteksi lokasi saya otomatis (GPS)"
          className="absolute top-3 right-3 z-[1100] flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200 bg-white text-brand-deep shadow-card hover:bg-brand-soft active:scale-95 transition duration-150 disabled:opacity-75 cursor-pointer"
        >
          {manualLocating || locating ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <LocateFixed className="w-5 h-5" />
          )}
        </button>
      </div>

      {gpsError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] text-amber-900 space-y-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <p className="leading-relaxed break-words">{gpsError}</p>
          </div>
          <div className="flex flex-wrap gap-2 pl-6">
            <button
              type="button"
              onClick={() => requestGpsLocation(false, true)}
              disabled={manualLocating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-900 text-white px-3 text-[12px] font-semibold hover:bg-amber-950 disabled:opacity-60 min-h-[44px]"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              <span>Aktifkan &amp; Coba GPS</span>
            </button>
          </div>
        </div>
      )}

      {gpsNotice && !gpsError && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[12px] text-emerald-900"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
          <p className="leading-relaxed break-words">{gpsNotice}</p>
        </div>
      )}

      {/* Koordinat + tombol aksi */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl bg-stone-50 border border-zinc-200 p-3">
        <div className="flex items-center gap-2 text-[12px] text-zinc-700 min-w-0">
          <MapPin className="w-4 h-4 text-brand-deep shrink-0" />
          <div className="min-w-0">
            <span className="break-all block tabular-nums font-medium">
              {hasPoint
                ? `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
                : 'Belum ada titik dipilih'}
            </span>

            {busy && (
              <span className="block text-[11px] text-zinc-500">
                {locating
                  ? 'Mendeteksi lokasi GPS ponsel...'
                  : 'Mengisi alamat otomatis...'}
              </span>
            )}

            {gpsAccuracyM !== null && !busy && (
              <span
                className={`block text-[11px] font-medium ${
                  poorAccuracy ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                Akurasi GPS ±{gpsAccuracyM} m
                {poorAccuracy
                  ? ' (kurang akurat, geser pin ke posisi yang tepat)'
                  : ''}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => requestGpsLocation(false)}
            disabled={manualLocating}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--brand)]/25 bg-white px-3 text-[12px] font-semibold text-brand-deep hover:bg-brand-soft min-h-[44px] whitespace-nowrap disabled:opacity-70"
          >
            {manualLocating || locating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LocateFixed className="w-4 h-4" />
            )}
            <span>
              {manualLocating || locating
                ? 'Mencari GPS...'
                : fillingAddress
                ? 'Mengisi Alamat...'
                : 'Gunakan GPS Saya'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onConfirmCoords()}
            disabled={!hasPoint}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold transition duration-150 min-h-[44px] whitespace-nowrap ${
              confirmed
                ? 'bg-emerald-700 text-white'
                : 'btn-brand disabled:bg-zinc-300 disabled:text-zinc-600'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {confirmed ? 'Titik Lokasi Dikonfirmasi' : 'Konfirmasi Titik Lokasi'}
            </span>
          </button>
        </div>
      </div>

      <GpsActivationModal
        info={gpsModalInfo}
        busy={manualLocating || locating}
        retryNote={gpsRetryNote}
        onRetry={() => requestGpsLocation(false, true)}
        onClose={() => {
          setGpsModalInfo(null);
          setGpsRetryNote(null);
        }}
      />
    </div>
  );
};
