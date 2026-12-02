import { UpdateEntityStatusRequestSchema } from '@adpilot/shared';
import { Body, Controller, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { KeywordsService } from './keywords.service';

@ApiTags('Keywords')
@ApiBearerAuth()
@Controller('keywords')
export class KeywordsController {
  constructor(private readonly keywordsService: KeywordsService) {}

  @Patch(':id/status')
  @ApiOperation({ summary: 'Pause, activate, or remove a Google Ads keyword (audited)' })
  async updateStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateEntityStatusRequestSchema.parse(body);
    return this.keywordsService.updateKeywordStatus(id, parsed, ctx);
  }
}
