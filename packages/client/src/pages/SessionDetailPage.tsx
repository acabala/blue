import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { useSessionUpdates } from '../lib/socket.js';

const STATUS_COLORS: Record<string, string> = {
  initialized: 'bg-gray-100 text-gray-700',
  processing: 'bg-yellow-100 text-yellow-700',
  idle: 'bg-green-100 text-green-700',
  error: 'bg-red-100 text-red-700',
};

export default function SessionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const { data: session, isLoading, error } = useQuery({
    queryKey: ['session', id],
    queryFn: () => api.sessions.get(id!),
    enabled: !!id,
    // No refetchInterval — WebSocket handles live updates
  });

  // Subscribe to real-time updates for this session's document group
  useSessionUpdates(session?.documentGroupId);

  const process = useMutation({
    mutationFn: () => api.sessions.process(id!),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['session', id] }),
  });

  if (isLoading) return <p className="text-gray-500">Loading…</p>;
  if (error) return <p className="text-red-600">Error: {(error as Error).message}</p>;
  if (!session) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link to={`/sessions/group/${session.documentGroupId}`} className="text-sm text-gray-500 hover:text-gray-900">← Group</Link>
        <span className="text-gray-300">/</span>
        <h1 className="text-2xl font-semibold text-gray-900">Session</h1>
      </div>

      {/* Session header */}
      <div className="bg-white border rounded-lg p-4 space-y-3">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">Channel:</span>
              <code className="text-sm text-blue-700">{session.channelName}</code>
            </div>
            {session.timelineId && (
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-gray-700">Timeline:</span>
                <Link
                  to={`/timelines/${session.timelineId}`}
                  className="text-sm font-mono text-blue-600 hover:underline"
                >
                  {session.timelineId.slice(0, 8)}…
                </Link>
              </div>
            )}
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">Group:</span>
              <Link to={`/sessions/group/${session.documentGroupId}`} className="text-xs text-blue-500 hover:underline font-mono">
                {session.documentGroupId}
              </Link>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className={`text-xs px-2 py-0.5 rounded font-medium ${STATUS_COLORS[session.status] ?? 'bg-gray-100 text-gray-700'}`}>
              {session.status}
            </span>
            <span className="text-sm font-mono text-gray-700">step {session.currentEpoch}</span>
            <button
              onClick={() => process.mutate()}
              disabled={process.isPending}
              className="px-3 py-1.5 text-xs border rounded hover:bg-gray-50 disabled:opacity-50"
            >
              {process.isPending ? 'Processing…' : 'Process'}
            </button>
          </div>
        </div>

        {session.errorMessage && (
          <p className="text-sm text-red-600 bg-red-50 rounded px-3 py-2">{session.errorMessage}</p>
        )}
      </div>

      {/* Current state */}
      <div>
        <h2 className="text-lg font-medium text-gray-800 mb-2">Current State</h2>
        <pre className="bg-gray-900 text-green-400 rounded-lg p-4 text-xs overflow-auto max-h-72">
          {JSON.stringify(session.currentState, null, 2)}
        </pre>
      </div>

      {/* Processing history */}
      <div>
        <h2 className="text-lg font-medium text-gray-800 mb-3">
          Processing History ({session.processingLog.length} entries)
        </h2>

        <div className="space-y-3">
          {session.processingLog.map((log) => (
            <details key={log.id} className="bg-white border rounded-lg group">
              <summary className="flex items-center justify-between px-4 py-3 cursor-pointer list-none hover:bg-gray-50">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                    step {log.epoch}
                  </span>
                  {log.epoch === 0 ? (
                    <span className="text-sm text-gray-500 italic">initialization</span>
                  ) : (
                    <span className="text-sm font-mono text-gray-600 text-xs">{log.entryId}</span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {log.triggeredEvents && log.triggeredEvents.length > 0 && (
                    <span className="text-xs text-orange-600 bg-orange-50 px-2 py-0.5 rounded">
                      {log.triggeredEvents.length} event{log.triggeredEvents.length !== 1 ? 's' : ''}
                    </span>
                  )}
                  <span className="text-xs text-gray-400">
                    {new Date(log.processedAt).toLocaleTimeString()}
                  </span>
                  <svg className="w-4 h-4 text-gray-400 group-open:rotate-180 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </summary>

              <div className="px-4 pb-4 pt-2 border-t space-y-3">
                <div>
                  <p className="text-xs font-medium text-gray-500 mb-1">State before</p>
                  <pre className="bg-gray-50 rounded p-2 text-xs overflow-auto max-h-40">
                    {JSON.stringify(log.stateBefore, null, 2)}
                  </pre>
                </div>
                <div>
                  <p className="text-xs font-medium text-gray-500 mb-1">State after</p>
                  <pre className="bg-gray-50 rounded p-2 text-xs overflow-auto max-h-40">
                    {JSON.stringify(log.stateAfter, null, 2)}
                  </pre>
                </div>
                {log.triggeredEvents && log.triggeredEvents.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-gray-500 mb-1">Triggered events</p>
                    <pre className="bg-yellow-50 rounded p-2 text-xs overflow-auto max-h-40">
                      {JSON.stringify(log.triggeredEvents, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
