import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[calc(78px+env(safe-area-inset-bottom,0px)+12px)] md:bottom-5 left-4 right-4 sm:left-4 sm:right-auto max-w-sm z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2.5 text-[12px] font-semibold text-white shadow-lift"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span className="leading-snug">Mode Offline — Menampilkan data tersimpan</span>
    </div>
  );
};
