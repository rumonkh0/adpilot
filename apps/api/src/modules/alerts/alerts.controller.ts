import {
  AlertItem,
  AlertsQuerySchema,
  AlertsResponse,
  UpdateAlertRequestSchema,
} from '@adpilot/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AlertsService } from './alerts.service';

@ApiTags('Alerts')
@ApiBearerAuth()
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  @Get()
  @ApiOperation({ summary: 'List deduplicated performance and anomaly alerts' })
  @ApiOkResponse({ description: 'Paginated alerts list.' })
  async list(@Query() query: Record<string, unknown>): Promise<AlertsResponse> {
    const parsed = AlertsQuerySchema.parse(query);
    return this.alertsService.list(parsed);
  }

  @Post('detect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run anomaly, fatigue, and budget-limited alert detectors' })
  @ApiOkResponse({ description: 'Number of alerts detected/refreshed.' })
  async detect(
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<{ detected: number }> {
    return this.alertsService.detectAndUpsertAlerts(from, to);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Acknowledge or resolve an alert' })
  @ApiOkResponse({ description: 'Updated alert.' })
  async update(@Param('id') id: string, @Body() body: unknown): Promise<AlertItem> {
    const parsed = UpdateAlertRequestSchema.parse(body);
    return this.alertsService.updateStatus(id, parsed);
  }
}
