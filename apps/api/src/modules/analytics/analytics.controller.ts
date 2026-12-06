import {
  AdPerformanceEntityParamsSchema,
  AdPerformanceResponse,
  AttributionQuerySchema,
  AttributionResponse,
  AuctionInsightsResponse,
  BaseAnalyticsFilterSchema,
  BreakdownAnalyticsQuerySchema,
  BreakdownResponse,
  BudgetForecastQuerySchema,
  BudgetForecastResponse,
  BudgetSimulatorRequestSchema,
  BudgetSimulatorResponse,
  CampaignsAnalyticsQuerySchema,
  CampaignsAnalyticsResponse,
  CohortLtvQuerySchema,
  CohortLtvResponse,
  CreativeFatigueQuerySchema,
  CreativeFatigueResponse,
  CreativesAnalyticsQuerySchema,
  CreativesAnalyticsResponse,
  CrossChannelResponse,
  OverviewResponse,
  ProductProfitabilityQuerySchema,
  ProductsProfitabilityResponse,
  QualityScoreResponse,
  SearchTermsAnalyticsQuerySchema,
  SearchTermsResponse,
  TimeseriesQuerySchema,
  TimeseriesResponse,
} from '@adpilot/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';

@ApiTags('Analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Overview KPIs, deltas, platform split, sparklines, pacing, alerts' })
  @ApiOkResponse({ description: 'Overview analytics summary.' })
  async getOverview(@Query() query: Record<string, unknown>): Promise<OverviewResponse> {
    const parsed = BaseAnalyticsFilterSchema.parse(query);
    return this.analyticsService.getOverview(parsed);
  }

  @Get('timeseries')
  @ApiOperation({ summary: 'Daily metric trends with optional comparison period and annotations' })
  @ApiOkResponse({ description: 'Daily time series.' })
  async getTimeseries(@Query() query: Record<string, unknown>): Promise<TimeseriesResponse> {
    const parsed = TimeseriesQuerySchema.parse(query);
    return this.analyticsService.getTimeseries(parsed);
  }

  @Get('entities/:type/:id')
  @ApiParam({ name: 'type', enum: ['AD', 'AD_GROUP'] })
  @ApiParam({ name: 'id', description: 'Local entity UUID' })
  @ApiOperation({ summary: 'Single ad or ad group performance, including period totals and a daily trend' })
  @ApiOkResponse({ description: 'Entity metadata and scoped performance. Totals are null when no metrics were synced.' })
  async getAdPerformance(
    @Param() params: Record<string, unknown>,
    @Query() query: Record<string, unknown>,
  ): Promise<AdPerformanceResponse> {
    return this.analyticsService.getAdPerformance(
      AdPerformanceEntityParamsSchema.parse(params),
      BaseAnalyticsFilterSchema.parse(query),
    );
  }

  @Get('campaigns')
  @ApiOperation({ summary: 'Multi-level drill-down table (campaign, ad_group, ad, keyword)' })
  @ApiOkResponse({ description: 'Paginated entity performance table.' })
  async getCampaigns(
    @Query() query: Record<string, unknown>,
  ): Promise<CampaignsAnalyticsResponse> {
    const parsed = CampaignsAnalyticsQuerySchema.parse(query);
    return this.analyticsService.getCampaignsTable(parsed);
  }

  @Get('breakdown')
  @ApiOperation({ summary: 'Dimensional performance breakdown (device, placement, age_gender, geo, hour_x_day, etc.)' })
  @ApiOkResponse({ description: 'Dimensional breakdown rows.' })
  async getBreakdown(@Query() query: Record<string, unknown>): Promise<BreakdownResponse> {
    const parsed = BreakdownAnalyticsQuerySchema.parse(query);
    return this.analyticsService.getBreakdown(parsed);
  }

  @Get('search-terms')
  @ApiOperation({ summary: 'Google Ads search term report with waste flags and negative suggestions' })
  @ApiOkResponse({ description: 'Search terms table and waste summary.' })
  async getSearchTerms(
    @Query() query: Record<string, unknown>,
  ): Promise<SearchTermsResponse> {
    const parsed = SearchTermsAnalyticsQuerySchema.parse(query);
    return this.analyticsService.getSearchTerms(parsed);
  }

  @Get('quality-score')
  @ApiOperation({ summary: 'Google Ads spend-weighted Quality Score distribution and bottlenecks' })
  @ApiOkResponse({ description: 'Quality Score summary.' })
  async getQualityScore(
    @Query() query: Record<string, unknown>,
  ): Promise<QualityScoreResponse> {
    const parsed = BaseAnalyticsFilterSchema.parse(query);
    return this.analyticsService.getQualityScore(parsed);
  }

  @Get('auction-insights')
  @ApiOperation({ summary: 'Google Ads competitor auction overlap and impression share' })
  @ApiOkResponse({ description: 'Auction insights summary.' })
  async getAuctionInsights(
    @Query() query: Record<string, unknown>,
  ): Promise<AuctionInsightsResponse> {
    const parsed = BaseAnalyticsFilterSchema.parse(query);
    return this.analyticsService.getAuctionInsights(parsed);
  }

  @Get('creatives')
  @ApiOperation({ summary: 'Creative performance, Meta video retention funnel, and Google RSA assets' })
  @ApiOkResponse({ description: 'Creative performance list.' })
  async getCreatives(
    @Query() query: Record<string, unknown>,
  ): Promise<CreativesAnalyticsResponse> {
    const parsed = CreativesAnalyticsQuerySchema.parse(query);
    return this.analyticsService.getCreatives(parsed);
  }

  @Get('creative-fatigue')
  @ApiOperation({ summary: 'Detect fatiguing Meta creatives (rising frequency + falling CTR)' })
  @ApiOkResponse({ description: 'Detected creative fatigue list.' })
  async getCreativeFatigue(
    @Query() query: Record<string, unknown>,
  ): Promise<CreativeFatigueResponse> {
    const parsed = CreativeFatigueQuerySchema.parse(query);
    return this.analyticsService.getCreativeFatigue(parsed);
  }

  @Get('cross-channel')
  @ApiOperation({ summary: 'Blended ROAS (MER), nCAC, Marginal ROAS curves, and conversion deduplication' })
  @ApiOkResponse({ description: 'Cross-channel intelligence report.' })
  async getCrossChannel(
    @Query() query: Record<string, unknown>,
  ): Promise<CrossChannelResponse> {
    const parsed = BaseAnalyticsFilterSchema.parse(query);
    return this.analyticsService.getCrossChannel(parsed);
  }

  @Post('budget-simulator')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Simulate cross-channel or campaign budget reallocation (read-only)' })
  @ApiOkResponse({ description: 'Simulated revenue impact.' })
  async simulateBudget(@Body() body: unknown): Promise<BudgetSimulatorResponse> {
    const parsed = BudgetSimulatorRequestSchema.parse(body);
    return this.analyticsService.simulateBudget(parsed);
  }

  @Get('attribution')
  @ApiOperation({ summary: 'Multi-touch revenue attribution across first-party TouchPoint journeys' })
  @ApiOkResponse({ description: 'Attribution breakdown and top conversion paths.' })
  async getAttribution(
    @Query() query: Record<string, unknown>,
  ): Promise<AttributionResponse> {
    const parsed = AttributionQuerySchema.parse(query);
    return this.analyticsService.getAttribution(parsed);
  }

  @Get('products-profitability')
  @ApiOperation({ summary: 'SKU-level revenue, COGS, direct ad spend via ad_product_links, and net profit after ads' })
  @ApiOkResponse({ description: 'SKU ad profitability breakdown.' })
  async getProductsProfitability(
    @Query() query: Record<string, unknown>,
  ): Promise<ProductsProfitabilityResponse> {
    const parsed = ProductProfitabilityQuerySchema.parse(query);
    return this.analyticsService.getProductsProfitability(parsed);
  }

  @Get('budget-forecast')
  @ApiOperation({ summary: 'Monthly budget plan pacing with VAT, 3/7/14-day moving averages, and month-end forecast' })
  @ApiOkResponse({ description: 'Budget pacing & forecast report.' })
  async getBudgetForecast(
    @Query() query: Record<string, unknown>,
  ): Promise<BudgetForecastResponse> {
    const parsed = BudgetForecastQuerySchema.parse(query);
    return this.analyticsService.getBudgetForecast(parsed);
  }

  @Get('cohorts')
  @ApiOperation({ summary: 'Customer acquisition cohort retention matrix, LTV, blended nCAC, and CAC payback days' })
  @ApiOkResponse({ description: 'Cohort LTV and retention matrix.' })
  async getCohorts(@Query() query: Record<string, unknown>): Promise<CohortLtvResponse> {
    const parsed = CohortLtvQuerySchema.parse(query);
    return this.analyticsService.getCohorts(parsed);
  }
}
