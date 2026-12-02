import { Platform, SyncJobType } from '@adpilot/shared';

export type PlatformCapability =
  | 'SEARCH_TERMS'
  | 'AUCTION_INSIGHTS'
  | 'QUALITY_SCORE'
  | 'KEYWORD_METRICS'
  | 'NETWORK_BREAKDOWN'
  | 'KEYWORDS'
  | 'NEGATIVE_KEYWORDS'
  | 'KEYWORD_IDEAS'
  | 'LOOKALIKE_AUDIENCES'
  | 'META_INSTANT_FORM'
  | 'LEAD_FORMS'
  | 'EXPERIMENTS';

export const PLATFORM_CAPABILITIES: Readonly<Record<Platform, ReadonlySet<PlatformCapability>>> = {
  GOOGLE: new Set<PlatformCapability>([
    'SEARCH_TERMS',
    'AUCTION_INSIGHTS',
    'QUALITY_SCORE',
    'KEYWORD_METRICS',
    'NETWORK_BREAKDOWN',
    'KEYWORDS',
    'NEGATIVE_KEYWORDS',
    'KEYWORD_IDEAS',
    'LEAD_FORMS',
    'EXPERIMENTS',
  ]),
  META: new Set<PlatformCapability>([
    'LOOKALIKE_AUDIENCES',
    'META_INSTANT_FORM',
    'LEAD_FORMS',
    'EXPERIMENTS',
  ]),
};

export function supportsCapability(platform: Platform, capability: PlatformCapability): boolean {
  return PLATFORM_CAPABILITIES[platform].has(capability);
}

const SYNC_JOB_CAPABILITY_REQUIREMENTS: Partial<Readonly<Record<SyncJobType, PlatformCapability>>> =
  {
    SEARCH_TERMS: 'SEARCH_TERMS',
  };

const ALL_SYNC_JOBS: readonly SyncJobType[] = [
  'ACCOUNTS',
  'STRUCTURE',
  'METRICS_DAILY',
  'BREAKDOWNS',
  'SEARCH_TERMS',
  'QUALITY',
];

const INCREMENTAL_SYNC_JOBS: readonly SyncJobType[] = [
  'METRICS_DAILY',
  'BREAKDOWNS',
  'SEARCH_TERMS',
  'QUALITY',
];

export function supportsSyncJob(platform: Platform, job: SyncJobType): boolean {
  const required = SYNC_JOB_CAPABILITY_REQUIREMENTS[job];
  return required ? supportsCapability(platform, required) : true;
}

export function getDefaultSyncJobs(platform: Platform): readonly SyncJobType[] {
  return ALL_SYNC_JOBS.filter((job) => supportsSyncJob(platform, job));
}

export function getIncrementalSyncJobs(platform: Platform): readonly SyncJobType[] {
  return INCREMENTAL_SYNC_JOBS.filter((job) => supportsSyncJob(platform, job));
}
