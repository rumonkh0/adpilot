import {
  ExchangeRateItem,
  ExchangeRatesListResponse,
  UpsertExchangeRateRequestSchema,
} from '@adpilot/shared';
import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/auth/roles.decorator';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardrailsService } from './guardrails.service';

@ApiTags('Settings & Exchange Rates')
@ApiBearerAuth()
@Controller('settings/exchange-rates')
export class ExchangeRatesController {
  constructor(private readonly guardrailsService: GuardrailsService) {}

  @Get()
  @ApiOperation({ summary: 'List configured multi-currency FX rates and workspace reporting currency' })
  @ApiOkResponse({ description: 'Exchange rates list.' })
  async list(): Promise<ExchangeRatesListResponse> {
    return this.guardrailsService.listExchangeRates();
  }

  @Put()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create or update a currency conversion rate (audited)' })
  @ApiOkResponse({ description: 'Exchange rate saved.' })
  async upsert(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<ExchangeRateItem> {
    const parsed = UpsertExchangeRateRequestSchema.parse(body);
    return this.guardrailsService.upsertExchangeRate(parsed, ctx);
  }
}
