import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { getActiveAccount } from '../lib/auth.js';
import { useSessionUpdates } from '../lib/socket.js';

const STATUS_COLORS: Record<string, string> = {
  initialized: 'bg-gray-100 text-gray-700',
  processing: 'bg-yellow-100 text-yellow-700',
  idle: 'bg-green-100 text-green-700',
  error: 'bg-red-100 text-red-700',
};

export default function SessionGroupPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const active = getActiveAccount();

  const { data: sessions, isLoading, error } = useQuery({
    queryKey: ['sessions', 'group', groupId],
    queryFn: () => api.sessions.group(groupId!),
    enabled: !!groupId,
  });

  useSessionUpdates(groupId);

  if (isLoading) return <p className="text-gray-500">Loading…</p>;
  if (error) return <p className="text-red-600">Error: {(error as Error).message}</p>;
  if (!sessions) return null;

  const allConverged =
    sessions.length > 1 &&
    sessions.every((s) => s.status === 'idle') &&
    sessions.every((s) => s.currentEpoch === sessions[0].currentEpoch);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/" className="text-sm text-gray-500 hover:text-gray-900">← Timelines</Link>
        <span className="text-gray-300">/</span>
        <h1 className="text-2xl font-semibold text-gray-900">Document Group</h1>
      </div>

      <div className="bg-white border rounded-lg px-4 py-2 flex items-center justify-between">
        <code className="text-xs text-gray-500">{groupId}</code>
        {allConverged && (
          <span className="text-xs font-medium text-green-700 bg-green-50 px-2 py-0.5 rounded">
            ✓ All sessions converged at step {sessions[0].currentEpoch}
          </span>
        )}
      </div>

      <div className="space-y-2">
        {sessions.map((session) => (
          <Link
            key={session.id}
            to={`/sessions/${session.id}`}
            className="block bg-white border rounded-lg px-4 py-3 hover:border-blue-300 hover:shadow-sm transition-all"
          >
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <code className="text-sm font-medium text-blue-700">{session.channelName}</code>
                  {session.ownerId === active?.id && (
                    <span className="text-xs bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded">you</span>
                  )}
                </div>
                <p className="text-xs text-gray-400 font-mono">{session.ownerId.slice(0, 8)}…</p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`text-xs px-2 py-0.5 rounded font-medium ${STATUS_COLORS[session.status] ?? 'bg-gray-100 text-gray-700'}`}>
                  {session.status}
                </span>
                <span className="text-sm font-mono text-gray-700">step {session.currentEpoch}</span>
              </div>
            </div>
            {session.errorMessage && (
              <p className="text-xs text-red-600 mt-1">{session.errorMessage}</p>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
