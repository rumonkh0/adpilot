import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageShell } from '@/shared/patterns';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import { AccountSessionsTab } from './AccountSessionsTab';
import { GuardrailsTab } from './GuardrailsTab';
import { UnitEconomicsSettingsTab } from './UnitEconomicsSettingsTab';
import { UsersTab } from './UsersTab';

type SettingsTabId = 'guardrails' | 'unit-economics' | 'users' | 'account';

function parseTab(raw: string | null): SettingsTabId {
  if (raw === 'unit-economics' || raw === 'users' || raw === 'account') {
    return raw;
  }
  return 'guardrails';
}

export function SettingsView(): React.ReactElement {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTab(searchParams.get('tab'));

  const handleTabChange = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  return (
    <PageShell
      title="Settings & Governance"
      description="Manage spend guardrails, SKU COGS & FX rates, administrator accounts, and active authentication sessions."
      showFilters={false}
    >
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="guardrails">Guardrails</TabsTrigger>
          <TabsTrigger value="unit-economics">Unit Economics &amp; FX</TabsTrigger>
          <TabsTrigger value="users">Admin Users</TabsTrigger>
          <TabsTrigger value="account">Account &amp; Sessions</TabsTrigger>
        </TabsList>

        <TabsContent value="guardrails">
          <GuardrailsTab />
        </TabsContent>
        <TabsContent value="unit-economics">
          <UnitEconomicsSettingsTab />
        </TabsContent>
        <TabsContent value="users">
          <UsersTab />
        </TabsContent>
        <TabsContent value="account">
          <AccountSessionsTab />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
