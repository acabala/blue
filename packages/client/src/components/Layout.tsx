import { Link, useLocation } from 'react-router-dom';

export default function Layout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-6">
          <Link to="/" className="text-lg font-semibold text-gray-900">
            Blue Challenge
          </Link>
          <nav className="flex gap-4 text-sm">
            <Link
              to="/"
              className={pathname === '/' ? 'text-blue-600 font-medium' : 'text-gray-500 hover:text-gray-900'}
            >
              Timelines
            </Link>
            <Link
              to="/sessions/start"
              className={pathname === '/sessions/start' ? 'text-blue-600 font-medium' : 'text-gray-500 hover:text-gray-900'}
            >
              Start Session
            </Link>
          </nav>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 py-8">{children}</main>
    </div>
  );
}
