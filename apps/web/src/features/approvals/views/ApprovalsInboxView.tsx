import { Wand2 } from 'lucide-react';
import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageShell } from '@/shared/patterns';
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import { DraftsTab } from '../components/DraftsTab';
import { RecommendationsTab } from '../components/RecommendationsTab';

type ApprovalsTabId = 'drafts' | 'recommendations';

export function ApprovalsInboxView(): React.ReactElement {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: ApprovalsTabId = rawTab === 'recommendations' ? 'recommendations' : 'drafts';

  const setActiveTab = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  return (
    <PageShell
      title="Approvals Inbox"
      description="Manual write approval queue and deterministic rule-based recommendation preview (no AI agent active yet)."
      hideCompareFilter
      actions={
        <Button asChild size="sm">
          <Link to="/builder">
            <Wand2 className="h-3.5 w-3.5" />
            New Campaign Draft
          </Link>
        </Button>
      }
    >
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="drafts">Draft Pipeline</TabsTrigger>
          <TabsTrigger value="recommendations">Recommendations (Demo Preview)</TabsTrigger>
        </TabsList>

        <TabsContent value="drafts">
          <DraftsTab />
        </TabsContent>
        <TabsContent value="recommendations">
          <RecommendationsTab />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
