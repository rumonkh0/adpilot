import { Module } from '@nestjs/common';
import { WritePipelineModule } from '../../common/write-pipeline/write-pipeline.module';
import { GuardrailsModule } from '../guardrails/guardrails.module';
import { AdGroupsController } from './ad-groups.controller';
import { AdsController } from './ads.controller';
import { CampaignsController } from './campaigns.controller';
import { CampaignsRepository } from './campaigns.repository';
import { CampaignsService } from './campaigns.service';
import { CreativesController } from './creatives.controller';
import { DraftsController } from './drafts.controller';
import { KeywordsController } from './keywords.controller';

@Module({
  imports: [GuardrailsModule, WritePipelineModule],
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
