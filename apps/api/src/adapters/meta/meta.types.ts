export interface MetaAdsCredentials {
  readonly appId: string;
  readonly appSecret: string;
  readonly systemUserToken: string;
  readonly adAccountId: string; // e.g. "act_123456"
  readonly conversionActionType?: string; // defaults to "purchase" / "offsite_conversion.fb_pixel_purchase"
}

export interface MetaPagingResponse<T> {
  readonly data?: T[];
  readonly paging?: {
    readonly cursors?: { readonly after?: string; readonly before?: string };
    readonly next?: string;
  };
}

export interface MetaAdAccountRaw {
  readonly id: string;
  readonly name?: string;
  readonly currency?: string;
  readonly timezone_name?: string;
  readonly account_status?: number;
}

export interface MetaCampaignRaw {
  readonly id: string;
  readonly name?: string;
  readonly objective?: string;
  readonly status?: string;
  readonly effective_status?: string;
  readonly daily_budget?: string; // minor units (cents) as string
  readonly lifetime_budget?: string; // minor units (cents) as string
  readonly bid_strategy?: string;
  readonly start_time?: string;
  readonly stop_time?: string;
}

export interface MetaAdSetRaw {
  readonly id: string;
  readonly campaign_id?: string;
  readonly name?: string;
  readonly status?: string;
  readonly effective_status?: string;
  readonly daily_budget?: string;
  readonly lifetime_budget?: string;
  readonly bid_amount?: string;
  readonly targeting?: Record<string, unknown>;
  readonly learning_stage_info?: {
    readonly status?: string;
  };
}

export interface MetaCreativeRaw {
  readonly id: string;
  readonly name?: string;
  readonly title?: string;
  readonly body?: string;
  readonly call_to_action_type?: string;
  readonly link_url?: string;
  readonly image_url?: string;
  readonly thumbnail_url?: string;
  readonly video_id?: string;
  readonly object_type?: string;
}

export interface MetaAdRaw {
  readonly id: string;
  readonly adset_id?: string;
  readonly name?: string;
  readonly status?: string;
  readonly effective_status?: string;
  readonly creative?: MetaCreativeRaw;
  readonly quality_ranking?: string;
  readonly engagement_rate_ranking?: string;
  readonly conversion_rate_ranking?: string;
  readonly issues_info?: Array<{ readonly error_summary?: string }>;
}

export interface MetaActionValue {
  readonly action_type: string;
  readonly value: string;
}

export interface MetaInsightRowRaw {
  readonly date_start?: string;
  readonly date_stop?: string;
  readonly account_id?: string;
  readonly campaign_id?: string;
  readonly adset_id?: string;
  readonly ad_id?: string;
  readonly impressions?: string;
  readonly clicks?: string;
  readonly spend?: string; // decimal string e.g. "42.75"
  readonly reach?: string;
  readonly frequency?: string;
  readonly actions?: MetaActionValue[];
  readonly action_values?: MetaActionValue[];
  readonly video_play_actions?: MetaActionValue[];
  readonly video_thruplay_watched_actions?: MetaActionValue[];
  readonly video_p25_watched_actions?: MetaActionValue[];
  readonly video_p50_watched_actions?: MetaActionValue[];
  readonly video_p75_watched_actions?: MetaActionValue[];
  readonly video_p100_watched_actions?: MetaActionValue[];
  readonly quality_ranking?: string;
  readonly engagement_rate_ranking?: string;
  readonly conversion_rate_ranking?: string;
  // Breakdowns
  readonly device_platform?: string;
  readonly publisher_platform?: string;
  readonly platform_position?: string;
  readonly age?: string;
  readonly gender?: string;
  readonly country?: string;
  readonly region?: string;
  readonly hourly_stats_aggregated_by_advertiser_time_zone?: string;
}

export interface MetaAsyncReportStatus {
  readonly id: string;
  readonly async_status?: string;
  readonly async_percent_completion?: number;
}

export interface MetaPermissionRaw {
  readonly permission: string;
  readonly status: string;
}
