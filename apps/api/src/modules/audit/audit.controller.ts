import { AuditLogQuerySchema, AuditLogResponse } from '@adpilot/shared';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from './audit.service';

@ApiTags('Audit')
@ApiBearerAuth()
@Controller('audit-log')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ApiOperation({ summary: 'Browse immutable append-only audit log (read-only)' })
  @ApiOkResponse({ description: 'Paginated audit log entries, newest first.' })
  async list(@Query() query: Record<string, unknown>): Promise<AuditLogResponse> {
    const parsed = AuditLogQuerySchema.parse(query);
    return this.auditService.list(parsed);
  }
}
