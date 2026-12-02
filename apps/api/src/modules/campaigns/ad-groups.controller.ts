import {
  AddKeywordsRequestSchema,
  UpdateAdGroupBudgetRequestSchema,
  UpdateAdGroupTargetingRequestSchema,
  UpdateEntityStatusRequestSchema,
  UpdateScheduleRequestSchema,
} from '@adpilot/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { AdGroupWritesService } from './ad-group-writes.service';
import { KeywordsService } from './keywords.service';

@ApiTags('Ad Groups / Ad Sets')
@ApiBearerAuth()
@Controller('ad-groups')
export class AdGroupsController {
  constructor(
    private readonly adGroupWritesService: AdGroupWritesService,
    private readonly keywordsService: KeywordsService,
  ) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get Google Ad Group or Meta Ad Set detail' })
  async get(@Param('id') id: string) {
    return this.adGroupWritesService.getAdGroup(id);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Pause or activate an Ad Group / Meta Ad Set (guarded + audited)' })
  async updateStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateEntityStatusRequestSchema.parse(body);
    return this.adGroupWritesService.updateAdGroupStatus(id, parsed, ctx);
  }

  @Patch(':id/budget')
  @ApiOperation({ summary: 'Update Ad Group / Meta Ad Set daily/lifetime budget or bid (guarded + audited)' })
  async updateBudget(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateAdGroupBudgetRequestSchema.parse(body);
    return this.adGroupWritesService.updateAdGroupBudget(id, parsed, ctx);
  }

  @Patch(':id/schedule')
  @ApiOperation({ summary: 'Update Meta Ad Set dayparting schedule (audited)' })
  async updateSchedule(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateScheduleRequestSchema.parse(body);
    return this.adGroupWritesService.updateAdGroupSchedule(id, parsed, ctx);
  }

  @Patch(':id/targeting')
  @ApiOperation({ summary: 'Update Ad Group / Meta Ad Set audience & placements (audited)' })
  async updateTargeting(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateAdGroupTargetingRequestSchema.parse(body);
    return this.adGroupWritesService.updateAdGroupTargeting(id, parsed, ctx);
  }

  @Get(':id/keywords')
  @ApiOperation({ summary: 'List keywords in a Google Ad Group' })
  async listKeywords(@Param('id') id: string) {
    return this.keywordsService.listKeywords(id);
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
    return this.keywordsService.addKeywords(id, parsed, ctx);
  }
}
