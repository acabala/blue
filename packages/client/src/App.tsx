import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout.js';
import LoginPage from './pages/LoginPage.js';
import TimelinesPage from './pages/TimelinesPage.js';
import TimelineDetailPage from './pages/TimelineDetailPage.js';
import SessionStarterPage from './pages/SessionStarterPage.js';
import SessionDetailPage from './pages/SessionDetailPage.js';
import SessionGroupPage from './pages/SessionGroupPage.js';
import { getActiveAccount } from './lib/auth.js';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const account = getActiveAccount();
  if (!account) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/*"
        element={
          <RequireAuth>
            <Layout>
              <Routes>
                <Route path="/" element={<TimelinesPage />} />
                <Route path="/timelines/:id" element={<TimelineDetailPage />} />
                <Route path="/sessions/start" element={<SessionStarterPage />} />
                <Route path="/sessions/group/:groupId" element={<SessionGroupPage />} />
                <Route path="/sessions/:id" element={<SessionDetailPage />} />
              </Routes>
            </Layout>
          </RequireAuth>
        }
      />
    </Routes>
  );
}
