export interface NavItemConfig {
  id: string;
  label: string;
  href: string;
  icon:
    | 'layout-dashboard'
    | 'search'
    | 'sparkles'
    | 'git-compare'
    | 'inbox'
    | 'wand-2'
    | 'bell'
    | 'globe'
    | 'plug'
    | 'refresh-cw'
    | 'scroll-text'
    | 'settings';
  phase: 1 | 2;
  shortcut?: string;
  description?: string;
}

export interface NavGroupConfig {
  id: string;
  label: string;
  items: NavItemConfig[];
}

export const NAVIGATION_GROUPS: NavGroupConfig[] = [
  {
    id: 'monitor',
    label: 'Monitor',
    items: [
      {
        id: 'overview',
        label: 'Overview',
        href: '/dashboard',
        icon: 'layout-dashboard',
        phase: 1,
        shortcut: 'g o',
        description: 'Executive spend, ROAS, pacing, and platform comparison',
      },
      {
        id: 'google',
        label: 'Google Ads',
        href: '/channels/google',
        icon: 'search',
        phase: 1,
        shortcut: 'g g',
        description: 'Campaigns, search terms, quality score, and auction insights',
      },
      {
        id: 'meta',
        label: 'Meta Ads',
        href: '/channels/meta',
        icon: 'sparkles',
        phase: 1,
        shortcut: 'g m',
        description: 'Campaigns, ad sets, creatives, fatigue, and video funnels',
      },
      {
        id: 'cross-channel',
        label: 'Cross-Channel',
        href: '/cross-channel',
        icon: 'git-compare',
        phase: 1,
        shortcut: 'g c',
        description: 'Blended MER, marginal ROAS, and budget shift simulator',
      },
    ],
  },
  {
    id: 'action-center',
    label: 'Action Center',
    items: [
      {
        id: 'approvals',
        label: 'Approvals Inbox',
        href: '/approvals',
        icon: 'inbox',
        phase: 2,
        shortcut: 'g a',
        description: 'Manual write approvals & deterministic rule-based recommendations preview',
      },
      {
        id: 'builder',
        label: 'Ad Builder',
        href: '/builder',
        icon: 'wand-2',
        phase: 2,
        description: 'Create and validate PAUSED-first Google & Meta campaigns',
      },
      {
        id: 'alerts',
        label: 'Alerts',
        href: '/intelligence/alerts',
        icon: 'bell',
        phase: 2,
        description: 'Anomaly detection, pacing warnings, and creative fatigue alerts',
      },
    ],
  },
  {
    id: 'intelligence',
    label: 'Intelligence',
    items: [
      {
        id: 'website',
        label: 'Website & SEO',
        href: '/intelligence/website',
        icon: 'globe',
        phase: 2,
        description: 'GA4 traffic, landing pages, conversion funnel, Search Console SEO & attribution',
      },
    ],
  },
  {
    id: 'governance',
    label: 'Governance',
    items: [
      {
        id: 'connections',
        label: 'Connections',
        href: '/ops/connections',
        icon: 'plug',
        phase: 2,
        description: 'Ad account credentials, scopes, and diagnostics',
      },
      {
        id: 'sync',
        label: 'Sync Engine',
        href: '/ops/sync',
        icon: 'refresh-cw',
        phase: 2,
        description: 'Ingestion runs, cursors, and backfill triggers',
      },
      {
        id: 'audit',
        label: 'Audit Log',
        href: '/ops/audit',
        icon: 'scroll-text',
        phase: 2,
        description: 'Immutable before/after change history across all actors',
      },
      {
        id: 'settings',
        label: 'Settings',
        href: '/ops/settings',
        icon: 'settings',
        phase: 2,
        description: 'Guardrail policies, admin users, and active sessions',
      },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItemConfig[] = NAVIGATION_GROUPS.flatMap(
  (group) => group.items,
);
