import { useTranslation } from 'react-i18next';
import { Skeleton } from '@mantine/core';
import { lazy, type ReactNode, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';

import { useLiveEvents } from './api/events';
import { PAGE_ROLES } from './auth/access';
import { RequireAuth } from './auth/RequireAuth';
import { SessionWatcher } from './auth/SessionWatcher';
import { CriticalAlerts } from './components/CriticalAlerts';
import { Layout } from './components/Layout';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { isPhone, phoneAllows } from './lib/device';
import { LoginPage } from './pages/LoginPage';
import { SentPage } from './pages/SentPage';
import { UploadPage } from './pages/UploadPage';
import { UploadViewPage } from './pages/UploadViewPage';
import { WorklistPage } from './pages/WorklistPage';

const StudyPage = lazy(() => import('./pages/StudyPage').then((m) => ({ default: m.StudyPage })));
const StatsPage = lazy(() => import('./pages/StatsPage').then((m) => ({ default: m.StatsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const ConnectPage = lazy(() => import('./pages/ConnectPage').then((m) => ({ default: m.ConnectPage })));
const MobilePage = lazy(() => import('./pages/MobilePage').then((m) => ({ default: m.MobilePage })));

function Lazy({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Suspense
      fallback={
        <div
          style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 14 }}
          aria-busy="true"
          aria-label={t('loadingPage')}
        >
          <Skeleton height={28} width={260} />
          <Skeleton height={120} />
          <Skeleton height={280} />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <div style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h1 style={{ margin: 0, fontSize: 20 }}>{t('notFound.title')}</h1>
      <a href="/">{t('notFound.toWorklist')}</a>
    </div>
  );
}

function SignedIn() {
  const live = useLiveEvents();
  return (
    <>
      <SessionWatcher />
      <CriticalAlerts />
      <Routes>
        <Route
          path="/"
          element={
            <Layout>
              <WorklistPage live={live} />
            </Layout>
          }
        />
        <Route
          path="/studies/:id"
          element={
            <RequireAuth roles={PAGE_ROLES.study}>
              <Layout flush>
                <Lazy>
                  <StudyPage />
                </Lazy>
              </Layout>
            </RequireAuth>
          }
        />
        <Route
          path="/upload"
          element={
            <RequireAuth roles={PAGE_ROLES.upload}>
              <Layout>
                <UploadPage />
              </Layout>
            </RequireAuth>
          }
        />
        <Route
          path="/uploads"
          element={
            <RequireAuth roles={PAGE_ROLES.upload}>
              <Layout>
                <SentPage />
              </Layout>
            </RequireAuth>
          }
        />
        <Route
          path="/uploads/:id"
          element={
            <RequireAuth roles={PAGE_ROLES.upload}>
              <Layout>
                <UploadViewPage />
              </Layout>
            </RequireAuth>
          }
        />
        <Route
          path="/m"
          element={
            <RequireAuth roles={PAGE_ROLES.mobile}>
              <Lazy>
                <MobilePage />
              </Lazy>
            </RequireAuth>
          }
        />
        <Route
          path="/stats"
          element={
            <RequireAuth roles={PAGE_ROLES.stats}>
              <Layout>
                <Lazy>
                  <StatsPage />
                </Lazy>
              </Layout>
            </RequireAuth>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireAuth roles={PAGE_ROLES.admin}>
              <Layout>
                <Lazy>
                  <AdminPage />
                </Lazy>
              </Layout>
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

export function AppRoutes() {
  const { pathname } = useLocation();
  if (isPhone() && !phoneAllows(pathname)) return <Navigate to="/m" replace />;
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/m/connect"
        element={
          <Lazy>
            <ConnectPage />
          </Lazy>
        }
      />
      <Route
        path="/change-password"
        element={
          <RequireAuth allowPendingPassword>
            <SessionWatcher />
            <ChangePasswordPage />
          </RequireAuth>
        }
      />
      <Route
        path="/*"
        element={
          <RequireAuth>
            <SignedIn />
          </RequireAuth>
        }
      />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
