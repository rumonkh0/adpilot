import { BreakdownRow } from '../domain';

/**
 * Aggregates duplicate BreakdownRow entries sharing the same unique natural key
 * `(platform, entityType, entityExternalId, date, breakdownType, breakdownValue)`
 * so bulk SQL `INSERT ... ON CONFLICT DO UPDATE` never hits intra-batch key collisions.
 */
export function aggregateBreakdownRows(rows: readonly BreakdownRow[]): BreakdownRow[] {
  const byKey = new Map<string, BreakdownRow>();

  for (const row of rows) {
    const key = [
      row.platform,
      row.entityType,
      row.entityExternalId,
      row.date,
      row.breakdownType,
      row.breakdownValue,
    ].join('|');

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, row);
      continue;
    }

    const totalImpressions = existing.impressions + row.impressions;
    const totalClicks = Math.min(totalImpressions, existing.clicks + row.clicks);
    const totalConversions = Number(existing.conversions) + Number(row.conversions);

    byKey.set(key, {
      ...existing,
      impressions: totalImpressions,
      clicks: totalClicks,
      costMicros: existing.costMicros + row.costMicros,
      conversions: totalConversions.toFixed(4),
      conversionValueMicros: existing.conversionValueMicros + row.conversionValueMicros,
    });
  }

  return Array.from(byKey.values());
}
