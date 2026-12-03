import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  NotificationPermissionState,
  NotificationTargetRole,
  getNotificationPermissionState,
  isExternalNotificationEnabled,
  isExternalNotificationSoundEnabled,
  isRunningInsideIframe,
  requestExternalNotificationPermission,
  sendTestExternalNotification,
  setExternalNotificationEnabled,
  setExternalNotificationSoundEnabled,
  subscribeNotificationPreferences,
} from '../lib/externalNotifications';

interface NotificationPermissionControlProps {
  role: NotificationTargetRole;
  storeName?: string;
  accentColor?: string;
  variant?: 'banner' | 'card' | 'popover-strip';
}

const BANNER_DISMISSED_KEY_PREFIX = 'pasar_lokal_notif_banner_dismissed_v1_';

export const NotificationPermissionControl: React.FC<
  NotificationPermissionControlProps
> = ({ role, storeName = 'Pasar Lokal', accentColor = '#356B65', variant = 'card' }) => {
  const [permission, setPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState()
  );
  const [enabled, setEnabled] = useState<boolean>(() =>
    isExternalNotificationEnabled()
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    isExternalNotificationSoundEnabled()
  );
  const [requesting, setRequesting] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [dismissedBanner, setDismissedBanner] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return (
        window.localStorage.getItem(`${BANNER_DISMISSED_KEY_PREFIX}${role}`) === '1'
      );
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncState = () => {
      setPermission(getNotificationPermissionState());
      setEnabled(isExternalNotificationEnabled());
      setSoundEnabled(isExternalNotificationSoundEnabled());
    };
    syncState();
    const unsub = subscribeNotificationPreferences(syncState);
    const onFocus = () => syncState();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  const handleActivate = async () => {
    setRequesting(true);
    setTestNotice(null);
    try {
      const nextPerm = await requestExternalNotificationPermission();
      setPermission(nextPerm);
      if (nextPerm === 'granted') {
        const ok = await sendTestExternalNotification(role, storeName);
        if (ok) {
          setTestNotice(
            'Notifikasi aktif! Pemberitahuan akan muncul otomatis meski aplikasi ditutup/diminimize.'
          );
        }
      } else if (nextPerm === 'denied') {
        setTestNotice(
          isRunningInsideIframe()
            ? 'Browser membatasi izin notifikasi di pratinjau frame. Buka tautan aplikasi langsung atau pasang ke layar utama HP.'
            : 'Izin notifikasi ditolak browser. Aktifkan melalui ikon gembok / Setelan Situs di bilah alamat.'
        );
      }
    } finally {
      setRequesting(false);
    }
  };

  const handleTest = async () => {
    setTestNotice(null);
    if (permission !== 'granted') {
      await handleActivate();
      return;
    }
    const ok = await sendTestExternalNotification(role, storeName);
    if (ok) {
      setTestNotice('Tes notifikasi dikirim ke bilah notifikasi perangkat Anda.');
    } else {
      setTestNotice('Aktifkan sakelar notifikasi terlebih dahulu untuk mengirim tes.');
    }
  };

  const handleDismissBanner = () => {
    setDismissedBanner(true);
    try {
      window.localStorage.setItem(`${BANNER_DISMISSED_KEY_PREFIX}${role}`, '1');
    } catch {
      // Abaikan
    }
  };

  if (variant === 'banner') {
    if (permission === 'granted' || permission === 'unsupported' || dismissedBanner) {
      return null;
    }
    return (
      <div className="rounded-2xl border border-[var(--brand)]/25 bg-brand-soft px-3.5 py-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            style={{ backgroundColor: accentColor }}
            className="h-9 w-9 rounded-xl text-white flex items-center justify-center shrink-0 mt-0.5"
          >
            <BellRing className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[13px] font-semibold text-zinc-900">
              {role === 'admin'
                ? 'Aktifkan Notifikasi Pesanan Baru di Luar Aplikasi'
                : 'Aktifkan Notifikasi Status Pesanan'}
            </p>
            <p className="text-[12px] text-zinc-600 leading-snug">
              {permission === 'denied'
                ? isRunningInsideIframe()
                  ? 'Buka aplikasi di tab penuh atau pasang sebagai aplikasi HP agar notifikasi perangkat dapat diaktifkan.'
                  : 'Izin notifikasi masih diblokir browser. Buka Setelan Situs → Notifikasi → Izinkan.'
                : role === 'admin'
                ? 'Dapatkan bunyi & popup notifikasi saat pembeli memesan atau mengirim chat tanpa harus standby di halaman ini.'
                : 'Dapatkan pemberitahuan saat pesanan diproses atau ada balasan toko.'}
            </p>
            {testNotice && (
              <p className="text-[12px] font-semibold text-brand-deep pt-0.5">
                {testNotice}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          {permission === 'default' && (
            <button
              type="button"
              onClick={() => void handleActivate()}
              disabled={requesting}
              style={{ backgroundColor: accentColor }}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold text-white hover:opacity-95 disabled:opacity-60 min-h-[44px]"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{requesting ? 'Mengaktifkan...' : 'Aktifkan Notifikasi'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDismissBanner}
            aria-label="Tutup ajakan notifikasi"
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-black/5 hover:text-zinc-800 after:absolute after:-inset-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  if (variant === 'popover-strip') {
    if (permission === 'unsupported') return null;
    if (permission === 'granted') {
      return (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-emerald-50/70 border-b border-emerald-100 text-[12px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-900">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>
              Notifikasi di luar aplikasi {enabled ? 'aktif' : 'dijeda'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void handleTest()}
            className="font-semibold text-brand-deep hover:underline shrink-0 min-h-[36px] px-1"
          >
            Uji Notifikasi
          </button>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-brand-soft border-b border-[var(--brand)]/15 text-[12px]">
        <span className="text-zinc-700 leading-snug">
          {permission === 'denied'
            ? 'Aktifkan izin Notifikasi di setelan browser/HP agar muncul di luar aplikasi.'
            : 'Aktifkan notifikasi perangkat agar update pesanan langsung muncul.'}
        </span>
        {permission === 'default' && (
          <button
            type="button"
            onClick={() => void handleActivate()}
            disabled={requesting}
            style={{ backgroundColor: accentColor }}
            className="rounded-lg px-3 py-1.5 text-[12px] font-semibold text-white shrink-0 min-h-[36px]"
          >
            {requesting ? '...' : 'Aktifkan'}
          </button>
        )}
      </div>
    );
  }

  // variant === 'card'
  return (
    <div className="rounded-2xl bg-white border border-zinc-200/90 p-4 sm:p-5 space-y-3.5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-brand-soft border border-[var(--brand)]/15 flex items-center justify-center shrink-0">
            {permission === 'granted' && enabled ? (
              <BellRing className="w-4 h-4 text-brand-deep" />
            ) : (
              <BellOff className="w-4 h-4 text-zinc-500" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-[15px] sm:text-[16px] font-semibold text-zinc-900">
              Notifikasi di Luar Aplikasi
            </h2>
            <p className="text-[13px] text-zinc-500 leading-relaxed mt-0.5">
              {role === 'admin'
                ? 'Terima bunyi & notifikasi perangkat saat pesanan baru atau pesan pembeli masuk meskipun halaman ini tidak dibuka.'
                : 'Terima pemberitahuan perangkat saat pesanan dikonfirmasi, diantar kurir, atau ada balasan toko.'}
            </p>
          </div>
        </div>

        {permission === 'granted' && (
          <button
            type="button"
            onClick={() => setExternalNotificationEnabled(!enabled)}
            role="switch"
            aria-checked={enabled}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold border transition-colors min-h-[44px] shrink-0 ${
              enabled
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-stone-100 border-zinc-200 text-zinc-600'
            }`}
          >
            <span>{enabled ? 'Aktif' : 'Nonaktif'}</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {permission === 'default' && (
          <button
            type="button"
            onClick={() => void handleActivate()}
            disabled={requesting}
            style={{ backgroundColor: accentColor }}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold text-white hover:opacity-95 disabled:opacity-60 min-h-[48px]"
          >
            <Bell className="w-4 h-4" />
            <span>
              {requesting ? 'Meminta Izin...' : 'Aktifkan Notifikasi Perangkat'}
            </span>
          </button>
        )}

        {permission === 'granted' && (
          <>
            <button
              type="button"
              onClick={() => setExternalNotificationSoundEnabled(!soundEnabled)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 text-[13px] font-semibold text-zinc-700 hover:bg-stone-50 min-h-[44px]"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-brand-deep" />
              ) : (
                <VolumeX className="w-4 h-4 text-zinc-400" />
              )}
              <span>Suara &amp; Getar: {soundEnabled ? 'Aktif' : 'Senyap'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--brand)]/25 bg-brand-soft px-3.5 text-[13px] font-semibold text-brand-deep hover:brightness-95 min-h-[44px]"
            >
              <BellRing className="w-4 h-4" />
              <span>Kirim Tes Notifikasi</span>
            </button>
          </>
        )}

        {permission === 'denied' && (
          <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
            {isRunningInsideIframe()
              ? 'Notifikasi diblokir dalam pratinjau frame. Buka URL aplikasi langsung atau pasang ke layar utama HP untuk mengaktifkannya.'
              : 'Izin notifikasi ditolak browser. Buka ikon gembok/setelan di bilah alamat → Izin Notifikasi → Izinkan.'}
          </p>
        )}

        {permission === 'unsupported' && (
          <p className="text-[12px] text-zinc-600 bg-stone-50 border border-zinc-200 rounded-xl px-3 py-2.5">
            Browser ini belum mendukung notifikasi push web. Pasang sebagai aplikasi (PWA) atau gunakan Chrome / Android.
          </p>
        )}
      </div>

      {testNotice && (
        <p className="text-[12px] font-medium text-brand-deep bg-brand-soft border border-[var(--brand)]/20 rounded-xl px-3 py-2.5">
          {testNotice}
        </p>
      )}
    </div>
  );
};
