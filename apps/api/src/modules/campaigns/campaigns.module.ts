import { Module } from '@nestjs/common';
import { WritePipelineModule } from '../../common/write-pipeline/write-pipeline.module';
import { GuardrailsModule } from '../guardrails/guardrails.module';
import { AdGroupWritesService } from './ad-group-writes.service';
import { AdGroupsController } from './ad-groups.controller';
import { AdWritesService } from './ad-writes.service';
import { AdsController } from './ads.controller';
import { CampaignWritesService } from './campaign-writes.service';
import { CampaignsController } from './campaigns.controller';
import { CampaignsRepository } from './campaigns.repository';
import { CreativesController } from './creatives.controller';
import { CreativesService } from './creatives.service';
import { DraftPublisherService } from './draft-publisher.service';
import { DraftsController } from './drafts.controller';
import { DraftsService } from './drafts.service';
import { KeywordsController } from './keywords.controller';
import { KeywordsService } from './keywords.service';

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
  providers: [
    CampaignsRepository,
    DraftsService,
    DraftPublisherService,
    CampaignWritesService,
    AdGroupWritesService,
    AdWritesService,
    KeywordsService,
    CreativesService,
  ],
  exports: [DraftsService],
})
export class CampaignsModule {}
