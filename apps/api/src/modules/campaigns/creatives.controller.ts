import { CreateCreativeRequestSchema, CreativesListQuerySchema } from '@adpilot/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { CreativesService } from './creatives.service';

@ApiTags('Ads & Creatives')
@ApiBearerAuth()
@Controller('creatives')
export class CreativesController {
  constructor(private readonly creativesService: CreativesService) {}

  @Get()
  @ApiOperation({ summary: 'List creatives in the creative library' })
  async list(@Query() query: Record<string, unknown>) {
    const parsed = CreativesListQuerySchema.parse(query);
    return this.creativesService.listCreatives(parsed);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new creative asset in the library (audited)' })
  async create(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = CreateCreativeRequestSchema.parse(body);
    return this.creativesService.createCreative(parsed, ctx);
  }
}
