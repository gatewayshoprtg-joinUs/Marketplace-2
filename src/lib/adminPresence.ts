import { useEffect, useState } from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase';

export interface AdminPresenceMember {
  adminId: string;
  adminName: string;
  adminEmail?: string;
  onlineAt: string;
}

export type AdminPresenceStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'unavailable';

export interface AdminPresenceState {
  status: AdminPresenceStatus;
  connected: boolean;
  errorMessage: string | null;
  totalOnline: number;
  otherAdminsCount: number;
  otherAdmins: AdminPresenceMember[];
  members: AdminPresenceMember[];
}

const ADMIN_PRESENCE_CHANNEL = 'admin-presence';

const INITIAL_STATE: AdminPresenceState = {
  status: 'idle',
  connected: false,
  errorMessage: null,
  totalOnline: 0,
  otherAdminsCount: 0,
  otherAdmins: [],
  members: [],
};

// Serialisasi cleanup agar React StrictMode tidak membuat dua channel bernama sama
let activeChannelRef: RealtimeChannel | null = null;
let cleanupPromiseRef: Promise<void> | null = null;

async function teardownChannel(channel: RealtimeChannel | null): Promise<void> {
  if (!channel || !supabase) return;
  try {
    await channel.untrack();
  } catch {
    // Abaikan jika channel belum sempat ter-subscribe
  }
  try {
    await supabase.removeChannel(channel);
  } catch {
    // Abaikan error pelepasan channel
  }
}

async function cleanupMatchingChannels(): Promise<void> {
  if (!supabase) return;
  const existing = supabase.getChannels().filter((ch) => {
    const topic = String((ch as { topic?: string }).topic || '');
    return (
      topic === ADMIN_PRESENCE_CHANNEL ||
      topic === `realtime:${ADMIN_PRESENCE_CHANNEL}`
    );
  });
  for (const ch of existing) {
    await teardownChannel(ch);
  }
}

function parsePresenceMembers(
  channel: RealtimeChannel,
  currentAdminId: string
): {
  members: AdminPresenceMember[];
  otherAdmins: AdminPresenceMember[];
} {
  const rawMap = channel.presenceState<{
    adminId?: string;
    adminName?: string;
    adminEmail?: string;
    onlineAt?: string;
  }>();

  const byId = new Map<string, AdminPresenceMember>();
  Object.entries(rawMap).forEach(([presenceKey, entries]) => {
    const first = Array.isArray(entries) ? entries[0] : undefined;
    if (!first) return;
    const id = String(first.adminId || presenceKey || '').trim();
    if (!id) return;
    byId.set(id, {
      adminId: id,
      adminName: String(first.adminName || 'Admin Toko'),
      adminEmail: first.adminEmail ? String(first.adminEmail) : undefined,
      onlineAt: String(first.onlineAt || new Date().toISOString()),
    });
  });

  const members = Array.from(byId.values());
  const otherAdmins = members.filter((m) => m.adminId !== currentAdminId);
  return { members, otherAdmins };
}

/**
 * Channel presence privat khusus akun admin (`is_admin() = true`).
 * Pembeli TIDAK pernah memanggil hook ini.
 */
export function useAdminPresence({
  enabled,
  adminId,
  adminName,
  adminEmail,
}: {
  enabled: boolean;
  adminId?: string | null;
  adminName?: string | null;
  adminEmail?: string | null;
}): AdminPresenceState {
  const [state, setState] = useState<AdminPresenceState>(INITIAL_STATE);

  useEffect(() => {
    if (!enabled || !adminId || !isSupabaseConfigured || !supabase) {
      setState(INITIAL_STATE);
      return;
    }

    const sb = supabase;
    let disposed = false;
    let localChannel: RealtimeChannel | null = null;

    setState({
      status: 'connecting',
      connected: false,
      errorMessage: null,
      totalOnline: 0,
      otherAdminsCount: 0,
      otherAdmins: [],
      members: [],
    });

    const startPresence = async () => {
      if (cleanupPromiseRef) {
        await cleanupPromiseRef.catch(() => undefined);
      }
      if (disposed) return;

      if (activeChannelRef) {
        const stale = activeChannelRef;
        activeChannelRef = null;
        await teardownChannel(stale);
      }
      await cleanupMatchingChannels();
      if (disposed) return;

      try {
        const { data } = await sb.auth.getSession();
        const accessToken = data.session?.access_token;
        if (!accessToken) {
          if (!disposed) {
            setState({
              ...INITIAL_STATE,
              status: 'unavailable',
              errorMessage: 'Presence tidak tersedia',
            });
          }
          return;
        }
        await sb.realtime.setAuth(accessToken);
      } catch {
        if (!disposed) {
          setState({
            ...INITIAL_STATE,
            status: 'unavailable',
            errorMessage: 'Presence tidak tersedia',
          });
        }
        return;
      }

      if (disposed) return;

      const channel = sb.channel(ADMIN_PRESENCE_CHANNEL, {
        config: {
          private: true,
          presence: { key: adminId },
        },
      });
      localChannel = channel;
      activeChannelRef = channel;

      const syncState = () => {
        if (disposed) return;
        const { members, otherAdmins } = parsePresenceMembers(channel, adminId);
        setState({
          status: 'connected',
          connected: true,
          errorMessage: null,
          totalOnline: members.length,
          otherAdminsCount: otherAdmins.length,
          otherAdmins,
          members,
        });
      };

      channel
        .on('presence', { event: 'sync' }, syncState)
        .on('presence', { event: 'join' }, syncState)
        .on('presence', { event: 'leave' }, syncState)
        .subscribe((status) => {
          if (disposed) return;

          if (status === 'SUBSCRIBED') {
            void channel
              .track({
                adminId,
                adminName: (adminName || 'Admin Toko').trim() || 'Admin Toko',
                adminEmail: adminEmail || undefined,
                onlineAt: new Date().toISOString(),
              })
              .then(() => {
                if (!disposed) {
                  syncState();
                }
              })
              .catch(() => {
                if (!disposed) {
                  setState({
                    ...INITIAL_STATE,
                    status: 'unavailable',
                    errorMessage: 'Presence tidak tersedia',
                  });
                }
              });
            return;
          }

          if (
            status === 'CHANNEL_ERROR' ||
            status === 'TIMED_OUT' ||
            status === 'CLOSED'
          ) {
            setState({
              ...INITIAL_STATE,
              status: 'unavailable',
              errorMessage: 'Presence tidak tersedia',
            });
          }
        });
    };

    void startPresence();

    return () => {
      disposed = true;
      const target = localChannel || activeChannelRef;
      if (activeChannelRef === target) {
        activeChannelRef = null;
      }
      localChannel = null;
      cleanupPromiseRef = teardownChannel(target).finally(() => {
        cleanupPromiseRef = null;
      });
    };
  }, [enabled, adminId, adminName, adminEmail]);

  return state;
}
