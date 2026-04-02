import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getAccounts, getActiveAccount, switchAccount, addAccount } from '../lib/auth.js';

const API_BASE = '/api';

async function createAccount(email: string, password: string) {
  const res = await fetch(`${API_BASE}/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create account');
  return data as { token: string; user: { id: string; email: string } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [showPanel, setShowPanel] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const accounts = getAccounts();
  const active = getActiveAccount();

  function handleSwitch(id: string) {
    switchAccount(id);
    setShowPanel(false);
    navigate(0); // reload current route to refresh queries
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const result = await createAccount(newEmail, newPassword);
      addAccount({ id: result.user.id, email: result.user.email, token: result.token });
      setNewEmail('');
      setNewPassword('');
      setShowPanel(false);
      navigate(0);
    } catch (err) {
      setCreateError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <Link to="/" className="text-lg font-semibold text-gray-900">Blue Challenge</Link>
            <nav className="flex gap-4 text-sm">
              <Link to="/" className={pathname === '/' ? 'text-blue-600 font-medium' : 'text-gray-500 hover:text-gray-900'}>
                Timelines
              </Link>
              <Link to="/sessions/start" className={pathname === '/sessions/start' ? 'text-blue-600 font-medium' : 'text-gray-500 hover:text-gray-900'}>
                Start Session
              </Link>
            </nav>
          </div>

          {/* Account switcher */}
          <div className="relative">
            <button
              onClick={() => setShowPanel(!showPanel)}
              className="flex items-center gap-2 text-sm border rounded px-3 py-1.5 hover:bg-gray-50"
            >
              <span className="w-2 h-2 rounded-full bg-green-500 inline-block" />
              <span className="text-gray-700 max-w-[160px] truncate">{active?.email ?? 'No account'}</span>
              <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {showPanel && (
              <div className="absolute right-0 top-full mt-1 w-72 bg-white border rounded-lg shadow-lg z-50 p-3 space-y-3">
                {accounts.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">Switch account</p>
                    {accounts.map((acc) => (
                      <button
                        key={acc.id}
                        onClick={() => handleSwitch(acc.id)}
                        className={`w-full text-left px-3 py-2 rounded text-sm flex items-center gap-2 hover:bg-gray-50 ${acc.id === active?.id ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700'}`}
                      >
                        {acc.id === active?.id && <span className="w-1.5 h-1.5 rounded-full bg-blue-600 inline-block" />}
                        <span className="truncate">{acc.email}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="border-t pt-3 space-y-2">
                  <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">Create new account</p>
                  <form onSubmit={handleCreate} className="space-y-2">
                    <input
                      type="email"
                      placeholder="Email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      required
                      className="w-full border rounded px-2 py-1.5 text-sm"
                    />
                    <input
                      type="password"
                      placeholder="Password (min 8 chars)"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      className="w-full border rounded px-2 py-1.5 text-sm"
                    />
                    {createError && <p className="text-red-600 text-xs">{createError}</p>}
                    <button
                      type="submit"
                      disabled={creating}
                      className="w-full px-3 py-1.5 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 disabled:opacity-50"
                    >
                      {creating ? 'Creating…' : 'Create & switch'}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 py-8">{children}</main>
    </div>
  );
}
