import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Loader2, MapPinned, Search, X } from 'lucide-react';
import {
  RegionItem,
  RegencyWithProvince,
  findBestRegionMatch,
  getAllRegencies,
  getDistrictsByRegency,
  getFallbackAllRegencies,
  getProvinces,
  getRegenciesByProvince,
  getVillagesByDistrict,
  normalizeRegionText,
  stripRegencyPrefix,
  stripStoreDemoSuffix,
} from '../lib/indonesiaRegions';

interface IndonesiaAddressFieldsProps {
  province: string;
  regency: string;
  district: string;
  village: string;
  streetAddress: string;
  storeRegencyHint?: string;
  compact?: boolean;
  onChange: (patch: {
    province?: string;
    regency?: string;
    district?: string;
    village?: string;
    streetAddress?: string;
  }) => void;
}

interface SearchableRegionFieldProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  required?: boolean;
  disabled?: boolean;
  loading?: boolean;
  helperText?: string;
  options: Array<{ id: string; name: string; subLabel?: string }>;
  emptyText: string;
  compact?: boolean;
  onInputChange: (val: string) => void;
  onClear?: () => void;
  onSelectOption: (opt: { id: string; name: string; subLabel?: string }) => void;
  onFocusOpen?: () => void;
}

const SearchableRegionField: React.FC<SearchableRegionFieldProps> = ({
  id,
  label,
  value,
  placeholder,
  required,
  disabled,
  loading,
  helperText,
  options,
  emptyText,
  compact,
  onInputChange,
  onClear,
  onSelectOption,
  onFocusOpen,
}) => {
  const [open, setOpen] = useState(false);
  const [typingFilter, setTypingFilter] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (ev: PointerEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(ev.target as Node)
      ) {
        setOpen(false);
        setTypingFilter(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = normalizeRegionText(value);
    if (!typingFilter || !q) return options.slice(0, 80);
    const strippedQ = stripRegencyPrefix(q);
    return options
      .filter((opt) => {
        const normName = normalizeRegionText(opt.name);
        return (
          normName.includes(q) ||
          (strippedQ && stripRegencyPrefix(normName).includes(strippedQ)) ||
          (opt.subLabel && normalizeRegionText(opt.subLabel).includes(q))
        );
      })
      .slice(0, 80);
  }, [options, value, typingFilter]);

  const inputHeight = compact ? 'h-11 sm:h-10' : 'h-11';

  return (
    <div ref={wrapperRef} className="relative min-w-0">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label htmlFor={id} className="block text-[12px] font-semibold text-zinc-700">
          {label}
        </label>
        {helperText && (
          <span className="text-[11px] font-medium text-brand-deep truncate">
            {helperText}
          </span>
        )}
      </div>

      <div className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          required={required}
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setTypingFilter(false);
            onFocusOpen?.();
          }}
          onChange={(e) => {
            onInputChange(e.target.value);
            setTypingFilter(true);
            setOpen(true);
          }}
          className={`w-full ${inputHeight} rounded-xl border border-zinc-300 bg-white pl-3.5 pr-16 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--brand)] focus:outline-none disabled:bg-stone-100 disabled:text-zinc-500`}
        />

        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {value && !disabled && (
            <button
              type="button"
              aria-label={`Bersihkan ${label}`}
              onClick={() => {
                if (onClear) {
                  onClear();
                } else {
                  onInputChange('');
                }
                setTypingFilter(false);
                setOpen(true);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-stone-100 hover:text-zinc-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label={`Tampilkan daftar ${label}`}
            disabled={disabled}
            onClick={() => {
              const next = !open;
              setOpen(next);
              setTypingFilter(false);
              if (next) onFocusOpen?.();
            }}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-stone-100"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-brand-deep" />
            ) : (
              <ChevronDown
                className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
              />
            )}
          </button>
        </div>
      </div>

      {open && !disabled && (
        <div className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-zinc-200 bg-white shadow-lg">
          {loading && filteredOptions.length === 0 ? (
            <div className="flex items-center gap-2 px-3.5 py-3 text-[13px] text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin text-brand-deep" />
              <span>Memuat daftar wilayah...</span>
            </div>
          ) : filteredOptions.length === 0 ? (
            <div className="px-3.5 py-3 text-[13px] text-zinc-500 space-y-1">
              <p>{emptyText}</p>
              {value.trim() && (
                <p className="text-[11px] text-zinc-400">
                  Anda tetap dapat memakai nama yang diketik: &ldquo;{value}&rdquo;.
                </p>
              )}
            </div>
          ) : (
            <ul role="listbox" className="divide-y divide-zinc-100 py-1">
              {filteredOptions.map((opt) => {
                const selected =
                  normalizeRegionText(opt.name) === normalizeRegionText(value);
                return (
                  <li key={`${opt.id}-${opt.subLabel || ''}`}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectOption(opt);
                        setTypingFilter(false);
                        setOpen(false);
                      }}
                      className={`w-full min-h-[44px] px-3.5 py-2 text-left text-[13px] flex items-center justify-between gap-2 transition-colors ${
                        selected
                          ? 'bg-brand-soft text-brand-deep font-semibold'
                          : 'text-zinc-800 hover:bg-stone-50'
                      }`}
                    >
                      <span className="min-w-0 break-words">{opt.name}</span>
                      {opt.subLabel && (
                        <span className="shrink-0 text-[11px] font-medium text-zinc-400">
                          {opt.subLabel}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export const IndonesiaAddressFields: React.FC<IndonesiaAddressFieldsProps> = ({
  province,
  regency,
  district,
  village,
  streetAddress,
  storeRegencyHint,
  compact,
  onChange,
}) => {
  const [provinces, setProvinces] = useState<RegionItem[]>([]);
  const [regencies, setRegencies] = useState<RegionItem[]>([]);
  const [allRegencies, setAllRegencies] = useState<RegencyWithProvince[]>(() =>
    getFallbackAllRegencies()
  );
  const [districts, setDistricts] = useState<RegionItem[]>([]);
  const [villages, setVillages] = useState<RegionItem[]>([]);

  const [provinceId, setProvinceId] = useState<string>('');
  const [regencyId, setRegencyId] = useState<string>('');
  const [districtId, setDistrictId] = useState<string>('');

  const [loadingProv, setLoadingProv] = useState(false);
  const [loadingReg, setLoadingReg] = useState(false);
  const [loadingDist, setLoadingDist] = useState(false);
  const [loadingVil, setLoadingVil] = useState(false);

  // Muat daftar provinsi saat awal mount
  useEffect(() => {
    let active = true;
    setLoadingProv(true);
    getProvinces()
      .then((list) => {
        if (active) setProvinces(list);
      })
      .finally(() => {
        if (active) setLoadingProv(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Muat seluruh kabupaten/kota agar pencarian langsung by kabupaten selalu lengkap
  const preloadAllRegencies = () => {
    setLoadingReg(true);
    getAllRegencies()
      .then((list) => {
        if (list.length > 0) setAllRegencies(list);
      })
      .finally(() => {
        setLoadingReg(false);
      });
  };

  // Resolusi provinceId saat prop province berubah / terisi awal
  useEffect(() => {
    if (!province.trim() || provinces.length === 0) {
      if (!province.trim()) setProvinceId('');
      return;
    }
    const matched = findBestRegionMatch(provinces, province);
    if (matched && matched.id !== provinceId) {
      setProvinceId(matched.id);
    }
  }, [province, provinces, provinceId]);

  // Muat daftar kabupaten saat provinceId berubah
  useEffect(() => {
    if (!provinceId) {
      setRegencies([]);
      return;
    }
    let active = true;
    setLoadingReg(true);
    getRegenciesByProvince(provinceId)
      .then((list) => {
        if (active) setRegencies(list);
      })
      .finally(() => {
        if (active) setLoadingReg(false);
      });
    return () => {
      active = false;
    };
  }, [provinceId]);

  const prevRegencyNormRef = useRef<string>(normalizeRegionText(regency));

  // Resolusi regencyId (mendukung pencarian otomatis meski user langsung mengisi Kabupaten sebelum Provinsi)
  useEffect(() => {
    const cleanReg = regency.trim();
    const normReg = normalizeRegionText(cleanReg);
    const regencyChanged = normReg !== prevRegencyNormRef.current;
    prevRegencyNormRef.current = normReg;

    if (!cleanReg) {
      setRegencyId('');
      setDistricts([]);
      return;
    }

    if (regencies.length > 0) {
      const matched = findBestRegionMatch(regencies, cleanReg, true);
      if (matched) {
        if (matched.id !== regencyId) {
          setRegencyId(matched.id);
        }
        return;
      }
    }

    const globalMatch = findBestRegionMatch(allRegencies, cleanReg, true);
    if (globalMatch) {
      if (globalMatch.id !== regencyId) {
        setRegencyId(globalMatch.id);
      }
      if (
        regencyChanged &&
        normalizeRegionText(province) !==
          normalizeRegionText(globalMatch.provinceName)
      ) {
        setProvinceId(globalMatch.provinceId);
        onChange({ province: globalMatch.provinceName });
      }
    } else if (regencyId && !loadingReg && regencies.length > 0) {
      setRegencyId('');
      setDistricts([]);
      setDistrictId('');
      setVillages([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regency, regencies, allRegencies, loadingReg]);

  // Muat daftar kecamatan otomatis saat regencyId berubah
  useEffect(() => {
    if (!regencyId) {
      setDistricts([]);
      return;
    }
    let active = true;
    setLoadingDist(true);
    getDistrictsByRegency(regencyId)
      .then((list) => {
        if (active) setDistricts(list);
      })
      .finally(() => {
        if (active) setLoadingDist(false);
      });
    return () => {
      active = false;
    };
  }, [regencyId]);

  // Resolusi districtId saat prop district berubah / terisi awal
  useEffect(() => {
    const cleanDist = district.trim();
    if (!cleanDist || districts.length === 0) {
      if (!cleanDist) {
        setDistrictId('');
        setVillages([]);
      }
      return;
    }
    const matched = findBestRegionMatch(districts, cleanDist);
    if (matched) {
      if (matched.id !== districtId) {
        setDistrictId(matched.id);
      }
    } else if (districtId) {
      setDistrictId('');
      setVillages([]);
    }
  }, [district, districts, districtId]);

  // Muat daftar kelurahan/desa otomatis saat districtId berubah
  useEffect(() => {
    if (!districtId) {
      setVillages([]);
      return;
    }
    let active = true;
    setLoadingVil(true);
    getVillagesByDistrict(districtId)
      .then((list) => {
        if (active) setVillages(list);
      })
      .finally(() => {
        if (active) setLoadingVil(false);
      });
    return () => {
      active = false;
    };
  }, [districtId]);

  const regencyOptions = useMemo(() => {
    if (provinceId && regencies.length > 0) {
      return regencies.map((r) => ({ id: r.id, name: r.name }));
    }
    return allRegencies.map((r) => ({
      id: r.id,
      name: r.name,
      subLabel: r.provinceName,
    }));
  }, [provinceId, regencies, allRegencies]);

  const cleanStoreRegency = storeRegencyHint
    ? stripStoreDemoSuffix(storeRegencyHint)
    : '';
  const showQuickStoreAreaBtn =
    Boolean(cleanStoreRegency) &&
    !cleanStoreRegency.toLowerCase().includes('kabupaten layanan') &&
    normalizeRegionText(regency) !== normalizeRegionText(cleanStoreRegency);

  const handleQuickFillStoreArea = async () => {
    let pool = allRegencies;
    let found = findBestRegionMatch(pool, cleanStoreRegency, true);
    if (!found) {
      setLoadingReg(true);
      pool = await getAllRegencies();
      setAllRegencies(pool);
      setLoadingReg(false);
      found = findBestRegionMatch(pool, cleanStoreRegency, true);
    }
    if (found) {
      setProvinceId(found.provinceId);
      setRegencyId(found.id);
      setDistrictId('');
      setVillages([]);
      onChange({
        province: found.provinceName,
        regency: found.name,
        district: '',
        village: '',
      });
    } else {
      onChange({ regency: cleanStoreRegency });
    }
  };

  return (
    <div className="space-y-4">
      {showQuickStoreAreaBtn && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-[var(--brand)]/25 bg-brand-soft px-3.5 py-2.5 text-[12px]">
          <span className="text-zinc-700 font-medium">
            Area pengiriman toko: <strong className="text-zinc-900">{cleanStoreRegency}</strong>
          </span>
          <button
            type="button"
            onClick={handleQuickFillStoreArea}
            className="btn-brand w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold min-h-[44px]"
          >
            <MapPinned className="w-3.5 h-3.5 shrink-0" />
            <span>Isi Wilayah Toko Otomatis</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
        <SearchableRegionField
          id="addr-province"
          label="Provinsi *"
          value={province}
          placeholder="Pilih atau ketik provinsi..."
          required
          loading={loadingProv}
          options={provinces}
          emptyText="Provinsi tidak ditemukan."
          compact={compact}
          onInputChange={(val) => {
            if (!val.trim()) {
              setProvinceId('');
              setRegencies([]);
            }
            onChange({ province: val });
          }}
          onClear={() => {
            setProvinceId('');
            setRegencies([]);
            setRegencyId('');
            setDistricts([]);
            setDistrictId('');
            setVillages([]);
            onChange({
              province: '',
              regency: '',
              district: '',
              village: '',
            });
          }}
          onSelectOption={(opt) => {
            setProvinceId(opt.id);
            setRegencyId('');
            setDistrictId('');
            setDistricts([]);
            setVillages([]);
            onChange({
              province: opt.name,
              regency: '',
              district: '',
              village: '',
            });
          }}
        />

        <SearchableRegionField
          id="addr-regency"
          label="Kabupaten / Kota *"
          value={regency}
          placeholder="Ketik atau pilih kabupaten/kota..."
          required
          loading={loadingReg}
          helperText={
            provinceId && regencies.length > 0
              ? `${regencies.length} wilayah`
              : 'Cari langsung'
          }
          options={regencyOptions}
          emptyText="Kabupaten/kota tidak ditemukan."
          compact={compact}
          onFocusOpen={() => {
            if (!provinceId && allRegencies.length <= 40) {
              preloadAllRegencies();
            }
          }}
          onInputChange={(val) => {
            if (!provinceId && val.length >= 2 && allRegencies.length <= 40) {
              preloadAllRegencies();
            }
            onChange({ regency: val });
          }}
          onClear={() => {
            setRegencyId('');
            setDistricts([]);
            setDistrictId('');
            setVillages([]);
            onChange({
              regency: '',
              district: '',
              village: '',
            });
          }}
          onSelectOption={(opt) => {
            const matchedGlobal = allRegencies.find((r) => r.id === opt.id);
            const resolvedProvName =
              opt.subLabel || matchedGlobal?.provinceName || province;
            const resolvedProvId = matchedGlobal?.provinceId || provinceId;
            if (resolvedProvId) setProvinceId(resolvedProvId);
            setRegencyId(opt.id);
            setDistrictId('');
            setVillages([]);
            onChange({
              province: resolvedProvName,
              regency: opt.name,
              district: '',
              village: '',
            });
          }}
        />

        <SearchableRegionField
          id="addr-district"
          label="Kecamatan *"
          value={district}
          placeholder={
            regency.trim()
              ? 'Pilih kecamatan terkait...'
              : 'Isi kabupaten dulu untuk daftar otomatis'
          }
          required
          loading={loadingDist}
          helperText={
            districts.length > 0 ? `${districts.length} kecamatan` : undefined
          }
          options={districts}
          emptyText={
            regency.trim()
              ? 'Kecamatan belum tersedia di daftar.'
              : 'Pilih Kabupaten/Kota terlebih dahulu agar kecamatan muncul otomatis.'
          }
          compact={compact}
          onInputChange={(val) => {
            onChange({ district: val });
          }}
          onClear={() => {
            setDistrictId('');
            setVillages([]);
            onChange({
              district: '',
              village: '',
            });
          }}
          onSelectOption={(opt) => {
            setDistrictId(opt.id);
            onChange({
              district: opt.name,
              village: '',
            });
          }}
        />

        <SearchableRegionField
          id="addr-village"
          label="Desa / Kelurahan *"
          value={village}
          placeholder={
            district.trim()
              ? 'Pilih desa/kelurahan terkait...'
              : 'Isi kecamatan dulu untuk daftar otomatis'
          }
          required
          loading={loadingVil}
          helperText={
            villages.length > 0 ? `${villages.length} desa/kelurahan` : undefined
          }
          options={villages}
          emptyText={
            district.trim()
              ? 'Desa/kelurahan belum tersedia di daftar.'
              : 'Pilih Kecamatan terlebih dahulu agar kelurahan muncul otomatis.'
          }
          compact={compact}
          onInputChange={(val) => {
            onChange({ village: val });
          }}
          onClear={() => {
            onChange({ village: '' });
          }}
          onSelectOption={(opt) => {
            onChange({ village: opt.name });
          }}
        />
      </div>

      {/* Nama Jalan / Dusun */}
      <div className="min-w-0">
        <label
          htmlFor="addr-street-base"
          className="block text-[12px] font-semibold text-zinc-700 mb-1"
        >
          Nama Jalan / Dusun / Perumahan *
        </label>
        <input
          id="addr-street-base"
          required
          minLength={3}
          value={streetAddress}
          onChange={(e) => onChange({ streetAddress: e.target.value })}
          placeholder="Contoh: Jl. Merapi / Dusun Karang"
          className={`w-full ${
            compact ? 'h-11 sm:h-10' : 'h-11'
          } rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--brand)] focus:outline-none`}
        />
      </div>

      {/* Ringkasan alamat wilayah yang terbentuk otomatis */}
      {(village || district || regency || streetAddress.trim()) && (
        <div className="flex items-start gap-2 rounded-xl bg-stone-50 border border-zinc-200 px-3.5 py-2.5 text-[12px] text-zinc-600">
          <Search className="w-3.5 h-3.5 text-brand-deep shrink-0 mt-0.5" />
          <p className="min-w-0 break-words leading-relaxed">
            <span className="font-semibold text-zinc-800">Alamat wilayah: </span>
            {[
              streetAddress.trim(),
              village && `Kel/Desa ${village}`,
              district && `Kec. ${district}`,
              regency,
              province,
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </div>
      )}
    </div>
  );
};
