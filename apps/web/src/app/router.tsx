import React, { Suspense, lazy } from 'react';
import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom';
import { AuthGate } from '@/core/auth';
import { AppShell } from '@/core/shell';
import { GlobalFilterProvider, RightPanelProvider } from '@/core/workspace';
import { Skeleton } from '@/shared/ui';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SetupAdminPage } from './pages/SetupAdminPage';
import { usePageMeta } from './usePageMeta';

const OverviewView = lazy(() =>
  import('@/features/overview').then((m) => ({ default: m.OverviewView })),
);
const ChannelRoutePage = lazy(() => import('./pages/ChannelRoutePage'));
const CampaignRoutePage = lazy(() => import('./pages/CampaignRoutePage'));
const AdPerformanceRoutePage = lazy(() => import('./pages/AdPerformanceRoutePage'));
const CrossChannelView = lazy(() =>
  import('@/features/intelligence').then((m) => ({ default: m.CrossChannelView })),
);
const WebsiteIntelligenceView = lazy(() =>
  import('@/features/intelligence').then((m) => ({ default: m.WebsiteIntelligenceView })),
);
const ApprovalsInboxView = lazy(() =>
  import('@/features/approvals').then((m) => ({ default: m.ApprovalsInboxView })),
);
const DraftRoutePage = lazy(() => import('./pages/DraftRoutePage'));
const BuilderHomeView = lazy(() =>
  import('@/features/builder').then((m) => ({ default: m.BuilderHomeView })),
);
const BuilderWizardRoutePage = lazy(() => import('./pages/BuilderWizardRoutePage'));
const AlertsInboxView = lazy(() =>
  import('@/features/alerts').then((m) => ({ default: m.AlertsInboxView })),
);
const ConnectionsView = lazy(() =>
  import('@/features/ops').then((m) => ({ default: m.ConnectionsView })),
);
const SyncView = lazy(() =>
  import('@/features/ops').then((m) => ({ default: m.SyncView })),
);
const AuditLogView = lazy(() =>
  import('@/features/ops').then((m) => ({ default: m.AuditLogView })),
);
const SettingsView = lazy(() =>
  import('@/features/ops').then((m) => ({ default: m.SettingsView })),
);

function RouteSkeleton(): React.ReactElement {
  return (
    <div className="space-y-6">
      <Skeleton className="h-12 w-72" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
      <Skeleton className="h-80 w-full" />
    </div>
  );
}

function WorkspaceShell(): React.ReactElement {
  usePageMeta({
    title: 'AdPilot — Marketing Operations & Analytics',
    robots: 'noindex, nofollow',
  });
  return (
    <AuthGate>
      <GlobalFilterProvider>
        <RightPanelProvider>
          <AppShell>
            <Suspense fallback={<RouteSkeleton />}>
              <Outlet />
            </Suspense>
          </AppShell>
        </RightPanelProvider>
      </GlobalFilterProvider>
    </AuthGate>
  );
}

export const router = createBrowserRouter([
  { path: '/', element: <LandingPage /> },
  { path: '/login', element: <LoginPage /> },
  { path: '/setup', element: <SetupAdminPage /> },
  {
    element: <WorkspaceShell />,
    children: [
      { path: '/dashboard', element: <OverviewView /> },
      { path: 'channels/:platform', element: <ChannelRoutePage /> },
      { path: 'google', element: <Navigate to="/channels/google" replace /> },
      { path: 'meta', element: <Navigate to="/channels/meta" replace /> },
      { path: 'campaigns/:id', element: <CampaignRoutePage /> },
      { path: 'analytics/ads/:id', element: <AdPerformanceRoutePage type="AD" /> },
      { path: 'analytics/ad-groups/:id', element: <AdPerformanceRoutePage type="AD_GROUP" /> },
      { path: 'cross-channel', element: <CrossChannelView /> },
      { path: 'approvals', element: <ApprovalsInboxView /> },
      { path: 'approvals/drafts/:id', element: <DraftRoutePage /> },
      { path: 'builder', element: <BuilderHomeView /> },
      { path: 'builder/new', element: <BuilderWizardRoutePage /> },
      { path: 'builder/:id/edit', element: <BuilderWizardRoutePage /> },
      { path: 'intelligence/alerts', element: <AlertsInboxView /> },
      { path: 'intelligence/website', element: <WebsiteIntelligenceView /> },
      { path: 'ops/connections', element: <ConnectionsView /> },
      { path: 'ops/sync', element: <SyncView /> },
      { path: 'ops/audit', element: <AuditLogView /> },
      { path: 'ops/settings', element: <SettingsView /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
