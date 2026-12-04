import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { validateEnvConfig } from '../src/common/config/env.config';
import { serializeValueForJson } from '../src/common/serialization/bigint-decimal.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Prisma Schema, Migrations & DB Invariants (integration)', () => {
  let prisma: PrismaService;
  const runSuffix = randomUUID().slice(0, 8);
  let connectionId: string;
  let accountId: string;
  let campaignId: string;

  beforeAll(async () => {
    const envConfig = validateEnvConfig(process.env);
    prisma = new PrismaService(envConfig);
    await prisma.$connect();

    const connection = await prisma.connection.create({
      data: {
        platform: 'GOOGLE',
        mode: 'DEMO',
        label: `test-google-${runSuffix}`,
        status: 'HEALTHY',
      },
    });
    connectionId = connection.id;

    const account = await prisma.adAccount.create({
      data: {
        connectionId,
        platform: 'GOOGLE',
        externalId: `ext-acc-${runSuffix}`,
        name: 'Test Google Account',
        currency: 'USD',
        timezone: 'Asia/Dhaka',
      },
    });
    accountId = account.id;

    const campaign = await prisma.campaign.create({
      data: {
        accountId,
        platform: 'GOOGLE',
        externalId: `ext-cmp-${runSuffix}`,
        name: 'Brand - Search',
        status: 'PAUSED',
        dailyBudgetMicros: 25_000_000n,
      },
    });
    campaignId = campaign.id;
  });

  afterAll(async () => {
    await prisma.guardrailPolicy.deleteMany({
      where: {
        OR: [{ accountId }, { scope: 'GLOBAL' }, { scope: 'PLATFORM', platform: 'GOOGLE' }],
      },
    });
    if (connectionId) {
      await prisma.connection.delete({ where: { id: connectionId } });
    }
    await prisma.$disconnect();
  });

  it('I2 & §12: persists BigInt micros and Decimal accurately and serializes them as JSON strings', async () => {
    const metricDate = new Date('2026-11-15T00:00:00.000Z');
    const created = await prisma.metricDaily.create({
      data: {
        accountId,
        platform: 'GOOGLE',
        entityType: 'CAMPAIGN',
        entityId: campaignId,
        campaignId,
        date: metricDate,
        currency: 'USD',
        impressions: 1000,
        clicks: 45,
        costMicros: 12_500_000n,
        conversions: new Prisma.Decimal('4.2500'),
        conversionValueMicros: 48_000_000n,
        impressionShare: new Prisma.Decimal('0.7200'),
        lostIsBudget: new Prisma.Decimal('0.1800'),
        lostIsRank: new Prisma.Decimal('0.1000'),
      },
    });

    expect(typeof created.costMicros).toBe('bigint');
    expect(created.costMicros).toBe(12_500_000n);
    expect(created.conversions.toFixed(4)).toBe('4.2500');

    const json = serializeValueForJson(created) as Record<string, unknown>;
    expect(json['costMicros']).toBe('12500000');
    expect(json['conversionValueMicros']).toBe('48000000');
    expect(typeof json['costMicros']).toBe('string');
    expect(typeof json['conversions']).toBe('string');
  });

  it('I1: enforces unique key and supports idempotent raw SQL ON CONFLICT bulk upsert', async () => {
    const metricDate = new Date('2026-11-16T00:00:00.000Z');
    const rowId1 = randomUUID();
    const rowId2 = randomUUID();

    await prisma.$executeRaw`
      INSERT INTO metrics_daily (
        id, "accountId", platform, "entityType", "entityId", "campaignId",
        date, currency, impressions, clicks, "costMicros",
        conversions, "conversionValueMicros", "syncedAt"
      )
      VALUES (
        ${rowId1}, ${accountId}, 'GOOGLE'::"Platform", 'CAMPAIGN'::"EntityType",
        ${campaignId}, ${campaignId}, ${metricDate}::date, 'USD',
        500, 20, 5000000, 2.0000, 20000000, now()
      )
      ON CONFLICT (platform, "entityType", "entityId", date)
      DO UPDATE SET
        impressions = EXCLUDED.impressions,
        clicks = EXCLUDED.clicks,
        "costMicros" = EXCLUDED."costMicros",
        conversions = EXCLUDED.conversions,
        "conversionValueMicros" = EXCLUDED."conversionValueMicros",
        "syncedAt" = now()
    `;

    // Re-run with updated numbers on the exact same natural key
    await prisma.$executeRaw`
      INSERT INTO metrics_daily (
        id, "accountId", platform, "entityType", "entityId", "campaignId",
        date, currency, impressions, clicks, "costMicros",
        conversions, "conversionValueMicros", "syncedAt"
      )
      VALUES (
        ${rowId2}, ${accountId}, 'GOOGLE'::"Platform", 'CAMPAIGN'::"EntityType",
        ${campaignId}, ${campaignId}, ${metricDate}::date, 'USD',
        650, 30, 7500000, 3.5000, 35000000, now()
      )
      ON CONFLICT (platform, "entityType", "entityId", date)
      DO UPDATE SET
        impressions = EXCLUDED.impressions,
        clicks = EXCLUDED.clicks,
        "costMicros" = EXCLUDED."costMicros",
        conversions = EXCLUDED.conversions,
        "conversionValueMicros" = EXCLUDED."conversionValueMicros",
        "syncedAt" = now()
    `;

    const rows = await prisma.metricDaily.findMany({
      where: {
        platform: 'GOOGLE',
        entityType: 'CAMPAIGN',
        entityId: campaignId,
        date: metricDate,
      },
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]?.impressions).toBe(650);
    expect(rows[0]?.clicks).toBe(30);
    expect(rows[0]?.costMicros).toBe(7_500_000n);
  });

  it('I3: rejects metrics_daily rows where clicks > impressions', async () => {
    await expect(
      prisma.metricDaily.create({
        data: {
          accountId,
          platform: 'GOOGLE',
          entityType: 'CAMPAIGN',
          entityId: campaignId,
          campaignId,
          date: new Date('2026-11-17T00:00:00.000Z'),
          currency: 'USD',
          impressions: 10,
          clicks: 11,
          costMicros: 1_000_000n,
        },
      }),
    ).rejects.toThrow();
  });

  it('I4: rejects negative costMicros or conversionValueMicros', async () => {
    await expect(
      prisma.metricDaily.create({
        data: {
          accountId,
          platform: 'GOOGLE',
          entityType: 'CAMPAIGN',
          entityId: campaignId,
          campaignId,
          date: new Date('2026-11-18T00:00:00.000Z'),
          currency: 'USD',
          impressions: 100,
          clicks: 10,
          costMicros: -500n,
        },
      }),
    ).rejects.toThrow();
  });

  it('I11: rejects impressionShare values outside [0, 1]', async () => {
    await expect(
      prisma.metricDaily.create({
        data: {
          accountId,
          platform: 'GOOGLE',
          entityType: 'CAMPAIGN',
          entityId: campaignId,
          campaignId,
          date: new Date('2026-11-19T00:00:00.000Z'),
          currency: 'USD',
          impressions: 100,
          clicks: 10,
          costMicros: 1_000_000n,
          impressionShare: new Prisma.Decimal('1.2500'),
        },
      }),
    ).rejects.toThrow();
  });

  it('prevents duplicate GLOBAL and PLATFORM guardrail_policies despite NULL columns', async () => {
    await prisma.guardrailPolicy.deleteMany({
      where: {
        OR: [{ scope: 'GLOBAL' }, { scope: 'PLATFORM', platform: 'GOOGLE' }],
      },
    });

    await prisma.guardrailPolicy.create({
      data: {
        scope: 'GLOBAL',
        currency: 'USD',
        maxDailyBudgetMicros: 50_000_000n,
      },
    });

    await expect(
      prisma.guardrailPolicy.create({
        data: {
          scope: 'GLOBAL',
          currency: 'USD',
          maxDailyBudgetMicros: 80_000_000n,
        },
      }),
    ).rejects.toThrow();

    await prisma.guardrailPolicy.create({
      data: {
        scope: 'PLATFORM',
        platform: 'GOOGLE',
        currency: 'USD',
        maxDailyBudgetMicros: 60_000_000n,
      },
    });

    await expect(
      prisma.guardrailPolicy.create({
        data: {
          scope: 'PLATFORM',
          platform: 'GOOGLE',
          currency: 'USD',
          maxDailyBudgetMicros: 70_000_000n,
        },
      }),
    ).rejects.toThrow();
  });

  it('I12: enforces append-only immutability on audit_log (forbids UPDATE and DELETE)', async () => {
    const entry = await prisma.auditLog.create({
      data: {
        requestId: `req-inv-${runSuffix}`,
        actor: 'test-runner',
        action: 'draft.create',
        entityType: 'DRAFT',
        entityId: randomUUID(),
        platform: 'GOOGLE',
        mode: 'DEMO',
        outcome: 'SUCCESS',
        after: { status: 'DRAFT' },
      },
    });

    await expect(
      prisma.auditLog.update({
        where: { id: entry.id },
        data: { actor: 'tampered-actor' },
      }),
    ).rejects.toThrow(/append-only/i);

    await expect(
      prisma.auditLog.delete({
        where: { id: entry.id },
      }),
    ).rejects.toThrow(/append-only/i);
  });

  it('Phase 3 unit economics invariants: allows negative grossProfitMicros while rejecting negative cogsMicros and unitCogsMicros', async () => {
    const customer = await prisma.customer.create({
      data: { externalId: `cust-inv-${runSuffix}` },
    });

    try {
      const lossOrder = await prisma.order.create({
        data: {
          externalId: `ord-loss-${runSuffix}`,
          customerId: customer.id,
          orderedAt: new Date('2026-11-20T00:00:00.000Z'),
          status: 'COMPLETED',
          grossRevenueMicros: 20_000_000n,
          discountMicros: 5_000_000n,
          revenueMicros: 15_000_000n,
          currency: 'USD',
          cogsMicros: 16_000_000n,
          shippingCostMicros: 3_000_000n,
          paymentFeeMicros: 500_000n,
          grossProfitMicros: -4_500_000n,
        },
      });
      expect(lossOrder.grossProfitMicros).toBe(-4_500_000n);

      await expect(
        prisma.order.create({
          data: {
            externalId: `ord-bad-cogs-${runSuffix}`,
            customerId: customer.id,
            orderedAt: new Date('2026-11-20T00:00:00.000Z'),
            status: 'COMPLETED',
            revenueMicros: 15_000_000n,
            currency: 'USD',
            cogsMicros: -100n,
          },
        }),
      ).rejects.toThrow();

      await expect(
        prisma.product.create({
          data: {
            sku: `SKU-NEG-${runSuffix}`,
            name: 'Invalid Product',
            currency: 'USD',
            priceMicros: 10_000_000n,
            unitCogsMicros: -1n,
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.customer.delete({ where: { id: customer.id } });
    }
  });

  it('Phase 4 invariants: enforces stock, budget, feed EMQ, agent_rules partial unique, proposal confidence, and outcome window constraints', async () => {
    await expect(
      prisma.product.create({
        data: {
          sku: `SKU-NEG-STOCK-${runSuffix}`,
          name: 'Negative Stock Product',
          currency: 'USD',
          priceMicros: 10_000_000n,
          unitCogsMicros: 5_000_000n,
          stockQuantity: -1,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.budgetPlan.create({
        data: {
          yearMonth: '2026-12',
          currency: 'USD',
          monthlyBudgetMicros: 0n,
        },
      }),
    ).rejects.toThrow();

    const ymTest = `2099-${String((Number(runSuffix.slice(-2)) % 12) + 1).padStart(2, '0')}`;
    const b1 = await prisma.budgetPlan.create({
      data: {
        yearMonth: ymTest,
        currency: 'USD',
        monthlyBudgetMicros: 100_000_000n,
        vatTaxPct: 15,
      },
    });
    try {
      await expect(
        prisma.budgetPlan.create({
          data: {
            yearMonth: ymTest,
            currency: 'USD',
            monthlyBudgetMicros: 200_000_000n,
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.budgetPlan.delete({ where: { id: b1.id } });
    }

    const existingGlobalAgentRule = await prisma.agentRuleConfig.findFirst({
      where: { scope: 'GLOBAL', accountId: null },
    });
    if (existingGlobalAgentRule) {
      await expect(
        prisma.agentRuleConfig.create({
          data: { scope: 'GLOBAL', accountId: null },
        }),
      ).rejects.toThrow();
    } else {
      const rule = await prisma.agentRuleConfig.create({
        data: { scope: 'GLOBAL', accountId: null },
      });
      try {
        await expect(
          prisma.agentRuleConfig.create({
            data: { scope: 'GLOBAL', accountId: null },
          }),
        ).rejects.toThrow();
      } finally {
        await prisma.agentRuleConfig.delete({ where: { id: rule.id } });
      }
    }

    const run = await prisma.agentRun.create({
      data: {
        trigger: 'TEST',
        executionMode: 'SHADOW',
        llmProvider: 'none',
        status: 'SUCCESS',
      },
    });
    try {
      await expect(
        prisma.agentProposal.create({
          data: {
            agentRunId: run.id,
            dedupeKey: `bad-conf-${runSuffix}`,
            autonomyTier: 'TIER_B_APPROVAL',
            category: 'PROFITABLE_BUDGET_SCALE',
            status: 'SHADOW_LOGGED',
            actionType: 'UPDATE_BUDGET',
            proposedPayload: {},
            evidence: {},
            rationale: 'Test',
            confidence: 1.5,
            riskLevel: 'LOW',
          },
        }),
      ).rejects.toThrow();

      await expect(
        prisma.actionOutcome.create({
          data: {
            auditLogId: randomUUID(),
            platform: 'META',
            accountId: randomUUID(),
            entityType: 'CAMPAIGN',
            entityId: randomUUID(),
            actionType: 'UPDATE_BUDGET',
            executedAt: new Date(),
            evalWindowDays: 0,
            baselineMetrics: {},
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.agentRun.delete({ where: { id: run.id } });
    }

    const conn = await prisma.connection.create({
      data: {
        platform: 'META',
        mode: 'DEMO',
        label: `feed-inv-${runSuffix}`,
        status: 'HEALTHY',
      },
    });
    try {
      const acc = await prisma.adAccount.create({
        data: {
          connectionId: conn.id,
          platform: 'META',
          externalId: `act_inv_${runSuffix}`,
          name: 'Feed Inv Account',
          currency: 'USD',
          timezone: 'Asia/Dhaka',
        },
      });
      await expect(
        prisma.feedHealthSnapshot.create({
          data: {
            date: new Date('2026-11-29T00:00:00.000Z'),
            platform: 'META',
            accountId: acc.id,
            catalogExternalId: 'cat-1',
            name: 'Catalog',
            emqScore: 11,
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.connection.delete({ where: { id: conn.id } });
    }
  });
});
