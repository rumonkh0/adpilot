import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageShell } from '@/shared/patterns';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import { AccountSessionsTab } from './AccountSessionsTab';
import { GuardrailsTab } from './GuardrailsTab';
import { UsersTab } from './UsersTab';

type SettingsTabId = 'guardrails' | 'users' | 'account';

function parseTab(raw: string | null): SettingsTabId {
  if (raw === 'users' || raw === 'account') {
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
      description="Manage spend guardrails, administrator accounts, and active authentication sessions."
      showFilters={false}
    >
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="guardrails">Guardrails</TabsTrigger>
          <TabsTrigger value="users">Admin Users</TabsTrigger>
          <TabsTrigger value="account">Account &amp; Sessions</TabsTrigger>
        </TabsList>

        <TabsContent value="guardrails">
          <GuardrailsTab />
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
