import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout.js';
import TimelinesPage from './pages/TimelinesPage.js';
import TimelineDetailPage from './pages/TimelineDetailPage.js';
import SessionStarterPage from './pages/SessionStarterPage.js';
import SessionDetailPage from './pages/SessionDetailPage.js';

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<TimelinesPage />} />
        <Route path="/timelines/:id" element={<TimelineDetailPage />} />
        <Route path="/sessions/start" element={<SessionStarterPage />} />
        <Route path="/sessions/:id" element={<SessionDetailPage />} />
      </Routes>
    </Layout>
  );
}
