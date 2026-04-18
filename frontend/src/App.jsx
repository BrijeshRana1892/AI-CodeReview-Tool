import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import PageStub from './components/PageStub';
import RepoManagerPage from './pages/RepoManagerPage';
import PullListPage from './pages/PullListPage';
import PullDetailPage from './pages/PullDetailPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<PageStub title="Dashboard" phase="Phase 4" />} />
        <Route path="repos" element={<RepoManagerPage />} />
        <Route path="repos/:id/pulls" element={<PullListPage />} />
        <Route path="repos/:id/pulls/:num" element={<PullDetailPage />} />
        <Route
          path="settings"
          element={<PageStub title="Settings" phase="Phase 4" />}
        />
        <Route
          path="*"
          element={<PageStub title="Not found" phase="Phase 1" />}
        />
      </Route>
    </Routes>
  );
}
