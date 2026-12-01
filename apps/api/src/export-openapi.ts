import 'reflect-metadata';
import { writeFileSync } from 'fs';
import { resolve } from 'path';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function exportOpenApi(): Promise<void> {
  process.env['SKIP_PRISMA_AUTO_CONNECT'] = 'true';
  process.env['MODE'] = process.env['MODE'] ?? 'demo';

  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');

  const swaggerConfig = new DocumentBuilder()
    .setTitle('AdPilot API')
    .setDescription(
      'Centralized Marketing Operations, Analytics & Guarded Campaign Execution API for Google Ads and Meta Ads',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  const outPath = resolve(__dirname, '../../../docs/openapi.json');
  writeFileSync(outPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

  const paths = Object.keys(document.paths ?? {});
  let operations = 0;
  for (const p of paths) {
    operations += Object.keys(document.paths[p] ?? {}).length;
  }

  process.stdout.write(`Exported OpenAPI 3.0 spec to ${outPath} (${paths.length} paths, ${operations} operations)\n`);
  await app.close();
}

void exportOpenApi();
