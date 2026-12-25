import { useCallback, useEffect, useState } from 'react';
import { recordActivity, updateFollowUp } from '../services/dataService';
import type { ActivityType, AuthSessionUser, OfflineQueueItem } from '../types/domain';

const QUEUE_KEY = 'leadtrack_offline_queue_v1';

function readQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: OfflineQueueItem[]): void {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
}

export function useOfflineSync(session: AuthSessionUser | null, onSynced: () => void) {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [queueCount, setQueueCount] = useState<number>(() => readQueue().length);
  const [syncing, setSyncing] = useState(false);

  const enqueue = useCallback(
    (kind: OfflineQueueItem['kind'], payload: Record<string, unknown>) => {
      const items = readQueue();
      const idempotencyKey = `${kind}-${JSON.stringify(payload)}`;
      if (items.some((i) => i.idempotencyKey === idempotencyKey)) {
        return;
      }
      const next: OfflineQueueItem[] = [
        ...items,
        {
          id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          kind,
          payload,
          createdAt: new Date().toISOString(),
          idempotencyKey,
        },
      ];
      writeQueue(next);
      setQueueCount(next.length);
    },
    [],
  );

  const flushQueue = useCallback(async () => {
    if (!session || !navigator.onLine) return;
    const items = readQueue();
    if (items.length === 0) return;
    setSyncing(true);
    const remaining: OfflineQueueItem[] = [];
    for (const item of items) {
      try {
        if (item.kind === 'create_activity') {
          await recordActivity(
            session,
            String(item.payload.leadId),
            item.payload.activityType as ActivityType,
            String(item.payload.description),
          );
        } else if (item.kind === 'complete_follow_up') {
          await updateFollowUp(session, String(item.payload.followUpId), {
            status: 'completed',
            outcome_notes: String(item.payload.outcomeNotes ?? ''),
          });
        }
      } catch {
        remaining.push(item);
      }
    }
    writeQueue(remaining);
    setQueueCount(remaining.length);
    setSyncing(false);
    if (remaining.length < items.length) {
      onSynced();
    }
  }, [onSynced, session]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void flushQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushQueue]);

  return { isOnline, queueCount, syncing, enqueue, flushQueue };
}
