import { getActiveAccount } from './auth.js';

const API_BASE = '/api';

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const account = getActiveAccount();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (account) headers['Authorization'] = `Bearer ${account.token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

// ── Types ──────────────────────────────────────────────────────────────────────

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
  timelineId: string | null;
  ownerId: string;
  currentEpoch: number;
  processedEpochs: Record<string, number>;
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

export const SESSION_STATUS_COLORS: Record<string, string> = {
  initialized: 'bg-gray-100 text-gray-700',
  processing: 'bg-yellow-100 text-yellow-700',
  idle: 'bg-green-100 text-green-700',
  error: 'bg-red-100 text-red-700',
};

export interface SessionDetail extends Session {
  processingLog: ProcessingLogEntry[];
}

export interface StartSessionResult {
  documentGroupId: string;
  sessions: Session[];
}

// ── API calls ─────────────────────────────────────────────────────────────────

export const api = {
  auth: {
    signup: (email: string, password: string) =>
      apiFetch<{ token: string; user: { id: string; email: string } }>('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    signin: (email: string, password: string) =>
      apiFetch<{ token: string; user: { id: string; email: string } }>('/auth/signin', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
  },
  timelines: {
    list: () => apiFetch<Timeline[]>('/timelines'),
    create: (name: string, description?: string) =>
      apiFetch<Timeline>('/timelines', { method: 'POST', body: JSON.stringify({ name, description }) }),
    get: (id: string) => apiFetch<Timeline>(`/timelines/${id}`),
    update: (id: string, data: { name?: string; description?: string }) =>
      apiFetch<Timeline>(`/timelines/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => apiFetch<void>(`/timelines/${id}`, { method: 'DELETE' }),
  },
  entries: {
    list: (timelineId: string) => apiFetch<TimelineEntry[]>(`/timelines/${timelineId}/entries`),
    sessions: (timelineId: string) => apiFetch<Session[]>(`/timelines/${timelineId}/sessions`),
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
    group: (groupId: string) => apiFetch<Session[]>(`/sessions/group/${groupId}`),
    process: (id: string) =>
      apiFetch<SessionDetail>(`/sessions/${id}/process`, { method: 'POST' }),
  },
};
