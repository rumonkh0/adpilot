import { CreateCreativeRequestSchema, CreativesListQuerySchema } from '@adpilot/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { CampaignsService } from './campaigns.service';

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
