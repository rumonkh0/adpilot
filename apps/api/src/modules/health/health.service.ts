import { HealthResponse, HealthResponseSchema } from '@adpilot/shared';
import { Inject, Injectable } from '@nestjs/common';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';

@Injectable()
export class HealthService {
  constructor(@Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig) {}

  getLiveness(): HealthResponse {
    return HealthResponseSchema.parse({
      status: 'ok',
      mode: this.envConfig.MODE,
      version: '0.1.0',
      time: new Date().toISOString(),
    });
  }
}
