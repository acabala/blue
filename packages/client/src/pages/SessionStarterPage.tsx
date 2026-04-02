import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { api, type StartSessionResult } from '../lib/api.js';

function buildDefaultYaml(timelineId?: string): string {
  const tid = timelineId ?? '<paste-timeline-id-here>';
  return `type: MyOS/Document Session Bootstrap
contracts:
  ownerChannel:
    type: MyOS/MyOS Timeline Channel
    timelineId: "${tid}"
`;
}

export default function SessionStarterPage() {
  const [searchParams] = useSearchParams();
  const prefilledId = searchParams.get('timelineId') ?? undefined;

  const [yaml, setYaml] = useState(buildDefaultYaml(prefilledId));
  const [result, setResult] = useState<StartSessionResult | null>(null);

  const start = useMutation({
    mutationFn: () => api.sessions.start(yaml),
    onSuccess: (data) => setResult(data),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/" className="text-sm text-gray-500 hover:text-gray-900">← Timelines</Link>
        <span className="text-gray-300">/</span>
        <h1 className="text-2xl font-semibold text-gray-900">Start Session</h1>
      </div>

      <p className="text-sm text-gray-600">
        Paste a Blue Document YAML below. The document must have at least one{' '}
        <code className="bg-gray-100 px-1 rounded text-xs">MyOS/MyOS Timeline Channel</code>{' '}
        contract referencing an existing timeline. One session is created per channel.
      </p>

      <div className="space-y-3">
        <label className="block text-sm font-medium text-gray-700">Document YAML</label>
        <textarea
          className="w-full border rounded px-3 py-2 text-sm font-mono h-52 resize-y"
          value={yaml}
          onChange={(e) => setYaml(e.target.value)}
          spellCheck={false}
        />
        <button
          onClick={() => start.mutate()}
          disabled={!yaml.trim() || start.isPending}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm"
        >
          {start.isPending ? 'Starting…' : 'Start Sessions'}
        </button>
        {start.error && (
          <p className="text-red-600 text-sm">{(start.error as Error).message}</p>
        )}
      </div>

      {result && (
        <div className="space-y-4">
          <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 text-sm">
            <p className="font-medium text-green-800">
              {result.sessions.length} session{result.sessions.length !== 1 ? 's' : ''} created
            </p>
            <p className="text-green-700 font-mono text-xs mt-1">
              group: {result.documentGroupId}
            </p>
          </div>
          <Link
            to={`/sessions/group/${result.documentGroupId}`}
            className="inline-block px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
          >
            View all sessions →
          </Link>
          <div className="space-y-2">
            {result.sessions.map((s) => (
              <Link
                key={s.id}
                to={`/sessions/${s.id}`}
                className="block bg-white border rounded-lg px-4 py-3 hover:border-blue-300 hover:shadow-sm transition-all"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-gray-900">
                      Channel: <span className="font-mono text-blue-700">{s.channelName}</span>
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5 font-mono">{s.id}</p>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                    step {s.currentEpoch}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
