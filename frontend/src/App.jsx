import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import DashboardPage from './pages/DashboardPage';
import SettingsPage from './pages/SettingsPage';
import NotFoundPage from './pages/NotFoundPage';
import RepoManagerPage from './pages/RepoManagerPage';
import PullListPage from './pages/PullListPage';
import PullDetailPage from './pages/PullDetailPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="repos" element={<RepoManagerPage />} />
        <Route path="repos/:id/pulls" element={<PullListPage />} />
        <Route path="repos/:id/pulls/:num" element={<PullDetailPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
