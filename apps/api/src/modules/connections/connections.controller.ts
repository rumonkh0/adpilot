import {
  AccountsListResponse,
  ConnectionDiagnostic,
  ConnectionItem,
  ConnectionsListResponse,
  CreateConnectionRequestSchema,
  MarketingConnectionDiagnostic,
  MarketingIntegrationItem,
  MarketingIntegrationsListResponse,
  MarketingProviderSchema,
  PlatformSchema,
  TestConnectionRequestSchema,
  UpdateConnectionRequestSchema,
  UpsertMarketingIntegrationRequestSchema,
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
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../common/auth/roles.decorator';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { ConnectionsService } from './connections.service';

@ApiTags('Connections')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('connections')
export class ConnectionsController {
  constructor(private readonly connectionsService: ConnectionsService) {}

  @Get()
  @ApiOperation({ summary: 'List all platform connections and nested ad accounts (secrets omitted)' })
  @ApiOkResponse({ description: 'Connections list.' })
  async list(): Promise<ConnectionsListResponse> {
    return this.connectionsService.listConnections();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a platform connection (encrypts credentials with AES-256-GCM)' })
  @ApiCreatedResponse({ description: 'Connection created without returning raw credentials.' })
  async create(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<ConnectionItem> {
    const parsed = CreateConnectionRequestSchema.parse(body);
    return this.connectionsService.createConnection(parsed, ctx);
  }

  @Get('marketing')
  @ApiOperation({ summary: 'List GA4 and Search Console integration configurations (secrets omitted)' })
  @ApiOkResponse({ description: 'Marketing integrations list.' })
  async listMarketing(): Promise<MarketingIntegrationsListResponse> {
    return this.connectionsService.listMarketingIntegrations();
  }

  @Put('marketing/:provider')
  @ApiOperation({ summary: 'Save GA4 or GSC property ID, mode, and encrypted OAuth credentials' })
  @ApiOkResponse({ description: 'Updated marketing integration.' })
  async upsertMarketing(
    @Param('provider') rawProvider: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<MarketingIntegrationItem> {
    const provider = MarketingProviderSchema.parse(rawProvider.toUpperCase());
    const parsed = UpsertMarketingIntegrationRequestSchema.parse(body);
    return this.connectionsService.upsertMarketingIntegration(provider, parsed, ctx);
  }

  @Post('marketing/:provider/test')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Test GA4 or GSC OAuth2 connectivity and property permissions' })
  @ApiOkResponse({ description: 'Marketing integration diagnostic report.' })
  async testMarketing(
    @Param('provider') rawProvider: string,
  ): Promise<MarketingConnectionDiagnostic> {
    const provider = MarketingProviderSchema.parse(rawProvider.toUpperCase());
    return this.connectionsService.testMarketingIntegration(provider);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update connection metadata or rotate encrypted credentials' })
  @ApiOkResponse({ description: 'Updated connection.' })
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<ConnectionItem> {
    const parsed = UpdateConnectionRequestSchema.parse(body);
    return this.connectionsService.updateConnection(id, parsed, ctx);
  }

  @Post(':platform/test')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Test platform connection health, scopes, and account visibility' })
  @ApiOkResponse({ description: 'Connection diagnostic report.' })
  async test(
    @Param('platform') rawPlatform: string,
    @Body() body: unknown,
  ): Promise<ConnectionDiagnostic> {
    const platform = PlatformSchema.parse(rawPlatform.toUpperCase());
    const parsed = TestConnectionRequestSchema.parse(body ?? {});
    return this.connectionsService.testConnection(platform, parsed);
  }
}

@ApiTags('Connections')
@ApiBearerAuth()
@Controller('accounts')
export class AccountsController {
  constructor(private readonly connectionsService: ConnectionsService) {}

  @Get()
  @ApiOperation({ summary: 'List all synced ad accounts across platforms' })
  @ApiOkResponse({ description: 'Ad accounts list.' })
  async list(@Query('platform') rawPlatform?: string): Promise<AccountsListResponse> {
    const platform = rawPlatform ? PlatformSchema.parse(rawPlatform.toUpperCase()) : undefined;
    return this.connectionsService.listAccounts(platform);
  }
}
