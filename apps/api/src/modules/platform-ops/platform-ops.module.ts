import { Module } from '@nestjs/common';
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
  imports: [ConnectionsModule],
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
