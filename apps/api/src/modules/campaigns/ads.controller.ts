import { UpdateEntityStatusRequestSchema } from '@adpilot/shared';
import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { CampaignsService } from './campaigns.service';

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
