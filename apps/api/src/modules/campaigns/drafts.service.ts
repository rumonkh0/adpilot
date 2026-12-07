import {
  ApproveDraftRequest,
  CreateDraftRequest,
  DbMode,
  DraftDetail,
  DraftsListResponse,
  DraftsQuery,
  DraftSummary,
  DraftValidateResponse,
  RejectDraftRequest,
  UpdateDraftRequest,
} from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { Draft, Prisma } from '@prisma/client';
import {
  InvalidStateError,
  NotFoundError,
  PlatformValidationError,
} from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { GuardedWriteExecutor } from '../../common/write-pipeline/guarded-write.executor';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { GuardrailsService } from '../guardrails/guardrails.service';
import { CampaignsRepository } from './campaigns.repository';
import {
  resolveAdCreativeInPayload,
  resolveNestedCreativesInPayload,
} from './draft-creative-resolver';
import { evaluateDraftBudgetGuardrail } from './draft-budget-guardrail';

function mapDraftSummary(d: Draft): DraftSummary {
  const legacyPartialCampaignId = !d.externalRef && d.platform === 'META' &&
    d.kind === 'CAMPAIGN' && d.status === 'FAILED'
    ? d.errorMessage?.match(
        /^Check the provider for partially created or updated resources before creating a replacement\. Meta created paused campaign (\d+) before a child operation failed\./,
      )?.[1]
    : undefined;
  return {
    id: d.id,
    accountId: d.accountId,
    platform: d.platform,
    kind: d.kind,
    status: d.status,
    version: d.version,
    externalRef: d.externalRef ?? legacyPartialCampaignId ?? null,
    createdBy: d.createdBy,
    createdByUserId: d.createdByUserId,
    approvedBy: d.approvedBy,
    approvedByUserId: d.approvedByUserId,
    publishedAt: d.publishedAt ? d.publishedAt.toISOString() : null,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

function mapDraftDetail(d: Draft): DraftDetail {
  return {
    ...mapDraftSummary(d),
    payload: (d.payload as Record<string, unknown>) ?? {},
    validationResult:
      typeof d.validationResult === 'object' && d.validationResult !== null
        ? (d.validationResult as Record<string, unknown>)
        : null,
    guardrailResult:
      typeof d.guardrailResult === 'object' && d.guardrailResult !== null
        ? (d.guardrailResult as Record<string, unknown>)
        : null,
    errorMessage: d.errorMessage,
  };
}

@Injectable()
export class DraftsService {
  constructor(
    private readonly repo: CampaignsRepository,
    private readonly adapterResolver: ConnectionAdapterResolver,
    private readonly guardrailsService: GuardrailsService,
    private readonly writeExecutor: GuardedWriteExecutor,
  ) {}

  async createDraft(body: CreateDraftRequest, ctx: RequestContext): Promise<DraftSummary> {
    const account = await this.repo.findAccountWithConnection(body.accountId);
    if (!account) {
      throw new NotFoundError(`AdAccount ${body.accountId} was not found.`);
    }

    const created = await this.writeExecutor.run({
      action: 'draft.create',
      entity: {
        entityType: 'DRAFT',
        platform: account.platform,
        mode: account.connection.mode as DbMode,
      },
      ctx,
      execute: async () =>
        this.repo.createDraft({
          accountId: account.id,
          platform: account.platform,
          kind: body.kind,
          payload: body.payload as Prisma.InputJsonValue,
          createdBy: ctx.actor,
          createdByUserId: ctx.actorUserId ?? null,
        }),
      resolveSuccessEntity: (draft) => ({ entityId: draft.id, draftId: draft.id }),
      after: (draft) => ({ kind: draft.kind, status: draft.status, payload: body.payload }),
    });

    return mapDraftSummary(created);
  }

  async listDrafts(query: DraftsQuery): Promise<DraftsListResponse> {
    const { items, nextCursor } = await this.repo.listDrafts(query);
    return {
      data: items.map(mapDraftSummary),
      nextCursor,
    };
  }

  async getDraft(id: string): Promise<DraftDetail> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }
    return mapDraftDetail(draft);
  }

  async updateDraft(
    id: string,
    body: UpdateDraftRequest,
    ctx: RequestContext,
  ): Promise<DraftDetail> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    if (draft.status !== 'DRAFT' && draft.status !== 'VALIDATED') {
      throw new InvalidStateError(
        `Draft in status ${draft.status} cannot be edited. Allowed states: DRAFT, VALIDATED.`,
        { status: draft.status },
      );
    }

    const updated = await this.writeExecutor.run({
      action: 'draft.update',
      entity: {
        entityType: 'DRAFT',
        entityId: draft.id,
        platform: draft.platform,
        mode: draft.account.connection.mode as DbMode,
        draftId: draft.id,
      },
      ctx,
      before: { status: draft.status, version: draft.version, payload: draft.payload },
      execute: async () =>
        this.repo.updateDraftWithVersion(id, body.version, {
          status: 'DRAFT',
          payload: body.payload as Prisma.InputJsonValue,
          validationResult: Prisma.JsonNull,
          guardrailResult: Prisma.JsonNull,
          errorMessage: null,
        }),
      after: (row) => ({ status: row.status, version: row.version, payload: body.payload }),
    });

    return mapDraftDetail(updated);
  }

  async validateDraft(id: string, ctx: RequestContext): Promise<DraftValidateResponse> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    if (draft.status !== 'DRAFT' && draft.status !== 'VALIDATED') {
      throw new InvalidStateError(
        `Draft in status ${draft.status} cannot be validated.`,
        { status: draft.status },
      );
    }

    const mode = draft.account.connection.mode as DbMode;
    const adapter = this.adapterResolver.forConnection(draft.account.connection);
    const rawPayload = (draft.payload as Record<string, unknown>) ?? {};
    const basePayload: Record<string, unknown> = {
      ...rawPayload,
      currency: draft.account.currency,
    };
    const payload =
      draft.kind === 'AD'
        ? await resolveAdCreativeInPayload(this.repo, basePayload)
        : await resolveNestedCreativesInPayload(this.repo, basePayload);

    // 1. Platform validate-only check (pure, no side effects)
    const validation = await adapter.validateDraft({
      accountExternalId: draft.account.externalId,
      platform: draft.platform,
      kind: draft.kind,
      payload,
    });

    // 2. Guardrail checks (daily or lifetime budget cap, % delta for BUDGET_CHANGE, & currency match)
    let currentBudgetMicros: bigint | null = null;
    if (draft.kind === 'BUDGET_CHANGE' && typeof payload['campaignId'] === 'string') {
      const targetCampaign = await this.repo.findCampaignById(payload['campaignId']);
      if (targetCampaign && targetCampaign.accountId === draft.accountId) {
        currentBudgetMicros =
          payload['lifetimeBudgetMicros'] !== undefined
            ? targetCampaign.lifetimeBudgetMicros
            : targetCampaign.dailyBudgetMicros;
      }
    }

    const guardrailEval = await evaluateDraftBudgetGuardrail(
      this.guardrailsService,
      draft,
      payload,
      currentBudgetMicros,
    );

    return this.writeExecutor.run({
      action: 'draft.validate',
      entity: {
        entityType: 'DRAFT',
        entityId: draft.id,
        platform: draft.platform,
        mode,
        draftId: draft.id,
      },
      ctx,
      before: { status: draft.status },
      guard: async () => {
        if (validation.valid && !guardrailEval.passed) {
          return {
            passed: false,
            reason: guardrailEval.blockingReason ?? 'Blocked by guardrail policy.',
            details: guardrailEval.blockingDetails,
            blockedAfter: { guardrail: guardrailEval.checks },
          };
        }
        return { passed: true };
      },
      onBlocked: async () => {
        await this.repo.updateDraftWithVersion(draft.id, draft.version, {
          status: 'DRAFT',
          validationResult: validation as unknown as Prisma.InputJsonValue,
          guardrailResult: {
            passed: false,
            checks: guardrailEval.checks,
          } as unknown as Prisma.InputJsonValue,
        });
      },
      execute: async () => {
        if (!validation.valid) {
          const updated = await this.repo.updateDraftWithVersion(draft.id, draft.version, {
            status: 'DRAFT',
            validationResult: validation as unknown as Prisma.InputJsonValue,
            guardrailResult: {
              passed: guardrailEval.passed,
              checks: guardrailEval.checks,
            } as unknown as Prisma.InputJsonValue,
          });
          throw new PlatformValidationError('Draft failed platform validation.', {
            version: updated.version,
            errors: validation.errors,
            warnings: validation.warnings,
          });
        }

        const updated = await this.repo.updateDraftWithVersion(draft.id, draft.version, {
          status: 'VALIDATED',
          validationResult: validation as unknown as Prisma.InputJsonValue,
          guardrailResult: {
            passed: true,
            checks: guardrailEval.checks,
          } as unknown as Prisma.InputJsonValue,
          errorMessage: null,
        });

        return {
          status: updated.status,
          version: updated.version,
          valid: true,
          errors: [],
          warnings: validation.warnings,
          guardrail: {
            passed: true,
            checks: guardrailEval.checks,
          },
        };
      },
      failedReason: () => validation.errors.map((e) => e.message).join('; '),
      failedAfter: () => validation,
      after: (res) => ({ status: res.status, version: res.version }),
    });
  }

  async approveDraft(
    id: string,
    body: ApproveDraftRequest,
    ctx: RequestContext,
  ): Promise<DraftDetail> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    if (draft.status !== 'VALIDATED' && draft.status !== 'PENDING_APPROVAL') {
      throw new InvalidStateError(
        `Draft in status ${draft.status} cannot be approved. Validate the draft first.`,
        { status: draft.status },
      );
    }

    const updated = await this.writeExecutor.run({
      action: 'draft.approve',
      entity: {
        entityType: 'DRAFT',
        entityId: draft.id,
        platform: draft.platform,
        mode: draft.account.connection.mode as DbMode,
        draftId: draft.id,
      },
      ctx,
      reason: body.note ?? null,
      before: { status: draft.status },
      execute: async () =>
        this.repo.updateDraftWithVersion(draft.id, body.version, {
          status: 'APPROVED',
          approvedBy: ctx.actor,
          approvedByUserId: ctx.actorUserId ?? null,
        }),
      after: (row) => ({ status: row.status, approvedBy: ctx.actor }),
    });

    return mapDraftDetail(updated);
  }

  async rejectDraft(
    id: string,
    body: RejectDraftRequest,
    ctx: RequestContext,
  ): Promise<DraftDetail> {
    const draft = await this.repo.findDraftById(id);
    if (!draft) {
      throw new NotFoundError(`Draft ${id} was not found.`);
    }

    if (
      draft.status !== 'DRAFT' &&
      draft.status !== 'VALIDATED' &&
      draft.status !== 'PENDING_APPROVAL'
    ) {
      throw new InvalidStateError(`Draft in status ${draft.status} cannot be rejected.`, {
        status: draft.status,
      });
    }

    const updated = await this.writeExecutor.run({
      action: 'draft.reject',
      entity: {
        entityType: 'DRAFT',
        entityId: draft.id,
        platform: draft.platform,
        mode: draft.account.connection.mode as DbMode,
        draftId: draft.id,
      },
      ctx,
      reason: body.reason,
      before: { status: draft.status },
      execute: async () =>
        this.repo.updateDraftWithVersion(draft.id, body.version, {
          status: 'REJECTED',
          errorMessage: body.reason,
        }),
      after: (row) => ({ status: row.status }),
    });

    return mapDraftDetail(updated);
  }
}
