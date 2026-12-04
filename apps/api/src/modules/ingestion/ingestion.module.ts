import { Module } from '@nestjs/common';
import { WebhookAuthGuard } from '../../common/auth/webhook-auth.guard';
import { PlatformOpsModule } from '../platform-ops/platform-ops.module';
import { IngestionController } from './ingestion.controller';
import { IngestionRepository } from './ingestion.repository';
import { IngestionService } from './ingestion.service';
import { ProductsController } from './products.controller';

@Module({
  imports: [PlatformOpsModule],
  controllers: [IngestionController, ProductsController],
  providers: [WebhookAuthGuard, IngestionRepository, IngestionService],
  exports: [IngestionService],
})
export class IngestionModule {}
