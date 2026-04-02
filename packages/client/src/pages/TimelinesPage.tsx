import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';

export default function TimelinesPage() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [showForm, setShowForm] = useState(false);

  const { data: timelines, isLoading, error } = useQuery({
    queryKey: ['timelines'],
    queryFn: api.timelines.list,
  });

  const create = useMutation({
    mutationFn: () => api.timelines.create(name.trim(), description.trim() || undefined),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['timelines'] });
      setName('');
      setDescription('');
      setShowForm(false);
    },
  });

  if (isLoading) return <p className="text-gray-500">Loading…</p>;
  if (error) return <p className="text-red-600">Error: {(error as Error).message}</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-gray-900">Timelines</h1>
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          + New Timeline
        </button>
      </div>

      {showForm && (
        <div className="bg-white border rounded-lg p-4 space-y-3">
          <input
            className="w-full border rounded px-3 py-2 text-sm"
            placeholder="Timeline name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="w-full border rounded px-3 py-2 text-sm"
            placeholder="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              onClick={() => create.mutate()}
              disabled={!name.trim() || create.isPending}
              className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {create.isPending ? 'Creating…' : 'Create'}
            </button>
            <button
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900"
            >
              Cancel
            </button>
          </div>
          {create.error && (
            <p className="text-red-600 text-sm">{(create.error as Error).message}</p>
          )}
        </div>
      )}

      {timelines?.length === 0 && (
        <p className="text-gray-500">No timelines yet. Create one to get started.</p>
      )}

      <div className="space-y-2">
        {timelines?.map((t) => (
          <Link
            key={t.id}
            to={`/timelines/${t.id}`}
            className="block bg-white border rounded-lg px-4 py-3 hover:border-blue-300 hover:shadow-sm transition-all"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-gray-900">{t.name}</p>
                {t.description && (
                  <p className="text-sm text-gray-500 mt-0.5">{t.description}</p>
                )}
              </div>
              <p className="text-xs text-gray-400 font-mono">{t.id.slice(0, 8)}…</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
