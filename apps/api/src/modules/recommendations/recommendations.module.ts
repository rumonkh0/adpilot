import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsRepository } from './recommendations.repository';
import { RecommendationsService } from './recommendations.service';

@Module({
  imports: [AnalyticsModule, CampaignsModule],
  controllers: [RecommendationsController],
  providers: [RecommendationsRepository, RecommendationsService],
  exports: [RecommendationsService],
})
export class RecommendationsModule {}
