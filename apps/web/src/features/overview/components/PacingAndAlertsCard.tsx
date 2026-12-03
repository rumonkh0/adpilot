import type { OverviewResponse } from '@adpilot/shared';
import { AlertTriangle, Bell } from 'lucide-react';
import React from 'react';
import { Link } from 'react-router-dom';
import { PacingBar } from '@/shared/charts';
import { SectionCard } from '@/shared/patterns';
import { Badge, Button } from '@/shared/ui';

export function PacingAndAlertsCard({
  pacing,
  alerts,
  currency,
}: {
  pacing: OverviewResponse['pacing'];
  alerts: OverviewResponse['alerts'];
  currency: string;
}): React.ReactElement {
  return (
    <div className="space-y-6">
      <SectionCard
        title="Monthly Budget Pacing"
        description="Spend trajectory against monthly account cap"
      >
        <PacingBar
          spentMicros={pacing.spentMicros}
          expectedMicros={pacing.expectedMicros}
          monthBudgetMicros={pacing.monthBudgetMicros}
          status={pacing.status}
          currency={currency}
        />
      </SectionCard>

      <SectionCard
        title="Operational Alerts"
        description="Active anomalies & fatigue warnings"
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/intelligence/alerts">View Inbox</Link>
          </Button>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center gap-3 rounded-md border border-border bg-muted/30 p-3">
            <Bell className="h-4 w-4 text-sky-500" />
            <div>
              <div className="text-lg font-semibold tabular-nums">{alerts.open}</div>
              <div className="text-[11px] text-muted-foreground">Open Alerts</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-md border border-border bg-muted/30 p-3">
            <AlertTriangle className="h-4 w-4 text-rose-500" />
            <div className="flex items-center gap-2">
              <div>
                <div className="text-lg font-semibold tabular-nums">{alerts.critical}</div>
                <div className="text-[11px] text-muted-foreground">Critical</div>
              </div>
              {alerts.critical > 0 && <Badge variant="danger">Action</Badge>}
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
