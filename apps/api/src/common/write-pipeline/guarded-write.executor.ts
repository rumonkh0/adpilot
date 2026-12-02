import { DbMode, Platform } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../../modules/audit/audit.service';
import { GuardrailBlockedError } from '../errors/adpilot.error';
import { RequestContext } from '../request-id/request-context.decorator';

export interface GuardCheckOutcome {
  readonly passed: boolean;
  readonly reason?: string;
  readonly details?: Record<string, unknown>;
  /** Optional override for audit `before` snapshot when blocked. */
  readonly blockedBefore?: unknown;
  /** Optional override for audit `after` snapshot when blocked. */
  readonly blockedAfter?: unknown;
}

export interface AuditEntityTarget {
  readonly entityType: string;
  readonly entityId?: string | null;
  readonly platform?: Platform | null;
  readonly mode: DbMode;
  readonly draftId?: string | null;
}

export interface GuardedWriteSpec<T> {
  readonly action: string;
  readonly entity: AuditEntityTarget;
  readonly ctx: RequestContext;
  readonly reason?: string | null;
  readonly before?: unknown;
  readonly guard?: () => Promise<GuardCheckOutcome>;
  readonly onBlocked?: (outcome: GuardCheckOutcome) => Promise<void>;
  readonly execute: () => Promise<T>;
  readonly after?: (result: T) => unknown;
  readonly resolveSuccessEntity?: (result: T) => Partial<AuditEntityTarget>;
  readonly onFailure?: (err: unknown) => Promise<void>;
  readonly failedReason?: (err: unknown) => string;
  readonly failedAfter?: (err: unknown) => unknown;
}

@Injectable()
export class GuardedWriteExecutor {
  constructor(private readonly auditService: AuditService) {}

  async run<T>(spec: GuardedWriteSpec<T>): Promise<T> {
    if (spec.guard) {
      const guardResult = await spec.guard();
      if (!guardResult.passed) {
        if (spec.onBlocked) {
          await spec.onBlocked(guardResult);
        }
        await this.auditService.record({
          requestId: spec.ctx.requestId,
          actor: spec.ctx.actor,
          actorUserId: spec.ctx.actorUserId ?? null,
          action: spec.action,
          entityType: spec.entity.entityType,
          entityId: spec.entity.entityId ?? null,
          platform: spec.entity.platform ?? null,
          mode: spec.entity.mode,
          outcome: 'BLOCKED',
          reason: guardResult.reason ?? 'Blocked by guardrail policy.',
          before: guardResult.blockedBefore !== undefined ? guardResult.blockedBefore : spec.before,
          after: guardResult.blockedAfter,
          draftId: spec.entity.draftId ?? null,
        });
        throw new GuardrailBlockedError(
          guardResult.reason ?? 'Blocked by guardrail policy.',
          guardResult.details,
        );
      }
    }

    let result: T;
    try {
      result = await spec.execute();
    } catch (err) {
      const errorReason = spec.failedReason
        ? spec.failedReason(err)
        : err instanceof Error
          ? err.message
          : String(err);

      if (spec.onFailure) {
        try {
          await spec.onFailure(err);
        } catch {
          // Never mask original write failure
        }
      }

      try {
        await this.auditService.record({
          requestId: spec.ctx.requestId,
          actor: spec.ctx.actor,
          actorUserId: spec.ctx.actorUserId ?? null,
          action: spec.action,
          entityType: spec.entity.entityType,
          entityId: spec.entity.entityId ?? null,
          platform: spec.entity.platform ?? null,
          mode: spec.entity.mode,
          outcome: 'FAILED',
          reason: errorReason,
          before: spec.before,
          after: spec.failedAfter ? spec.failedAfter(err) : undefined,
          draftId: spec.entity.draftId ?? null,
        });
      } catch {
        // Never mask original write failure
      }

      throw err;
    }

    const resolved: AuditEntityTarget = {
      ...spec.entity,
      ...(spec.resolveSuccessEntity ? spec.resolveSuccessEntity(result) : {}),
    };

    await this.auditService.record({
      requestId: spec.ctx.requestId,
      actor: spec.ctx.actor,
      actorUserId: spec.ctx.actorUserId ?? null,
      action: spec.action,
      entityType: resolved.entityType,
      entityId: resolved.entityId ?? null,
      platform: resolved.platform ?? null,
      mode: resolved.mode,
      outcome: 'SUCCESS',
      reason: spec.reason ?? null,
      before: spec.before,
      after: spec.after ? spec.after(result) : undefined,
      draftId: resolved.draftId ?? null,
    });

    return result;
  }
}
