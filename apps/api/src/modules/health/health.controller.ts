import { HealthResponse } from '@adpilot/shared';
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/auth/public.decorator';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness probe (public)' })
  @ApiOkResponse({ description: 'Service liveness status, mode, version, and UTC timestamp.' })
  getHealth(): HealthResponse {
    return this.healthService.getLiveness();
  }

  @Get('auth-check')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify Bearer API token authentication' })
  @ApiOkResponse({ description: 'Token is valid.' })
  checkAuth(): { authenticated: true } {
    return { authenticated: true };
  }
}
