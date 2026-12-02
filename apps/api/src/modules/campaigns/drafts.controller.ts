import {
  ApproveDraftRequestSchema,
  CreateDraftRequestSchema,
  DraftsQuerySchema,
  PublishDraftRequestSchema,
  RejectDraftRequestSchema,
  UpdateDraftRequestSchema,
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
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { DraftPublisherService } from './draft-publisher.service';
import { DraftsService } from './drafts.service';

@ApiTags('Drafts')
@ApiBearerAuth()
@Controller('drafts')
export class DraftsController {
  constructor(
    private readonly draftsService: DraftsService,
    private readonly draftPublisherService: DraftPublisherService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new campaign, ad group/ad set, or ad draft' })
  @ApiCreatedResponse({ description: 'Draft created in DRAFT state.' })
  async create(@Body() body: unknown, @ReqContext() ctx: RequestContext) {
    const parsed = CreateDraftRequestSchema.parse(body);
    return this.draftsService.createDraft(parsed, ctx);
  }

  @Get()
  @ApiOperation({ summary: 'List drafts with optional status/kind/account filters' })
  @ApiOkResponse({ description: 'Paginated drafts list.' })
  async list(@Query() query: Record<string, unknown>) {
    const parsed = DraftsQuerySchema.parse(query);
    return this.draftsService.listDrafts(parsed);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full draft detail including validation & guardrail results' })
  @ApiOkResponse({ description: 'Full draft detail.' })
  async get(@Param('id') id: string) {
    return this.draftsService.getDraft(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a DRAFT or VALIDATED draft (optimistic version lock)' })
  @ApiOkResponse({ description: 'Updated draft (reset to DRAFT).' })
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = UpdateDraftRequestSchema.parse(body);
    return this.draftsService.updateDraft(id, parsed, ctx);
  }

  @Post(':id/validate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run platform validate-only and guardrail checks on a draft' })
  @ApiOkResponse({ description: 'Validation & guardrail report.' })
  async validate(@Param('id') id: string, @ReqContext() ctx: RequestContext) {
    return this.draftsService.validateDraft(id, ctx);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a validated draft before publishing' })
  @ApiOkResponse({ description: 'Draft moved to APPROVED.' })
  async approve(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = ApproveDraftRequestSchema.parse(body);
    return this.draftsService.approveDraft(id, parsed, ctx);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a draft with a reason' })
  @ApiOkResponse({ description: 'Draft moved to REJECTED.' })
  async reject(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = RejectDraftRequestSchema.parse(body);
    return this.draftsService.rejectDraft(id, parsed, ctx);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish an approved draft to the platform in PAUSED status (idempotent)' })
  @ApiOkResponse({ description: 'Entity created PAUSED on platform.' })
  async publish(
    @Param('id') id: string,
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ) {
    const parsed = PublishDraftRequestSchema.parse(body);
    return this.draftPublisherService.publishDraft(id, parsed, ctx);
  }
}
