import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AdaptersModule } from './adapters/adapters.module';
import { ApiTokenGuard } from './common/auth/api-token.guard';
import { RolesGuard } from './common/auth/roles.guard';
import { APP_ENV_CONFIG, validateEnvConfig } from './common/config/env.config';
import { AlertsModule } from './modules/alerts/alerts.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AnnotationsModule } from './modules/annotations/annotations.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { ConnectionsModule } from './modules/connections/connections.module';
import { GuardrailsModule } from './modules/guardrails/guardrails.module';
import { HealthModule } from './modules/health/health.module';
import { IngestionModule } from './modules/ingestion/ingestion.module';
import { PlatformOpsModule } from './modules/platform-ops/platform-ops.module';
import { RecommendationsModule } from './modules/recommendations/recommendations.module';
import { SyncModule } from './modules/sync/sync.module';
import { PrismaModule } from './prisma/prisma.module';

@Global()
@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    AdaptersModule,
    AuditModule,
    ConnectionsModule,
    GuardrailsModule,
    HealthModule,
    SyncModule,
    AnalyticsModule,
    AlertsModule,
    AnnotationsModule,
    CampaignsModule,
    PlatformOpsModule,
    IngestionModule,
    RecommendationsModule,
  ],
  providers: [
    {
      provide: APP_ENV_CONFIG,
      useFactory: () => validateEnvConfig(process.env),
    },
    {
      provide: APP_GUARD,
      useClass: ApiTokenGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
  exports: [APP_ENV_CONFIG],
})
export class AppModule {}
