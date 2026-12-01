import {
  CreateDraftFromRecommendationResponse,
  RecommendationsQuerySchema,
  RecommendationsResponse,
} from '@adpilot/shared';
import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { RecommendationsService } from './recommendations.service';

@ApiTags('AI & Optimization Recommendations')
@ApiBearerAuth()
@Controller('ai')
export class RecommendationsController {
  constructor(private readonly recommendationsService: RecommendationsService) {}

  @Get('recommendations')
  @ApiOperation({
    summary:
      'Generate ranked deterministic optimization proposals across Budget Reallocation, Search-Term Waste, Creative Fatigue, SEO Cannibalization, and Funnel Drop-Off',
  })
  @ApiOkResponse({ description: 'Ranked recommendations list.' })
  async list(@Query() query: Record<string, unknown>): Promise<RecommendationsResponse> {
    const parsed = RecommendationsQuerySchema.parse(query);
    return this.recommendationsService.listRecommendations(parsed);
  }

  @Post('recommendations/:id/create-draft')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Convert an actionable recommendation into a standard guarded Draft (still requires Validate -> Guardrails -> Approve -> Publish PAUSED)',
  })
  @ApiCreatedResponse({ description: 'Guarded draft created from recommendation.' })
  async createDraft(
    @Param('id') id: string,
    @Query() query: Record<string, unknown>,
    @ReqContext() ctx: RequestContext,
  ): Promise<CreateDraftFromRecommendationResponse> {
    const parsed = RecommendationsQuerySchema.parse(query);
    return this.recommendationsService.createDraftFromRecommendation(id, parsed, ctx);
  }
}
