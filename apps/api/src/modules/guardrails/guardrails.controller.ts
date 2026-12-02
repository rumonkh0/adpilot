import {
  CreateGuardrailPolicyRequestSchema,
  GuardrailPolicyItem,
  GuardrailsListResponse,
  UpdateGuardrailPolicyRequestSchema,
} from '@adpilot/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../common/auth/roles.decorator';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardrailsService } from './guardrails.service';

@ApiTags('Guardrails')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('guardrails')
export class GuardrailsController {
  constructor(private readonly guardrailsService: GuardrailsService) {}

  @Get()
  @ApiOperation({ summary: 'List all guardrail policies (GLOBAL, PLATFORM, ACCOUNT)' })
  @ApiOkResponse({ description: 'Guardrail policies list.' })
  async list(): Promise<GuardrailsListResponse> {
    return this.guardrailsService.list();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a guardrail policy override (audited)' })
  @ApiCreatedResponse({ description: 'Guardrail policy created.' })
  async create(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<GuardrailPolicyItem> {
    const parsed = CreateGuardrailPolicyRequestSchema.parse(body);
    return this.guardrailsService.create(parsed, ctx);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a guardrail policy (audited; disabling forbidden in LIVE)' })
  @ApiOkResponse({ description: 'Guardrail policy updated.' })
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<GuardrailPolicyItem> {
    const parsed = UpdateGuardrailPolicyRequestSchema.parse(body);
    return this.guardrailsService.update(id, parsed, ctx);
  }
}
