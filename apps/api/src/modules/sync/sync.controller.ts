import {
  RunSyncRequestSchema,
  RunSyncResponse,
  SyncCursorsQuerySchema,
  SyncCursorsResponse,
  SyncRunsQuerySchema,
  SyncRunsResponse,
} from '@adpilot/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SyncService } from './sync.service';

@ApiTags('Sync')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post('run')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Trigger manual sync jobs for a connection' })
  @ApiAcceptedResponse({ description: 'Sync jobs executed and run IDs returned.' })
  async runSync(@Body() body: unknown): Promise<RunSyncResponse> {
    const parsed = RunSyncRequestSchema.parse(body);
    return this.syncService.runSync(parsed);
  }

  @Get('runs')
  @ApiOperation({ summary: 'List historical sync runs with cursor pagination' })
  @ApiOkResponse({ description: 'Paginated sync run history.' })
  async listRuns(@Query() query: Record<string, unknown>): Promise<SyncRunsResponse> {
    const parsed = SyncRunsQuerySchema.parse(query);
    return this.syncService.listSyncRuns(parsed);
  }

  @Get('cursors')
  @ApiOperation({ summary: 'List sync watermarks (lastSuccessfulDate) per connection and job' })
  @ApiOkResponse({ description: 'Sync cursors list.' })
  async listCursors(@Query() query: Record<string, unknown>): Promise<SyncCursorsResponse> {
    const parsed = SyncCursorsQuerySchema.parse(query);
    return this.syncService.listSyncCursors(parsed.connectionId);
  }
}
