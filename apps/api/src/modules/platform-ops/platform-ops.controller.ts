import {
  CreateConversionTrackerRequestSchema,
  CreateCustomAudienceRequestSchema,
  CreateExperimentRequestSchema,
  CreateExtensionRequestSchema,
  CreateLookalikeAudienceRequestSchema,
  KeywordIdeasRequestSchema,
  PromotablePagesQuerySchema,
  PublishCreativeRequestSchema,
  SendConversionEventsRequestSchema,
  TargetingSearchQuerySchema,
  UploadAudienceMembersRequestSchema,
  UploadMediaRequestSchema,
} from '@adpilot/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { PlatformOpsService } from './platform-ops.service';

@ApiTags('Media & Creatives')
@ApiBearerAuth()
@Controller()
export class MediaAndCreativesOpsController {
  constructor(private readonly opsService: PlatformOpsService) {}

  @Get('media')
  @ApiOperation({ summary: 'List uploaded media assets (images & videos)' })
  async listMedia(@Query('accountId') accountId?: string, @Query('kind') kind?: string) {
    return this.opsService.listMedia({ accountId, kind });
  }

  @Post('media/upload')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Upload a raw image (.jpg/.png/.webp) or video (.mp4) directly to Meta (/adimages, /advideos) or Google Ads (assets:mutate)',
  })
  async uploadMedia(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = UploadMediaRequestSchema.parse(body);
    return this.opsService.uploadMedia(parsed, ctx);
  }

  @Post('creatives/:id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Publish a Creative library entry live to Meta (/{act_id}/adcreatives) or Google Ads (assets:mutate)',
  })
  async publishCreative(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = PublishCreativeRequestSchema.parse(body ?? {});
    return this.opsService.publishCreative(id, parsed, ctx);
  }
}

@ApiTags('Audiences')
@ApiBearerAuth()
@Controller('audiences')
export class AudiencesController {
  constructor(private readonly opsService: PlatformOpsService) {}

  @Get()
  @ApiOperation({ summary: 'List Custom, Website Remarketing, and Lookalike audiences' })
  async list(@Query('accountId') accountId?: string, @Query('sync') sync?: string) {
    return this.opsService.listAudiences(accountId, sync === 'true');
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a Custom Audience / Customer Match list or Website Remarketing list (audited)',
  })
  async create(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = CreateCustomAudienceRequestSchema.parse(body);
    return this.opsService.createCustomAudience(parsed, ctx);
  }

  @Post(':id/members')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Upload customer emails/phones (normalized & SHA-256 hashed server-side; zero raw PII stored or logged)',
  })
  async uploadMembers(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UploadAudienceMembersRequestSchema.parse(body);
    return this.opsService.uploadAudienceMembers(id, parsed, ctx);
  }

  @Post('lookalike')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a Meta Lookalike Audience from a seed audience (audited)' })
  async createLookalike(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = CreateLookalikeAudienceRequestSchema.parse(body);
    return this.opsService.createLookalikeAudience(parsed, ctx);
  }
}

@ApiTags('Conversions & CAPI')
@ApiBearerAuth()
@Controller('conversions')
export class ConversionsController {
  constructor(private readonly opsService: PlatformOpsService) {}

  @Get('trackers')
  @ApiOperation({
    summary: 'List Meta Pixels, Custom Conversions, and Google Conversion Actions',
  })
  async listTrackers(@Query('accountId') accountId?: string, @Query('sync') sync?: string) {
    return this.opsService.listTrackers(accountId, sync === 'true');
  }

  @Post('trackers')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a Meta Pixel, Meta Custom Conversion, or Google Conversion Action (audited)',
  })
  async createTracker(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = CreateConversionTrackerRequestSchema.parse(body);
    return this.opsService.createTracker(parsed, ctx);
  }

  @Post('events')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Send deduplicated server-side conversion events via Meta CAPI (/{pixel_id}/events) or Google Enhanced Click Conversions (:uploadClickConversions)',
  })
  async sendEvents(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = SendConversionEventsRequestSchema.parse(body);
    return this.opsService.sendConversionEvents(parsed, ctx);
  }
}

@ApiTags('Discovery & Keyword Planner')
@ApiBearerAuth()
@Controller('discovery')
export class DiscoveryController {
  constructor(private readonly opsService: PlatformOpsService) {}

  @Get('targeting')
  @ApiOperation({
    summary:
      'Search live Meta interest/behavior/geo autocomplete (/search) or Google user_interest/geo_target_constant',
  })
  async searchTargeting(@Query() query: Record<string, unknown>) {
    const parsed = TargetingSearchQuerySchema.parse(query);
    return this.opsService.searchTargeting(parsed);
  }

  @Post('keyword-ideas')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Generate Google Keyword Planner volume, competition, and top-of-page CPC bid forecasts (:generateKeywordIdeas)',
  })
  async generateKeywordIdeas(@Body() body: unknown) {
    const parsed = KeywordIdeasRequestSchema.parse(body);
    return this.opsService.generateKeywordIdeas(parsed);
  }

  @Get('pages')
  @ApiOperation({
    summary: 'List Meta promotable Facebook Pages (/{act_id}/promote_pages) for Ad Creative publishing',
  })
  async listPromotablePages(@Query() query: Record<string, unknown>) {
    const parsed = PromotablePagesQuerySchema.parse(query);
    return this.opsService.listPromotablePages(parsed.accountId);
  }
}

@ApiTags('Extensions, Leads, Catalogs & Experiments')
@ApiBearerAuth()
@Controller()
export class AdvancedFormatsController {
  constructor(private readonly opsService: PlatformOpsService) {}

  @Get('extensions')
  @ApiOperation({
    summary: 'List Ad Extensions (Sitelinks, Callouts, Google Lead Forms, Meta Instant Lead Forms)',
  })
  async listExtensions(
    @Query('accountId') accountId?: string,
    @Query('campaignId') campaignId?: string,
  ) {
    return this.opsService.listExtensions({ accountId, campaignId });
  }

  @Post('extensions')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Create a Google Ad Extension (Sitelink, Callout, Lead Form) or Meta Instant Lead Form (audited)',
  })
  async createExtension(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = CreateExtensionRequestSchema.parse(body);
    return this.opsService.createExtension(parsed, ctx);
  }

  @Post('extensions/:id/sync-leads')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Sync captured leads from a Meta Instant Form (/{form_id}/leads) or Google Lead Form submission view',
  })
  async syncLeads(@Param('id') id: string, @ReqContext() ctx: RequestContext) {
    return this.opsService.syncLeads(id, ctx);
  }

  @Get('leads')
  @ApiOperation({ summary: 'List captured leads synced from lead form extensions' })
  async listLeads(@Query('extensionId') extensionId?: string) {
    return this.opsService.listLeads(extensionId);
  }

  @Get('catalogs')
  @ApiOperation({
    summary: 'List Meta Dynamic Product Catalogs (DPA) and Google Merchant Center links',
  })
  async listCatalogs(@Query('accountId') accountId?: string, @Query('sync') sync?: string) {
    return this.opsService.listCatalogs(accountId, sync === 'true');
  }

  @Get('experiments')
  @ApiOperation({
    summary: 'List Google Campaign Experiments and Meta Ad Studies (A/B Split Tests)',
  })
  async listExperiments(@Query('accountId') accountId?: string) {
    return this.opsService.listExperiments(accountId);
  }

  @Post('experiments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Create a Google Campaign Experiment or Meta A/B Split Test Study in PAUSED/SETUP state (audited)',
  })
  async createExperiment(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = CreateExperimentRequestSchema.parse(body);
    return this.opsService.createExperiment(parsed, ctx);
  }
}
