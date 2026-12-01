import { Module } from '@nestjs/common';
import { GuardrailsController } from './guardrails.controller';
import { GuardrailsRepository } from './guardrails.repository';
import { GuardrailsService } from './guardrails.service';

@Module({
  controllers: [GuardrailsController],
  providers: [GuardrailsRepository, GuardrailsService],
  exports: [GuardrailsService],
})
export class GuardrailsModule {}
