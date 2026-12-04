import {
  IngestOrdersRequestSchema,
  IngestOrdersResponse,
  IngestWebsiteLeadsRequestSchema,
  IngestWebsiteLeadsResponse,
  UpdateOrderStatusRequestSchema,
  UpdateOrderStatusResponse,
  WebsiteLeadsListResponse,
  WebsiteLeadsQuerySchema,
} from '@adpilot/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/auth/public.decorator';
import { WebhookAuthGuard } from '../../common/auth/webhook-auth.guard';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { IngestionService } from './ingestion.service';

@ApiTags('Webhooks & First-Party Ingestion')
@Controller('webhooks')
export class IngestionController {
  constructor(private readonly ingestionService: IngestionService) {}

  @Post('orders')
  @Public()
  @UseGuards(WebhookAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'X-Webhook-Signature',
    required: false,
    description: 'HMAC-SHA256 signature (`sha256=<hex>`) signed with WEBHOOK_SECRET (or use Bearer token)',
  })
  @ApiOperation({
    summary:
      'Idempotently ingest first-party orders, customers (SHA-256 hashed PII), and touchpoints from the business storefront, with optional CAPI/Enhanced Conversions forwarding',
  })
  @ApiOkResponse({ description: 'Orders, customers, and touchpoints upserted.' })
  async ingestOrders(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<IngestOrdersResponse> {
    const parsed = IngestOrdersRequestSchema.parse(body);
    return this.ingestionService.ingestOrders(parsed, ctx);
  }

  @Patch('orders/:externalId')
  @Public()
  @UseGuards(WebhookAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'X-Webhook-Signature',
    required: false,
    description: 'HMAC-SHA256 signature (`sha256=<hex>`) signed with WEBHOOK_SECRET (or use Bearer token)',
  })
  @ApiOperation({
    summary: 'Update order lifecycle status (e.g. CANCELLED, REFUNDED) and recalculate recognized net revenue & gross profit',
  })
  @ApiOkResponse({ description: 'Order status updated.' })
  async updateOrderStatus(
    @Param('externalId') externalId: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<UpdateOrderStatusResponse> {
    const parsed = UpdateOrderStatusRequestSchema.parse(body);
    return this.ingestionService.updateOrderStatus(externalId, parsed, ctx);
  }

  @Post('leads')
  @Public()
  @UseGuards(WebhookAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'X-Webhook-Signature',
    required: false,
    description: 'HMAC-SHA256 signature (`sha256=<hex>`) signed with WEBHOOK_SECRET (or use Bearer token)',
  })
  @ApiOperation({
    summary:
      'Idempotently ingest first-party website lead form submissions (SHA-256 hashed PII), with optional CAPI/Enhanced Conversions forwarding',
  })
  @ApiOkResponse({ description: 'Website leads upserted.' })
  async ingestLeads(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<IngestWebsiteLeadsResponse> {
    const parsed = IngestWebsiteLeadsRequestSchema.parse(body);
    return this.ingestionService.ingestLeads(parsed, ctx);
  }

  @Get('leads')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List ingested first-party website leads (strictly omits raw PII)',
  })
  @ApiOkResponse({ description: 'Paginated website leads list.' })
  async listLeads(@Query() query: Record<string, unknown>): Promise<WebsiteLeadsListResponse> {
    const parsed = WebsiteLeadsQuerySchema.parse(query);
    return this.ingestionService.listWebsiteLeads(parsed);
  }
}
