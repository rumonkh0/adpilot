import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { APP_ENV_CONFIG, AppEnvConfig } from './common/config/env.config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  configureApp(app);

  const envConfig = app.get<AppEnvConfig>(APP_ENV_CONFIG);
  await app.listen(envConfig.APP_PORT);
}

void bootstrap();
