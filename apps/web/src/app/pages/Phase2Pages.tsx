import React from 'react';
import { PhasePlaceholderView } from '@/shared/patterns';

export function ApprovalsPlaceholderPage(): React.ReactElement {
  return (
    <PhasePlaceholderView
      title="Approvals Inbox"
      description="Unified review queue for human campaign drafts and future AI agent action proposals."
      capabilities={[
        'Review Validate -> Guardrail -> Approve / Reject -> Publish (PAUSED) -> Activate pipeline',
        'Inspect AI recommendations alongside human drafts with before/after diffs',
        'One-click conversion of recommendations into validated drafts',
      ]}
      endpoints={[
        'GET /drafts',
        'POST /drafts/:id/validate',
        'POST /drafts/:id/approve',
        'POST /drafts/:id/publish',
        'GET /ai/recommendations',
      ]}
    />
  );
}

export function BuilderPlaceholderPage(): React.ReactElement {
  return (
    <PhasePlaceholderView
      title="Ad Builder"
      description="Create and validate PAUSED-first Google Search and Meta Ads campaigns with live previews."
      capabilities={[
        'Multi-step wizard with platform-specific targeting, schedules, and creatives',
        'Live Google SERP RSA preview and Meta Feed ad preview',
        'Autosaved versioned drafts with optimistic concurrency checks',
      ]}
      endpoints={['POST /drafts', 'PATCH /drafts/:id', 'GET /creatives', 'POST /creatives']}
    />
  );
}

export function AlertsPlaceholderPage(): React.ReactElement {
  return (
    <PhasePlaceholderView
      title="Operational Alerts"
      description="Track anomalies, spend pacing warnings, disapproved ads, and creative fatigue."
      capabilities={[
        'Filter by severity (INFO / WARNING / CRITICAL) and status (OPEN / ACKNOWLEDGED / RESOLVED)',
        'Acknowledge and resolve alerts inline with immediate feedback',
        'Jump straight to affected campaigns or creatives',
      ]}
      endpoints={['GET /alerts', 'PATCH /alerts/:id']}
    />
  );
}

export function WebsiteSeoPlaceholderPage(): React.ReactElement {
  return (
    <PhasePlaceholderView
      title="Website Funnel & SEO"
      description="Connect ad spend to GA4 on-site conversion funnels, Google Search Console overlap, and multi-touch attribution."
      capabilities={[
        'GA4 funnel drop-off visualization across Visit -> Product -> Cart -> Checkout -> Purchase',
        'GSC SEO vs. Paid Search cannibalization and organic gap detection',
        'Multi-touch attribution model switcher (First, Last, Linear, Time Decay)',
      ]}
      endpoints={[
        'GET /analytics/funnel',
        'GET /analytics/seo/keywords',
        'GET /analytics/attribution',
      ]}
    />
  );
}

export function ConnectionsPlaceholderPage(): React.ReactElement {
  return (
    <PhasePlaceholderView
      title="Connections & Health"
      description="Manage Google Ads and Meta Ads credentials, inspect OAuth scopes, and run live connection diagnostics."
      capabilities={[
        'View connection status, token expiry countdown, and granted scopes',
        'Run diagnostic checks with actionable what-to-fix checklists',
        'Add or update credentials with write-only secret masking',
      ]}
      endpoints={[
        'GET /connections',
        'GET /health/connections',
        'POST /connections/:platform/test',
        'POST /connections',
      ]}
    />
  );
}

export function SyncPlaceholderPage(): React.ReactElement {
  return (
    <PhasePlaceholderView
      title="Sync Engine"
      description="Trigger ad platform synchronization jobs, monitor run progress, and inspect sync cursors."
      capabilities={[
        'Trigger targeted sync jobs (ACCOUNTS, STRUCTURE, METRICS_DAILY, BREAKDOWNS, QUALITY)',
        'Live status polling while sync runs are active',
        'Inspect per-job watermarks and partial/failed error traces',
      ]}
      endpoints={['POST /sync/run', 'GET /sync/runs', 'GET /sync/cursors']}
    />
  );
}

export function AuditPlaceholderPage(): React.ReactElement {
  return (
    <PhasePlaceholderView
      title="Audit Log"
      description="Immutable chronological ledger of every campaign write, guardrail block, and approval action."
      capabilities={[
        'Filter by actor, action, outcome (SUCCESS / BLOCKED / FAILED), and date range',
        'Expand any row to inspect structured before -> after JSON diffs',
        'Correlate actions via requestId across API and platform logs',
      ]}
      endpoints={['GET /audit-log']}
    />
  );
}

export function SettingsPlaceholderPage(): React.ReactElement {
  return (
    <PhasePlaceholderView
      title="Workspace Settings"
      description="Configure spending guardrails, manage admin users, and inspect active authentication sessions."
      capabilities={[
        'Edit GLOBAL, PLATFORM, and ACCOUNT guardrail policies (max daily budget, max change %)',
        'Create and manage ADMIN accounts and roles',
        'Inspect active refresh sessions, revoke sessions, and change password',
      ]}
      endpoints={[
        'GET /guardrails',
        'PUT /guardrails/:id',
        'GET /auth/users',
        'GET /auth/sessions',
        'POST /auth/change-password',
      ]}
    />
  );
}
