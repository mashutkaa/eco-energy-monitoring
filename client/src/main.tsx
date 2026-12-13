import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout } from './components/Layout';
import { EnterprisePage } from './pages/enterprise/EnterprisePage';
import { ResourcesPage } from './pages/ResourcesPage';
import { ConsumptionPage } from './pages/consumption/ConsumptionPage';
import { IndicatorsPage } from './pages/indicators/IndicatorsPage';
import { ChartsPage } from './pages/charts/ChartsPage';
import { ReportPage } from './pages/report/ReportPage';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Navigate to="/consumption" replace />} />
            <Route path="/enterprise" element={<EnterprisePage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/consumption" element={<ConsumptionPage />} />
            <Route path="/indicators" element={<IndicatorsPage />} />
            <Route path="/charts" element={<ChartsPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="*" element={<Navigate to="/consumption" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
