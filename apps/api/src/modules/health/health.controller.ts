import { HealthConnectionsResponse, HealthResponse } from '@adpilot/shared';
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/auth/public.decorator';
import { ConnectionsService } from '../connections/connections.service';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly healthService: HealthService,
    private readonly connectionsService: ConnectionsService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness probe (public)' })
  @ApiOkResponse({ description: 'Service liveness status, mode, version, and UTC timestamp.' })
  getHealth(): HealthResponse {
    return this.healthService.getLiveness();
  }

  @Get('connections')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Platform connection diagnostics, scopes, last sync, and whatToFix' })
  @ApiOkResponse({ description: 'Aggregated connection diagnostics report.' })
  async getConnectionsHealth(): Promise<HealthConnectionsResponse> {
    return this.connectionsService.getHealthDiagnostics();
  }

  @Get('auth-check')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify Bearer API token authentication' })
  @ApiOkResponse({ description: 'Token is valid.' })
  checkAuth(): { authenticated: true } {
    return { authenticated: true };
  }
}
