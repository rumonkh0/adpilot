import { formatMoney } from '@adpilot/shared';
import React from 'react';

export default function HomePage(): React.ReactElement {
  const sampleSpend = formatMoney('12500000000', 'USD');

  return (
    <div className="space-y-6">
      <header className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-semibold text-white">AdPilot — Overview</h1>
        <p className="mt-1 text-sm text-slate-400">
          Milestone M0 Scaffold Ready · Shared BigInt Money Sample: {sampleSpend}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-5">
          <div className="text-xs uppercase tracking-wider text-slate-400">Runtime Mode</div>
          <div className="mt-2 text-lg font-medium text-emerald-400">DEMO (Safe Default)</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-5">
          <div className="text-xs uppercase tracking-wider text-slate-400">Platforms</div>
          <div className="mt-2 text-lg font-medium text-white">Google Ads · Meta Ads</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-5">
          <div className="text-xs uppercase tracking-wider text-slate-400">Write Pipeline</div>
          <div className="mt-2 text-lg font-medium text-amber-300">
            Validate → Guardrail → PAUSED → Audit
          </div>
        </div>
      </div>
    </div>
  );
}
