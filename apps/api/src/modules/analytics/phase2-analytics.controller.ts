import {
  FunnelQuerySchema,
  FunnelResponse,
  IngestFunnelStepsRequestSchema,
  IngestOrSyncCountResponse,
  IngestSeoKeywordsRequestSchema,
  SeoKeywordsQuerySchema,
  SeoKeywordsResponse,
  SyncGa4FunnelRequestSchema,
  SyncGscRequestSchema,
} from '@adpilot/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { Phase2AnalyticsService } from './phase2-analytics.service';

@ApiTags('Analytics (Funnel & SEO)')
@ApiBearerAuth()
@Controller('analytics')
export class Phase2AnalyticsController {
  constructor(private readonly phase2Service: Phase2AnalyticsService) {}

  @Get('funnel')
  @ApiOperation({
    summary:
      'Website conversion funnel (VISIT -> VIEW_PRODUCT -> ADD_TO_CART -> CHECKOUT -> PURCHASE) with step drop-off rates',
  })
  @ApiOkResponse({ description: 'Website funnel report.' })
  async getFunnel(@Query() query: Record<string, unknown>): Promise<FunnelResponse> {
    const parsed = FunnelQuerySchema.parse(query);
    return this.phase2Service.getFunnel(parsed);
  }

  @Post('funnel/ingest')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Idempotently ingest first-party website funnel step rows (audited)',
  })
  async ingestFunnel(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    const parsed = IngestFunnelStepsRequestSchema.parse(body);
    return this.phase2Service.ingestFunnelSteps(parsed, ctx);
  }

  @Post('funnel/sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Sync website funnel steps from official Google Analytics 4 (GA4) Data API v1beta (or deterministic demo generator in DEMO mode)',
  })
  async syncFunnel(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    const parsed = SyncGa4FunnelRequestSchema.parse(body);
    return this.phase2Service.syncFunnelFromGa4(parsed, ctx);
  }

  @Get('seo/keywords')
  @ApiOperation({
    summary:
      'Google Search Console organic queries cross-joined with active Google Ads paid keywords (cannibalization & organic gap flags)',
  })
  @ApiOkResponse({ description: 'SEO vs. Paid keyword overlap report.' })
  async getSeoKeywords(@Query() query: Record<string, unknown>): Promise<SeoKeywordsResponse> {
    const parsed = SeoKeywordsQuerySchema.parse(query);
    return this.phase2Service.getSeoKeywords(parsed);
  }

  @Post('seo/ingest')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Idempotently ingest organic keyword rows into organic_keywords_daily (audited)',
  })
  async ingestSeo(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    const parsed = IngestSeoKeywordsRequestSchema.parse(body);
    return this.phase2Service.ingestSeoKeywords(parsed, ctx);
  }

  @Post('seo/sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Sync organic search queries from official Google Search Console API v3 (or deterministic demo generator in DEMO mode)',
  })
  async syncSeo(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<IngestOrSyncCountResponse> {
    const parsed = SyncGscRequestSchema.parse(body);
    return this.phase2Service.syncSeoFromGsc(parsed, ctx);
  }
}
