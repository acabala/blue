const API_BASE = '/api';

// Since auth is stubbed, we send X-User-Id with a fixed dev user.
// The server falls back to this same ID if the header is missing.
const DEV_USER_ID = '00000000-0000-0000-0000-000000000001';

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': DEV_USER_ID,
      ...options.headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

// ── Types ────────────────────────────────────────────────────────────────────

export interface Timeline {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TimelineEntry {
  id: string;
  timelineId: string;
  sequenceNumber: number;
  entryData: Record<string, unknown>;
  createdAt: string;
}

export interface Session {
  id: string;
  documentGroupId: string;
  channelName: string;
  timelineId: string;
  ownerId: string;
  currentEpoch: number;
  status: 'initialized' | 'processing' | 'idle' | 'error';
  currentState: Record<string, unknown>;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessingLogEntry {
  id: string;
  sessionId: string;
  epoch: number;
  entryId: string | null;
  stateBefore: Record<string, unknown>;
  stateAfter: Record<string, unknown>;
  triggeredEvents: Record<string, unknown>[] | null;
  processedAt: string;
}

export interface SessionDetail extends Session {
  processingLog: ProcessingLogEntry[];
}

export interface StartSessionResult {
  documentGroupId: string;
  sessions: Session[];
}

// ── API calls ────────────────────────────────────────────────────────────────

export const api = {
  timelines: {
    list: () => apiFetch<Timeline[]>('/timelines'),
    create: (name: string, description?: string) =>
      apiFetch<Timeline>('/timelines', {
        method: 'POST',
        body: JSON.stringify({ name, description }),
      }),
    get: (id: string) => apiFetch<Timeline>(`/timelines/${id}`),
  },

  entries: {
    list: (timelineId: string) =>
      apiFetch<TimelineEntry[]>(`/timelines/${timelineId}/entries`),
    sessions: (timelineId: string) =>
      apiFetch<Session[]>(`/timelines/${timelineId}/sessions`),
    add: (timelineId: string, entryYaml: string) =>
      apiFetch<TimelineEntry>(`/timelines/${timelineId}/entries`, {
        method: 'POST',
        body: JSON.stringify({ entryYaml }),
      }),
  },

  sessions: {
    start: (documentYaml: string) =>
      apiFetch<StartSessionResult>('/sessions/start', {
        method: 'POST',
        body: JSON.stringify({ documentYaml }),
      }),
    get: (id: string) => apiFetch<SessionDetail>(`/sessions/${id}`),
    process: (id: string) =>
      apiFetch<SessionDetail>(`/sessions/${id}/process`, { method: 'POST' }),
  },
};
