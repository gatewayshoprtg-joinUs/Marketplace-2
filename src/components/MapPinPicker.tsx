import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
} from 'lucide-react';
import { defaultStoreConfig } from '../config/storeConfig';
import {
  GeocodeSearchResult,
  ResolvedIndonesiaAddress,
  describeGeolocationError,
  getAccurateGpsCoordinates,
  isGeolocationBlockedByPolicy,
  reverseGeocodeIndonesia,
  searchIndonesiaLocations,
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

const pinIcon = L.divIcon({
  className: 'pasar-lokal-pin',
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#EA580C;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.35);"></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const storeIcon = L.divIcon({
  className: 'pasar-lokal-store-pin',
  html: `<div style="width:22px;height:22px;border-radius:6px;background:#0F172A;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>`,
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
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const autoRequestedRef = useRef(false);

  const onChangeCoordsRef = useRef(onChangeCoords);
  onChangeCoordsRef.current = onChangeCoords;
  const onConfirmCoordsRef = useRef(onConfirmCoords);
  onConfirmCoordsRef.current = onConfirmCoords;
  const onAutoFillRef = useRef(onAutoFillAddress);
  onAutoFillRef.current = onAutoFillAddress;
  const resolveSeqRef = useRef(0);
  const gpsSeqRef = useRef(0);

  const [locating, setLocating] = useState(false);
  const [manualLocating, setManualLocating] = useState(false);
  const [fillingAddress, setFillingAddress] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsBlockedByFrame, setGpsBlockedByFrame] = useState(false);
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [mapQuery, setMapQuery] = useState('');
  const [searchingMap, setSearchingMap] = useState(false);
  const [searchResults, setSearchResults] = useState<GeocodeSearchResult[]>([]);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);

  const centerLat = latitude ?? storeLat ?? -7.7652;
  const centerLng = longitude ?? storeLng ?? 110.3775;

  const fillAddressFromCoords = useCallback(
    async (lat: number, lng: number, source: 'gps' | 'map') => {
      if (!onAutoFillRef.current) return;
      const seq = ++resolveSeqRef.current;
      setFillingAddress(true);
      try {
        const resolved = await reverseGeocodeIndonesia(lat, lng);
        if (seq !== resolveSeqRef.current) return;
        if (resolved) {
          onAutoFillRef.current(resolved);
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
      } finally {
        if (seq === resolveSeqRef.current) {
          setFillingAddress(false);
        }
      }
    },
    []
  );

  const upsertUserMarker = useCallback(
    (lat: number, lng: number, accuracy?: number | null) => {
      const map = mapRef.current;
      if (!map) return;

      if (!markerRef.current) {
        const marker = L.marker([lat, lng], {
          icon: pinIcon,
          draggable: true,
        }).addTo(map);
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          const nextLat = Number(pos.lat.toFixed(6));
          const nextLng = Number(pos.lng.toFixed(6));
          setGpsAccuracyM(null);
          setGpsNotice(null);
          if (accuracyCircleRef.current) {
            accuracyCircleRef.current.remove();
            accuracyCircleRef.current = null;
          }
          onChangeCoordsRef.current(nextLat, nextLng);
          fillAddressFromCoords(nextLat, nextLng, 'map');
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
          color: '#EA580C',
          fillColor: '#EA580C',
          fillOpacity: 0.12,
          weight: 1,
        }).addTo(map);
      }
    },
    [fillAddressFromCoords]
  );

  const requestGpsLocation = useCallback(
    (isAuto = false) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (!isAuto) {
          setGpsError(
            'Browser atau perangkat ini tidak mendukung deteksi lokasi GPS.'
          );
        }
        return;
      }

      const seq = ++gpsSeqRef.current;
      setLocating(true);
      if (!isAuto) {
        setManualLocating(true);
        setGpsNotice(null);
      }
      setGpsError(null);
      setGpsBlockedByFrame(false);

      getAccurateGpsCoordinates()
        .then(async ({ lat, lng, accuracy }) => {
          if (seq !== gpsSeqRef.current) return;
          setLocating(false);
          setManualLocating(false);
          setGpsError(null);
          setGpsBlockedByFrame(false);
          setGpsAccuracyM(accuracy > 0 ? accuracy : null);

          upsertUserMarker(lat, lng, accuracy);
          if (mapRef.current) {
            mapRef.current.invalidateSize();
            mapRef.current.setView([lat, lng], 17, { animate: true });
          }
          onChangeCoordsRef.current(lat, lng);
          if (autoConfirmOnGps) {
            onConfirmCoordsRef.current();
          }
          await fillAddressFromCoords(lat, lng, 'gps');
        })
        .catch((err: unknown) => {
          if (seq !== gpsSeqRef.current) return;
          setLocating(false);
          setManualLocating(false);
          setFillingAddress(false);
          if (!isAuto) {
            setGpsBlockedByFrame(isGeolocationBlockedByPolicy(err));
            setGpsError(describeGeolocationError(err));
          }
        });
    },
    [upsertUserMarker, fillAddressFromCoords, autoConfirmOnGps]
  );

  const handleMapSearch = useCallback(async () => {
    const q = mapQuery.trim();
    if (q.length < 3) {
      setSearchMessage('Ketik minimal 3 huruf (nama jalan, desa, kecamatan, atau kota).');
      setSearchResults([]);
      return;
    }
    setSearchingMap(true);
    setSearchMessage(null);
    try {
      const results = await searchIndonesiaLocations(q);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchMessage('Lokasi tidak ditemukan. Coba tambah nama kecamatan atau kabupaten.');
      }
    } finally {
      setSearchingMap(false);
    }
  }, [mapQuery]);

  const handleSelectSearchResult = useCallback(
    async (item: GeocodeSearchResult) => {
      const lat = Number(item.lat.toFixed(6));
      const lng = Number(item.lng.toFixed(6));
      setSearchResults([]);
      setSearchMessage(null);
      setGpsError(null);
      setGpsBlockedByFrame(false);
      setGpsAccuracyM(null);
      upsertUserMarker(lat, lng, null);
      if (mapRef.current) {
        mapRef.current.invalidateSize();
        mapRef.current.setView([lat, lng], 17, { animate: true });
      }
      onChangeCoordsRef.current(lat, lng);
      if (autoConfirmOnGps) {
        onConfirmCoordsRef.current();
      }
      await fillAddressFromCoords(lat, lng, 'map');
    },
    [upsertUserMarker, autoConfirmOnGps, fillAddressFromCoords]
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLng],
      zoom: latitude !== null && longitude !== null ? 16 : 14,
      zoomControl: true,
    });

    L.tileLayer(defaultStoreConfig.mapTileUrl, {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    if (storeLat != null && storeLng != null) {
      L.marker([storeLat, storeLng], { icon: storeIcon, interactive: false })
        .addTo(map)
        .bindTooltip('Lokasi Toko', { direction: 'top' });
    }

    if (latitude !== null && longitude !== null) {
      upsertUserMarker(latitude, longitude, null);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      setGpsError(null);
      setGpsNotice(null);
      setGpsAccuracyM(null);
      upsertUserMarker(lat, lng, null);
      onChangeCoordsRef.current(lat, lng);
      fillAddressFromCoords(lat, lng, 'map');
    });

    mapRef.current = map;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 250);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      accuracyCircleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

    const cur = markerRef.current?.getLatLng();
    if (
      !cur ||
      Math.abs(cur.lat - latitude) > 0.00001 ||
      Math.abs(cur.lng - longitude) > 0.00001
    ) {
      upsertUserMarker(latitude, longitude, null);
      mapRef.current.setView([latitude, longitude], 17, { animate: true });
    }
  }, [latitude, longitude, upsertUserMarker]);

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

  const busy = locating || fillingAddress;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <p className="leading-relaxed">
          Ketuk ikon GPS, cari nama jalan/desa di bawah, atau ketuk peta langsung untuk memilih titik.
        </p>
      </div>

      {/* Pencarian Lokasi Cepat di Peta */}
      <div className="relative space-y-1.5">
        <div className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={mapQuery}
              onChange={(e) => {
                setMapQuery(e.target.value);
                if (!e.target.value.trim()) {
                  setSearchResults([]);
                  setSearchMessage(null);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleMapSearch();
                }
              }}
              placeholder="Cari jalan, desa/kelurahan, atau patokan..."
              className="w-full h-10 rounded-xl border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#EA580C] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handleMapSearch}
            disabled={searchingMap}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 min-h-[40px] shrink-0 disabled:opacity-60"
          >
            {searchingMap ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EA580C]" />
            ) : (
              <Search className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>Cari</span>
          </button>
        </div>

        {searchMessage && (
          <p className="text-[11px] text-slate-500 px-1">{searchMessage}</p>
        )}

        {searchResults.length > 0 && (
          <ul className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm max-h-48 overflow-y-auto">
            {searchResults.map((res, idx) => (
              <li key={`${res.lat}-${res.lng}-${idx}`}>
                <button
                  type="button"
                  onClick={() => handleSelectSearchResult(res)}
                  className="w-full text-left px-3 py-2.5 text-xs text-slate-700 hover:bg-orange-50 hover:text-slate-900 flex items-start gap-2 min-h-[40px]"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#EA580C] shrink-0 mt-0.5" />
                  <span className="leading-snug break-words">{res.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="relative h-60 sm:h-64 w-full rounded-xl border border-slate-200 overflow-hidden z-0">
        <div ref={containerRef} className="relative z-0 h-full w-full" />

        {/* Tombol Ikon Deteksi GPS & Isi Alamat Otomatis */}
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
          className="absolute top-3 right-3 z-[1100] flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#EA580C] shadow-md hover:bg-orange-50 active:scale-95 transition-all disabled:opacity-75 cursor-pointer"
        >
          {manualLocating || locating ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <LocateFixed className="w-5 h-5" />
          )}
        </button>
      </div>

      {gpsError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 space-y-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <p className="leading-relaxed break-words">{gpsError}</p>
          </div>
          {gpsBlockedByFrame && typeof window !== 'undefined' && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100/60 min-h-[36px]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka di Tab Baru (Aktifkan GPS)</span>
            </a>
          )}
        </div>
      )}

      {gpsNotice && !gpsError && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <p className="leading-relaxed break-words">{gpsNotice}</p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3">
        <div className="flex items-center gap-2 text-xs text-slate-700 font-mono tabular-nums min-w-0">
          <MapPin className="w-4 h-4 text-[#EA580C] shrink-0" />
          <div className="min-w-0">
            <span className="break-all block">
              {locating
                ? 'Mendeteksi lokasi GPS ponsel...'
                : fillingAddress
                ? 'Mengisi alamat otomatis dari GPS...'
                : latitude !== null && longitude !== null
                ? `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
                : 'Belum ada titik dipilih'}
            </span>
            {gpsAccuracyM !== null && !busy && (
              <span className="font-sans text-[11px] font-medium text-emerald-700">
                Akurasi GPS ±{gpsAccuracyM} m
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col xs:flex-row sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => requestGpsLocation(false)}
            disabled={manualLocating}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-orange-200 bg-white px-3 py-2 text-xs font-bold text-[#C2410C] hover:bg-orange-50 min-h-[42px] whitespace-nowrap disabled:opacity-70"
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
            onClick={onConfirmCoords}
            disabled={latitude === null || longitude === null}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors min-h-[42px] whitespace-nowrap ${
              confirmed
                ? 'bg-emerald-600 text-white'
                : 'bg-[#EA580C] text-white hover:bg-[#D9480F] disabled:bg-slate-300'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {confirmed ? 'Titik Lokasi Dikonfirmasi' : 'Konfirmasi Titik Lokasi'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
