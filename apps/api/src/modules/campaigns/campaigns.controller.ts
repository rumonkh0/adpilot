import {
  ActivateCampaignRequestSchema,
  AddNegativeKeywordsRequestSchema,
  UpdateCampaignBiddingRequestSchema,
  UpdateCampaignBudgetRequestSchema,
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { CampaignWritesService } from './campaign-writes.service';
import { KeywordsService } from './keywords.service';

@ApiTags('Campaigns')
@ApiBearerAuth()
@Controller('campaigns')
export class CampaignsController {
  constructor(
    private readonly campaignWritesService: CampaignWritesService,
    private readonly keywordsService: KeywordsService,
  ) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get campaign detail, ad groups/ad sets, and negative keywords' })
  async get(@Param('id') id: string) {
    return this.campaignWritesService.getCampaign(id);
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
    return this.campaignWritesService.activateCampaign(id, parsed, ctx);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Pause or activate a campaign (guarded + audited)' })
  async updateStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateEntityStatusRequestSchema.parse(body);
    return this.campaignWritesService.updateCampaignStatus(id, parsed, ctx);
  }

  @Patch(':id/budget')
  @ApiOperation({ summary: 'Update campaign daily or lifetime budget (guarded by max cap & maxChangePct + audited)' })
  async updateBudget(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateCampaignBudgetRequestSchema.parse(body);
    return this.campaignWritesService.updateCampaignBudget(id, parsed, ctx);
  }

  @Patch(':id/schedule')
  @ApiOperation({ summary: 'Update campaign ad schedule / dayparting windows (Google Ads, audited)' })
  async updateSchedule(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateScheduleRequestSchema.parse(body);
    return this.campaignWritesService.updateCampaignSchedule(id, parsed, ctx);
  }

  @Patch(':id/bidding')
  @ApiOperation({ summary: 'Update campaign bidding strategy and target CPA / target ROAS (guarded + audited)' })
  async updateBidding(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateCampaignBiddingRequestSchema.parse(body);
    return this.campaignWritesService.updateCampaignBidding(id, parsed, ctx);
  }

  @Get(':id/negative-keywords')
  @ApiOperation({ summary: 'List negative keywords on a Google Ads campaign' })
  async listNegativeKeywords(@Param('id') id: string) {
    return this.keywordsService.listNegativeKeywords(id);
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
    return this.keywordsService.addNegativeKeywords(id, parsed, ctx);
  }

  @Delete(':id/negative-keywords/:negId')
  @ApiOperation({ summary: 'Remove a negative keyword from a Google Ads campaign (audited)' })
  async removeNegativeKeyword(
    @Param('id') id: string,
    @Param('negId') negId: string,
    @ReqContext() ctx: RequestContext,
  ) {
    return this.keywordsService.removeNegativeKeyword(id, negId, ctx);
  }
}
