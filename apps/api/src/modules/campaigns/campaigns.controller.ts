import {
  ActivateCampaignRequestSchema,
  AddKeywordsRequestSchema,
  AddNegativeKeywordsRequestSchema,
  ApproveDraftRequestSchema,
  CreateCreativeRequestSchema,
  CreateDraftRequestSchema,
  CreativesListQuerySchema,
  DraftsQuerySchema,
  PublishDraftRequestSchema,
  RejectDraftRequestSchema,
  UpdateAdGroupBudgetRequestSchema,
  UpdateAdGroupTargetingRequestSchema,
  UpdateCampaignBiddingRequestSchema,
  UpdateCampaignBudgetRequestSchema,
  UpdateDraftRequestSchema,
  UpdateEntityStatusRequestSchema,
  UpdateScheduleRequestSchema,
} from '@adpilot/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { CampaignsService } from './campaigns.service';

@ApiTags('Drafts')
@ApiBearerAuth()
@Controller('drafts')
export class DraftsController {
  constructor(private readonly campaignsService: CampaignsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new campaign, ad group/ad set, or ad draft' })
  @ApiCreatedResponse({ description: 'Draft created in DRAFT state.' })
  async create(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = CreateDraftRequestSchema.parse(body);
    return this.campaignsService.createDraft(parsed, ctx);
  }

  @Get()
  @ApiOperation({ summary: 'List drafts with optional status/kind/account filters' })
  @ApiOkResponse({ description: 'Paginated drafts list.' })
  async list(@Query() query: Record<string, unknown>) {
    const parsed = DraftsQuerySchema.parse(query);
    return this.campaignsService.listDrafts(parsed);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full draft detail including validation & guardrail results' })
  @ApiOkResponse({ description: 'Full draft detail.' })
  async get(@Param('id') id: string) {
    return this.campaignsService.getDraft(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a DRAFT or VALIDATED draft (optimistic version lock)' })
  @ApiOkResponse({ description: 'Updated draft (reset to DRAFT).' })
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateDraftRequestSchema.parse(body);
    return this.campaignsService.updateDraft(id, parsed, ctx);
  }

  @Post(':id/validate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run platform validate-only and guardrail checks on a draft' })
  @ApiOkResponse({ description: 'Validation & guardrail report.' })
  async validate(@Param('id') id: string, @ReqContext() ctx: RequestContext) {
    return this.campaignsService.validateDraft(id, ctx);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a validated draft before publishing' })
  @ApiOkResponse({ description: 'Draft moved to APPROVED.' })
  async approve(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = ApproveDraftRequestSchema.parse(body);
    return this.campaignsService.approveDraft(id, parsed, ctx);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a draft with a reason' })
  @ApiOkResponse({ description: 'Draft moved to REJECTED.' })
  async reject(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = RejectDraftRequestSchema.parse(body);
    return this.campaignsService.rejectDraft(id, parsed, ctx);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish an approved draft to the platform in PAUSED status (idempotent)' })
  @ApiOkResponse({ description: 'Entity created PAUSED on platform.' })
  async publish(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = PublishDraftRequestSchema.parse(body);
    return this.campaignsService.publishDraft(id, parsed, ctx);
  }
}

@ApiTags('Campaigns')
@ApiBearerAuth()
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaignsService: CampaignsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get campaign detail, ad groups/ad sets, and negative keywords' })
  async get(@Param('id') id: string) {
    return this.campaignsService.getCampaign(id);
  }

  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Explicitly activate a PAUSED campaign (requires confirm: true)' })
  async activate(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = ActivateCampaignRequestSchema.parse(body);
    return this.campaignsService.activateCampaign(id, parsed, ctx);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Pause or activate a campaign (guarded + audited)' })
  async updateStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateEntityStatusRequestSchema.parse(body);
    return this.campaignsService.updateCampaignStatus(id, parsed, ctx);
  }

  @Patch(':id/budget')
  @ApiOperation({ summary: 'Update campaign daily or lifetime budget (guarded by max cap & maxChangePct + audited)' })
  async updateBudget(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateCampaignBudgetRequestSchema.parse(body);
    return this.campaignsService.updateCampaignBudget(id, parsed, ctx);
  }

  @Patch(':id/schedule')
  @ApiOperation({ summary: 'Update campaign ad schedule / dayparting windows (Google Ads, audited)' })
  async updateSchedule(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateScheduleRequestSchema.parse(body);
    return this.campaignsService.updateCampaignSchedule(id, parsed, ctx);
  }

  @Patch(':id/bidding')
  @ApiOperation({ summary: 'Update campaign bidding strategy and target CPA / target ROAS (guarded + audited)' })
  async updateBidding(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateCampaignBiddingRequestSchema.parse(body);
    return this.campaignsService.updateCampaignBidding(id, parsed, ctx);
  }

  @Get(':id/negative-keywords')
  @ApiOperation({ summary: 'List negative keywords on a Google Ads campaign' })
  async listNegativeKeywords(@Param('id') id: string) {
    return this.campaignsService.listNegativeKeywords(id);
  }

  @Post(':id/negative-keywords')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add negative keywords to a Google Ads campaign (audited)' })
  async addNegativeKeywords(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = AddNegativeKeywordsRequestSchema.parse(body);
    return this.campaignsService.addNegativeKeywords(id, parsed, ctx);
  }

  @Delete(':id/negative-keywords/:negId')
  @ApiOperation({ summary: 'Remove a negative keyword from a Google Ads campaign (audited)' })
  async removeNegativeKeyword(
    @Param('id') id: string,
    @Param('negId') negId: string,
    @ReqContext() ctx: RequestContext,
  ) {
    return this.campaignsService.removeNegativeKeyword(id, negId, ctx);
  }
}

@ApiTags('Ad Groups / Ad Sets')
@ApiBearerAuth()
@Controller('ad-groups')
export class AdGroupsController {
  constructor(private readonly campaignsService: CampaignsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get Google Ad Group or Meta Ad Set detail' })
  async get(@Param('id') id: string) {
    return this.campaignsService.getAdGroup(id);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Pause or activate an Ad Group / Meta Ad Set (guarded + audited)' })
  async updateStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateEntityStatusRequestSchema.parse(body);
    return this.campaignsService.updateAdGroupStatus(id, parsed, ctx);
  }

  @Patch(':id/budget')
  @ApiOperation({ summary: 'Update Ad Group / Meta Ad Set daily/lifetime budget or bid (guarded + audited)' })
  async updateBudget(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateAdGroupBudgetRequestSchema.parse(body);
    return this.campaignsService.updateAdGroupBudget(id, parsed, ctx);
  }

  @Patch(':id/schedule')
  @ApiOperation({ summary: 'Update Meta Ad Set dayparting schedule (audited)' })
  async updateSchedule(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateScheduleRequestSchema.parse(body);
    return this.campaignsService.updateAdGroupSchedule(id, parsed, ctx);
  }

  @Patch(':id/targeting')
  @ApiOperation({ summary: 'Update Ad Group / Meta Ad Set audience & placements (audited)' })
  async updateTargeting(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateAdGroupTargetingRequestSchema.parse(body);
    return this.campaignsService.updateAdGroupTargeting(id, parsed, ctx);
  }

  @Get(':id/keywords')
  @ApiOperation({ summary: 'List keywords in a Google Ad Group' })
  async listKeywords(@Param('id') id: string) {
    return this.campaignsService.listKeywords(id);
  }

  @Post(':id/keywords')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add keywords to a Google Ad Group (audited)' })
  async addKeywords(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = AddKeywordsRequestSchema.parse(body);
    return this.campaignsService.addKeywords(id, parsed, ctx);
  }
}

@ApiTags('Ads & Creatives')
@ApiBearerAuth()
@Controller('ads')
export class AdsController {
  constructor(private readonly campaignsService: CampaignsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get Ad detail, linked Creative, and Meta quality rankings' })
  async get(@Param('id') id: string) {
    return this.campaignsService.getAd(id);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Pause or activate an individual Ad (guarded + audited)' })
  async updateStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateEntityStatusRequestSchema.parse(body);
    return this.campaignsService.updateAdStatus(id, parsed, ctx);
  }
}

@ApiTags('Ads & Creatives')
@ApiBearerAuth()
@Controller('creatives')
export class CreativesController {
  constructor(private readonly campaignsService: CampaignsService) {}

  @Get()
  @ApiOperation({ summary: 'List creatives in the creative library' })
  async list(@Query() query: Record<string, unknown>) {
    const parsed = CreativesListQuerySchema.parse(query);
    return this.campaignsService.listCreatives(parsed);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new creative asset in the library (audited)' })
  async create(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = CreateCreativeRequestSchema.parse(body);
    return this.campaignsService.createCreative(parsed, ctx);
  }
}

@ApiTags('Keywords')
@ApiBearerAuth()
@Controller('keywords')
export class KeywordsController {
  constructor(private readonly campaignsService: CampaignsService) {}

  @Patch(':id/status')
  @ApiOperation({ summary: 'Pause, activate, or remove a Google Ads keyword (audited)' })
  async updateStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateEntityStatusRequestSchema.parse(body);
    return this.campaignsService.updateKeywordStatus(id, parsed, ctx);
  }
}
