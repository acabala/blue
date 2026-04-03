import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addAccount } from '../lib/auth.js';
import { api } from '../lib/api.js';

export default function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await (mode === 'signin'
        ? api.auth.signin(email, password)
        : api.auth.signup(email, password));
      addAccount({ id: result.user.id, email: result.user.email, token: result.token });
      navigate('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="bg-white border rounded-lg p-8 w-full max-w-sm space-y-6">
        <h1 className="text-2xl font-semibold text-gray-900">Blue Challenge</h1>

        <div className="flex gap-2 text-sm">
          <button
            onClick={() => setMode('signin')}
            className={`px-3 py-1 rounded ${mode === 'signin' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:text-gray-900'}`}
          >
            Sign in
          </button>
          <button
            onClick={() => setMode('signup')}
            className={`px-3 py-1 rounded ${mode === 'signup' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:text-gray-900'}`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full border rounded px-3 py-2 text-sm"
          />
          <input
            type="password"
            placeholder="Password (min 8 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="w-full border rounded px-3 py-2 text-sm"
          />
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm"
          >
            {loading ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>
      </div>
    </div>
  );
}
