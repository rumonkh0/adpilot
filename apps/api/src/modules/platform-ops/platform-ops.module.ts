import { Module } from '@nestjs/common';
import { WritePipelineModule } from '../../common/write-pipeline/write-pipeline.module';
import { ConnectionsModule } from '../connections/connections.module';
import {
  AdvancedFormatsController,
  AudiencesController,
  ConversionsController,
  DiscoveryController,
  MediaAndCreativesOpsController,
} from './platform-ops.controller';
import { PlatformOpsRepository } from './platform-ops.repository';
import { PlatformOpsService } from './platform-ops.service';

@Module({
  imports: [ConnectionsModule, WritePipelineModule],
  controllers: [
    MediaAndCreativesOpsController,
    AudiencesController,
    ConversionsController,
    DiscoveryController,
    AdvancedFormatsController,
  ],
  providers: [PlatformOpsRepository, PlatformOpsService],
  exports: [PlatformOpsService],
})
export class PlatformOpsModule {}
