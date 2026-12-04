import { Module } from '@nestjs/common';
import { BudgetsController } from './budgets.controller';
import { ExchangeRatesController } from './exchange-rates.controller';
import { GuardrailsController } from './guardrails.controller';
import { GuardrailsRepository } from './guardrails.repository';
import { GuardrailsService } from './guardrails.service';

@Module({
  controllers: [GuardrailsController, ExchangeRatesController, BudgetsController],
  providers: [GuardrailsRepository, GuardrailsService],
  exports: [GuardrailsService],
})
export class GuardrailsModule {}
