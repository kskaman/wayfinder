import { Navigate, Route, Routes } from 'react-router';
import { AppLayout } from './components/layout/AppLayout';
import { SessionGate } from './components/layout/SessionGate';
import { MapStage } from './components/map/MapStage';
import { DrivePage } from './pages/DrivePage';
import { HistoryPage } from './pages/HistoryPage';
import { PlanPage } from './pages/PlanPage';

export const App = () => (
  <SessionGate>
    <MapStage>
      <Routes>
        <Route path="trips/:tripId/drive" element={<DrivePage />} />
        <Route element={<AppLayout />}>
          <Route index element={<PlanPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </MapStage>
  </SessionGate>
);
