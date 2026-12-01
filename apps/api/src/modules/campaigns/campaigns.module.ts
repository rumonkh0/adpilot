import { Module } from '@nestjs/common';
import { GuardrailsModule } from '../guardrails/guardrails.module';
import {
  AdGroupsController,
  AdsController,
  CampaignsController,
  CreativesController,
  DraftsController,
  KeywordsController,
} from './campaigns.controller';
import { CampaignsRepository } from './campaigns.repository';
import { CampaignsService } from './campaigns.service';

@Module({
  imports: [GuardrailsModule],
  controllers: [
    DraftsController,
    CampaignsController,
    AdGroupsController,
    AdsController,
    CreativesController,
    KeywordsController,
  ],
  providers: [CampaignsRepository, CampaignsService],
  exports: [CampaignsService],
})
export class CampaignsModule {}
