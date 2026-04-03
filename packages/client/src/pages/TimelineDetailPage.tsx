import { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, SESSION_STATUS_COLORS } from '../lib/api.js';

const DEFAULT_ENTRY_YAML = `type: MyOS/MyOS Timeline Entry\n`;

export default function TimelineDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [entryYaml, setEntryYaml] = useState(DEFAULT_ENTRY_YAML);
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  const { data: timeline } = useQuery({
    queryKey: ['timeline', id],
    queryFn: () => api.timelines.get(id!),
    enabled: !!id,
  });

  const { data: sessions } = useQuery({
    queryKey: ['timeline-sessions', id],
    queryFn: () => api.entries.sessions(id!),
    enabled: !!id,
    refetchInterval: 3000,
  });

  const { data: entries, isLoading } = useQuery({
    queryKey: ['entries', id],
    queryFn: () => api.entries.list(id!),
    enabled: !!id,
    refetchInterval: 3000,
  });

  const addEntry = useMutation({
    mutationFn: () => api.entries.add(id!, entryYaml),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['entries', id] });
      setEntryYaml(DEFAULT_ENTRY_YAML);
      setShowEntryForm(false);
    },
  });

  const updateTimeline = useMutation({
    mutationFn: () => api.timelines.update(id!, { name: editName.trim(), description: editDescription.trim() || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['timeline', id] });
      qc.invalidateQueries({ queryKey: ['timelines'] });
      setIsEditing(false);
    },
  });

  const deleteTimeline = useMutation({
    mutationFn: () => api.timelines.delete(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['timelines'] });
      navigate('/');
    },
  });

  function startEditing() {
    setEditName(timeline?.name ?? '');
    setEditDescription(timeline?.description ?? '');
    setIsEditing(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/" className="text-sm text-gray-500 hover:text-gray-900">← Timelines</Link>
        <span className="text-gray-300">/</span>
        {isEditing ? (
          <div className="flex items-center gap-2 flex-1">
            <input
              className="text-2xl font-semibold border-b border-blue-400 outline-none bg-transparent"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              autoFocus
            />
            <input
              className="text-sm text-gray-500 border-b border-gray-300 outline-none bg-transparent flex-1"
              placeholder="Description (optional)"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
            <button
              onClick={() => updateTimeline.mutate()}
              disabled={!editName.trim() || updateTimeline.isPending}
              className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {updateTimeline.isPending ? 'Saving…' : 'Save'}
            </button>
            <button
              onClick={() => setIsEditing(false)}
              className="px-3 py-1 text-sm text-gray-600 hover:text-gray-900"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3 flex-1">
            <h1 className="text-2xl font-semibold text-gray-900">{timeline?.name ?? '…'}</h1>
            {timeline && (
              <button onClick={startEditing} className="text-xs text-gray-400 hover:text-gray-600">
                Edit
              </button>
            )}
          </div>
        )}
      </div>

      {timeline && (
        <div className="flex items-center justify-between bg-blue-50 border border-blue-100 rounded-lg px-4 py-3">
          <code className="text-sm text-blue-800">{timeline.id}</code>
          <button
            onClick={() => {
              if (confirm(`Delete "${timeline.name}"? All sessions referencing this timeline will be marked as error.`)) {
                deleteTimeline.mutate();
              }
            }}
            disabled={deleteTimeline.isPending}
            className="text-sm text-red-600 hover:text-red-800 disabled:opacity-50"
          >
            {deleteTimeline.isPending ? 'Deleting…' : 'Delete timeline'}
          </button>
        </div>
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-medium text-gray-800">
          Entries {entries ? `(${entries.length})` : ''}
        </h2>
        <div className="flex gap-2">
          <Link
            to={`/sessions/start?timelineId=${id}`}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-50 text-gray-700"
          >
            Start Session
          </Link>
          <button
            onClick={() => setShowEntryForm(!showEntryForm)}
            className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            + Add Entry
          </button>
        </div>
      </div>

      {showEntryForm && (
        <div className="bg-white border rounded-lg p-4 space-y-3">
          <label className="block text-sm font-medium text-gray-700">Entry YAML</label>
          <textarea
            className="w-full border rounded px-3 py-2 text-sm font-mono h-32 resize-y"
            value={entryYaml}
            onChange={(e) => setEntryYaml(e.target.value)}
            spellCheck={false}
          />
          <div className="flex gap-2">
            <button
              onClick={() => addEntry.mutate()}
              disabled={!entryYaml.trim() || addEntry.isPending}
              className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {addEntry.isPending ? 'Adding…' : 'Add Entry'}
            </button>
            <button
              onClick={() => setShowEntryForm(false)}
              className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900"
            >
              Cancel
            </button>
          </div>
          {addEntry.error && (
            <p className="text-red-600 text-sm">{(addEntry.error as Error).message}</p>
          )}
        </div>
      )}

      {sessions && sessions.length > 0 && (
        <div>
          <h2 className="text-lg font-medium text-gray-800 mb-2">
            Sessions ({sessions.length})
          </h2>
          <div className="space-y-2">
            {sessions.map((s) => (
              <Link
                key={s.id}
                to={`/sessions/${s.id}`}
                className="flex items-center justify-between bg-white border rounded-lg px-4 py-3 hover:border-blue-300 hover:shadow-sm transition-all"
              >
                <div>
                  <span className="text-sm font-medium text-gray-900">
                    Channel: <span className="font-mono text-blue-700">{s.channelName}</span>
                  </span>
                  <p className="text-xs text-gray-400 font-mono mt-0.5">{s.id}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs px-2 py-0.5 rounded font-medium ${SESSION_STATUS_COLORS[s.status] ?? 'bg-gray-100 text-gray-700'}`}>
                    {s.status}
                  </span>
                  <span className="text-xs font-mono text-gray-600">step {s.currentEpoch}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {isLoading && <p className="text-gray-500">Loading…</p>}
      {entries?.length === 0 && <p className="text-gray-500">No entries yet.</p>}

      <div className="space-y-2">
        {entries?.map((entry) => (
          <div key={entry.id} className="bg-white border rounded-lg px-4 py-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                seq #{entry.sequenceNumber}
              </span>
              <span className="text-xs text-gray-400">
                {new Date(entry.createdAt).toLocaleTimeString()}
              </span>
            </div>
            <pre className="text-xs text-gray-600 overflow-auto max-h-24 bg-gray-50 rounded p-2">
              {JSON.stringify(entry.entryData, null, 2)}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}
