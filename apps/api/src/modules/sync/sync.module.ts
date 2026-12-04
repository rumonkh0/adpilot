import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { SyncController } from './sync.controller';
import { SyncRepository } from './sync.repository';
import { SyncScheduler } from './sync.scheduler';
import { SyncService } from './sync.service';

@Module({
  imports: [AnalyticsModule, AlertsModule],
  controllers: [SyncController],
  providers: [SyncRepository, SyncService, SyncScheduler],
  exports: [SyncService, SyncRepository],
})
export class SyncModule {}
