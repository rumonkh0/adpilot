export const DEFAULT_MOCK_SEED = 20261130;
export const DEFAULT_MOCK_END_DATE = '2026-11-29';
export const DEFAULT_MOCK_DAYS = 365;

export const MOCK_ACCOUNTS = {
  GOOGLE_EXTERNAL_ID: '123-456-7890',
  GOOGLE_MANAGER_ID: '999-000-1111',
  META_EXTERNAL_ID: 'act_9876543210',
  CURRENCY: 'USD',
  TIMEZONE: 'Asia/Dhaka',
} as const;

export const PLANTED_STORIES = {
  /** Story 1: Meta creative fatiguing over trailing 14 days (frequency rises, CTR drops) */
  FATIGUED_CAMPAIGN_EXTERNAL_ID: 'meta-cmp-01',
  FATIGUED_ADGROUP_EXTERNAL_ID: 'meta-adg-01-1',
  FATIGUED_AD_EXTERNAL_ID: 'meta-ad-01-1-1',
  FATIGUED_CREATIVE_EXTERNAL_ID: 'meta-cr-01',
  FATIGUED_CREATIVE_NAME: 'Reel - Summer Hook v2',
  FATIGUE_WINDOW_DAYS: 14,

  /** Story 2: Google campaign losing impression share due to budget */
  BUDGET_LIMITED_CAMPAIGN_EXTERNAL_ID: 'google-cmp-01',
  BUDGET_LIMITED_CAMPAIGN_NAME: 'Brand - Search',

  /** Story 3: Irrelevant Google search terms burning spend with 0 conversions */
  WASTE_SEARCH_CAMPAIGN_EXTERNAL_ID: 'google-cmp-02',
  WASTE_SEARCH_ADGROUP_EXTERNAL_ID: 'google-adg-02-1',
  WASTE_SEARCH_TERMS: [
    'free ad templates',
    'free marketing pdf download',
    'cheap diy ad builder',
    'cracked analytics software',
    'free facebook ads course pdf',
    'marketing intern jobs near me',
    'google ads login help phone number',
    'how to block ads on chrome',
    'free logo maker no watermark',
    'pirated seo tools download',
    'facebook customer support chat',
    'free ecommerce website template html',
    'digital marketing salary bangladesh',
    'student project report on ads',
    'free stock photos no copyright',
    'meta business suite login issue',
    'how to delete facebook page',
    'free excel spreadsheet tracker',
    'what is marketing definition wikipedia',
    'internship certificate free download',
    'youtube ad blocker extension',
    'free coupon code generator',
    'cheap secondhand laptop',
    'free invoice pdf maker',
    'job vacancy social media manager',
  ] as readonly string[],

  /** Story 4: One day where conversions drop to 0 while clicks remain normal */
  TRACKING_BROKEN_DATE: '2026-11-22',

  /** Story 5: Peak double-claim day where Google and Meta both claim overlapping orders */
  DOUBLE_CLAIM_SPIKE_DATE: '2026-11-12',
  EID_SALE_DATE: '2026-04-02',

  /** Story 6: "False Winner" Meta campaign (~4.2x platform ROAS vs ~1.9x True ROAS below ~3.0x break-even due to ~45% cancels/refunds) */
  FALSE_WINNER_CAMPAIGN_EXTERNAL_ID: 'meta-cmp-05',
  FALSE_WINNER_CAMPAIGN_NAME: 'Catalog - Best Sellers Carousel',
} as const;
