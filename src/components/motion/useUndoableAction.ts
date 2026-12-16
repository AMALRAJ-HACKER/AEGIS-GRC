import { useCallback, useEffect, useRef, useState } from 'react';
import { DURATION_MS } from '@/lib/motion';

export interface PendingUndoEntry<T> {
  id: string;
  item: T;
  index: number;
  label: string;
  expiresAt: number;
}

interface InternalEntry<T> extends PendingUndoEntry<T> {
  timerId: number;
  onCommit: (item: T) => Promise<void> | void;
  committed: boolean;
}

/**
 * Manages reversible actions with deferred commit safety:
 * - Item is hidden optimistically; commit + audit logging run ONLY after the 6s undo window.
 * - Pending commits flush automatically on unmount/navigation or tab hide/unload.
 */
export function useUndoableAction<T>() {
  const entriesRef = useRef<Map<string, InternalEntry<T>>>(new Map());
  const [active, setActive] = useState<PendingUndoEntry<T> | null>(null);

  const syncTopToast = useCallback(() => {
    const remaining = Array.from(entriesRef.current.values()).filter((e) => !e.committed);
    if (!remaining.length) {
      setActive(null);
      return;
    }
    const latest = remaining[remaining.length - 1];
    setActive({
      id: latest.id,
      item: latest.item,
      index: latest.index,
      label: latest.label,
      expiresAt: latest.expiresAt,
    });
  }, []);

  const commitEntry = useCallback(
    async (id: string) => {
      const entry = entriesRef.current.get(id);
      if (!entry || entry.committed) return;
      entry.committed = true;
      window.clearTimeout(entry.timerId);
      entriesRef.current.delete(id);
      syncTopToast();
      try {
        await entry.onCommit(entry.item);
      } catch (err) {
        console.warn('[AEGIS] Deferred undo commit failed:', (err as any)?.message ?? err);
      }
    },
    [syncTopToast],
  );

  const flushAll = useCallback(() => {
    for (const id of Array.from(entriesRef.current.keys())) {
      void commitEntry(id);
    }
  }, [commitEntry]);

  const scheduleAction = useCallback(
    (params: {
      id: string;
      item: T;
      index: number;
      label: string;
      windowMs?: number;
      onCommit: (item: T) => Promise<void> | void;
    }) => {
      const existing = entriesRef.current.get(params.id);
      if (existing) {
        window.clearTimeout(existing.timerId);
      }
      const windowMs = params.windowMs ?? DURATION_MS.undoWindow;
      const timerId = window.setTimeout(() => {
        void commitEntry(params.id);
      }, windowMs);

      entriesRef.current.set(params.id, {
        id: params.id,
        item: params.item,
        index: params.index,
        label: params.label,
        expiresAt: Date.now() + windowMs,
        timerId,
        onCommit: params.onCommit,
        committed: false,
      });
      syncTopToast();
    },
    [commitEntry, syncTopToast],
  );

  const undo = useCallback(
    (id?: string): T | null => {
      const targetId = id ?? active?.id;
      if (!targetId) return null;
      const entry = entriesRef.current.get(targetId);
      if (!entry || entry.committed) return null;
      window.clearTimeout(entry.timerId);
      entriesRef.current.delete(targetId);
      syncTopToast();
      return entry.item;
    },
    [active?.id, syncTopToast],
  );

  // Flush pending commits if the tab hides or unloads, or when component unmounts
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushAll();
    };
    const onPageHide = () => flushAll();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      flushAll();
    };
  }, [flushAll]);

  return {
    activeToast: active,
    scheduleAction,
    undo,
    flushAll,
  };
}
