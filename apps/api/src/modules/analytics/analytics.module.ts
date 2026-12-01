import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsRepository } from './analytics.repository';
import { AnalyticsService } from './analytics.service';
import { Phase2AnalyticsController } from './phase2-analytics.controller';
import { Phase2AnalyticsRepository } from './phase2-analytics.repository';
import { Phase2AnalyticsService } from './phase2-analytics.service';

@Module({
  controllers: [AnalyticsController, Phase2AnalyticsController],
  providers: [
    AnalyticsRepository,
    AnalyticsService,
    Phase2AnalyticsRepository,
    Phase2AnalyticsService,
  ],
  exports: [
    AnalyticsService,
    AnalyticsRepository,
    Phase2AnalyticsService,
    Phase2AnalyticsRepository,
  ],
})
export class AnalyticsModule {}
