import {
  BudgetPlanItem,
  BudgetsListResponse,
  UpsertBudgetPlanRequestSchema,
  YearMonthSchema,
} from '@adpilot/shared';
import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/auth/roles.decorator';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardrailsService } from './guardrails.service';

@ApiTags('Settings & Budget Plans')
@ApiBearerAuth()
@Controller('settings/budgets')
export class BudgetsController {
  constructor(private readonly guardrailsService: GuardrailsService) {}

  @Get()
  @ApiOperation({ summary: 'List configured monthly budget plans, billing VAT, and target margins' })
  @ApiOkResponse({ description: 'Monthly budget plans list.' })
  async list(@Query('yearMonth') yearMonth?: string): Promise<BudgetsListResponse> {
    const parsedMonth = yearMonth !== undefined ? YearMonthSchema.parse(yearMonth) : undefined;
    return this.guardrailsService.listBudgetPlans(parsedMonth);
  }

  @Put()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create or update a monthly budget & VAT plan (audited, ADMIN only)' })
  @ApiOkResponse({ description: 'Monthly budget plan saved.' })
  async upsert(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<BudgetPlanItem> {
    const parsed = UpsertBudgetPlanRequestSchema.parse(body);
    return this.guardrailsService.upsertBudgetPlan(parsed, ctx);
  }
}
