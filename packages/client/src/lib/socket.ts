import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import type { Session, ProcessingLogEntry } from './api.js';

let socket: Socket | null = null;

function getSocket(): Socket {
  if (!socket) {
    socket = io({ path: '/socket.io', autoConnect: true });
  }
  return socket;
}

interface SessionUpdatedPayload {
  sessionId: string;
  status: string;
  step: number;
  currentState: Record<string, unknown>;
}

interface SessionLogEntryPayload {
  sessionId: string;
  epoch: number;
  entryId: string | null;
  stateBefore: Record<string, unknown>;
  stateAfter: Record<string, unknown>;
  triggeredEvents: Record<string, unknown>[] | null;
}

/**
 * Subscribes to real-time updates for a document group.
 * On session:updated — patches the session in TanStack Query cache.
 * On session:log-entry — appends the log entry to the session's processingLog.
 */
export function useSessionUpdates(documentGroupId: string | undefined): void {
  const qc = useQueryClient();

  useEffect(() => {
    if (!documentGroupId) return;

    const s = getSocket();
    s.emit('subscribe:group', { documentGroupId });

    function onSessionUpdated(payload: SessionUpdatedPayload) {
      qc.setQueriesData<Session | Session[]>(
        { predicate: (query) => query.queryKey.includes(payload.sessionId) || query.queryKey.includes(documentGroupId) },
        (old) => {
          if (!old) return old;
          const status = payload.status as Session['status'];
          if (Array.isArray(old)) {
            return old.map((s) =>
              s.id === payload.sessionId
                ? { ...s, status, currentEpoch: payload.step, currentState: payload.currentState }
                : s,
            );
          }
          if ((old as Session).id === payload.sessionId) {
            return { ...old, status, currentEpoch: payload.step, currentState: payload.currentState };
          }
          return old;
        },
      );
    }

    function onLogEntry(payload: SessionLogEntryPayload) {
      qc.setQueriesData<{ processingLog: ProcessingLogEntry[] } & Session>(
        { queryKey: ['session', payload.sessionId] },
        (old) => {
          if (!old) return old;
          const newEntry: ProcessingLogEntry = {
            id: `ws-${payload.epoch}`,
            sessionId: payload.sessionId,
            epoch: payload.epoch,
            entryId: payload.entryId,
            stateBefore: payload.stateBefore,
            stateAfter: payload.stateAfter,
            triggeredEvents: payload.triggeredEvents,
            processedAt: new Date().toISOString(),
          };
          // Avoid duplicates if HTTP and WS both deliver the entry
          const already = old.processingLog.some((e) => e.epoch === payload.epoch);
          if (already) return old;
          return { ...old, processingLog: [...old.processingLog, newEntry] };
        },
      );
    }

    s.on('session:updated', onSessionUpdated);
    s.on('session:log-entry', onLogEntry);

    return () => {
      s.emit('unsubscribe:group', { documentGroupId });
      s.off('session:updated', onSessionUpdated);
      s.off('session:log-entry', onLogEntry);
    };
  }, [documentGroupId, qc]);
}
