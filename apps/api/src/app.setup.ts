import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { GlobalExceptionFilter } from './common/errors/global-exception.filter';
import { httpLoggerMiddleware } from './common/request-id/http-logger.middleware';
import { requestIdMiddleware } from './common/request-id/request-id.middleware';
import { BigIntDecimalInterceptor } from './common/serialization/bigint-decimal.interceptor';

export function configureApp(app: INestApplication): void {
  app.use(requestIdMiddleware);
  app.use(httpLoggerMiddleware);
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new BigIntDecimalInterceptor());
  const rawCorsOrigins = process.env['CORS_ORIGINS']?.trim();
  const corsOrigin =
    rawCorsOrigins && rawCorsOrigins.length > 0
      ? rawCorsOrigins.split(',').map((o) => o.trim()).filter(Boolean)
      : true;
  app.enableCors({
    origin: corsOrigin,
    exposedHeaders: ['x-request-id'],
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('AdPilot API')
    .setDescription('Centralized Marketing Operations & Analytics API for Google Ads and Meta Ads')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);
}
