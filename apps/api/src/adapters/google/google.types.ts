export interface GoogleAdsCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string;
  readonly developerToken?: string;
  readonly customerId: string;
  readonly loginCustomerId?: string;
}

export interface GoogleOAuthTokenResponse {
  readonly access_token: string;
  readonly expires_in: number;
  readonly token_type: string;
  readonly scope?: string;
}

export interface GoogleGaqlRow {
  readonly customer?: {
    readonly id?: string;
    readonly descriptiveName?: string;
    readonly currencyCode?: string;
    readonly timeZone?: string;
    readonly status?: string;
    readonly manager?: boolean;
    readonly testAccount?: boolean;
  };
  readonly campaign?: {
    readonly id?: string;
    readonly resourceName?: string;
    readonly name?: string;
    readonly status?: string;
    readonly advertisingChannelType?: string;
    readonly biddingStrategyType?: string;
    readonly startDate?: string;
    readonly endDate?: string;
    readonly startDateTime?: string;
    readonly endDateTime?: string;
  };
  readonly campaignBudget?: {
    readonly resourceName?: string;
    readonly amountMicros?: string;
  };
  readonly adGroup?: {
    readonly id?: string;
    readonly resourceName?: string;
    readonly name?: string;
    readonly status?: string;
    readonly cpcBidMicros?: string;
  };
  readonly adGroupAd?: {
    readonly status?: string;
    readonly policySummary?: {
      readonly approvalStatus?: string;
    };
    readonly ad?: {
      readonly id?: string;
      readonly name?: string;
      readonly type?: string;
      readonly finalUrls?: string[];
      readonly responsiveSearchAd?: {
        readonly headlines?: Array<{
          readonly text?: string;
          readonly pinnedField?: string;
          readonly assetPerformanceLabel?: string;
        }>;
        readonly descriptions?: Array<{
          readonly text?: string;
          readonly assetPerformanceLabel?: string;
        }>;
      };
      readonly responsiveDisplayAd?: {
        readonly headlines?: Array<{ readonly text?: string }>;
        readonly longHeadline?: { readonly text?: string };
        readonly descriptions?: Array<{ readonly text?: string }>;
        readonly businessName?: string;
      };
      readonly videoResponsiveAd?: {
        readonly headlines?: Array<{ readonly text?: string }>;
        readonly longHeadlines?: Array<{ readonly text?: string }>;
        readonly descriptions?: Array<{ readonly text?: string }>;
      };
    };
  };
  readonly adGroupCriterion?: {
    readonly criterionId?: string;
    readonly status?: string;
    readonly keyword?: {
      readonly text?: string;
      readonly matchType?: string;
    };
    readonly qualityInfo?: {
      readonly qualityScore?: number;
      readonly searchPredictedCtr?: string;
      readonly creativeQualityScore?: string;
      readonly postClickQualityScore?: string;
    };
  };
  readonly campaignCriterion?: {
    readonly criterionId?: string;
    readonly resourceName?: string;
    readonly bidModifier?: number;
    readonly adSchedule?: {
      readonly dayOfWeek?: string;
      readonly startHour?: number;
      readonly startMinute?: string;
      readonly endHour?: number;
      readonly endMinute?: string;
    };
    readonly negative?: boolean;
    readonly keyword?: {
      readonly text?: string;
      readonly matchType?: string;
    };
  };
  readonly searchTermView?: {
    readonly searchTerm?: string;
  };
  readonly geographicView?: {
    readonly countryCriterionId?: string;
    readonly locationType?: string;
  };
  readonly segments?: {
    readonly date?: string;
    readonly device?: string;
    readonly adNetworkType?: string;
    readonly dayOfWeek?: string;
    readonly hour?: number;
    readonly geoTargetRegion?: string;
    readonly searchTermMatchType?: string;
    readonly auctionInsightDomain?: string;
  };
  readonly metrics?: {
    readonly impressions?: string;
    readonly clicks?: string;
    readonly costMicros?: string;
    readonly conversions?: number | string;
    readonly conversionsValue?: number | string;
    readonly averageCpc?: number | string;
    readonly searchImpressionShare?: number;
    readonly searchBudgetLostImpressionShare?: number;
    readonly searchRankLostImpressionShare?: number;
    readonly videoTrueviewViews?: string;
    readonly videoQuartileP25Rate?: number;
    readonly videoQuartileP50Rate?: number;
    readonly videoQuartileP75Rate?: number;
    readonly videoQuartileP100Rate?: number;
    readonly auctionInsightSearchImpressionShare?: number;
    readonly auctionInsightSearchOverlapRate?: number;
    readonly auctionInsightSearchOutrankingShare?: number;
  };
}

export interface GoogleSearchStreamChunk {
  readonly results?: GoogleGaqlRow[];
}

export interface GoogleMutateResponse {
  readonly results?: Array<{ readonly resourceName?: string }>;
}
