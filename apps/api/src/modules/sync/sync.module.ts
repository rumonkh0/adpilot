import { Module } from '@nestjs/common';
import { SyncController } from './sync.controller';
import { SyncRepository } from './sync.repository';
import { SyncScheduler } from './sync.scheduler';
import { SyncService } from './sync.service';

@Module({
  controllers: [SyncController],
  providers: [SyncRepository, SyncService, SyncScheduler],
  exports: [SyncService, SyncRepository],
})
export class SyncModule {}
