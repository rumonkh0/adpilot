import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageShell } from '@/shared/patterns';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import { AttributionTab } from '../components/AttributionTab';
import { FunnelTab } from '../components/FunnelTab';
import { Ga4TrafficTab } from '../components/Ga4TrafficTab';
import { SeoTab } from '../components/SeoTab';

type WebsiteTabId = 'traffic' | 'funnel' | 'seo' | 'attribution';

function parseWebsiteTab(raw: string | null): WebsiteTabId {
  if (raw === 'funnel' || raw === 'seo' || raw === 'attribution') {
    return raw;
  }
  return 'traffic';
}

export function WebsiteIntelligenceView(): React.ReactElement {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseWebsiteTab(searchParams.get('tab'));

  const handleTabChange = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  return (
    <PageShell
      title="Website Funnel & SEO"
      description="GA4 conversion funnel, Search Console organic vs. paid search overlap, and multi-touch attribution."
      hideCompareFilter={activeTab !== 'traffic'}
      hidePlatformFilter={activeTab !== 'attribution'}
      hideAccountFilter={activeTab !== 'attribution'}
    >
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="traffic">GA4 Traffic &amp; Landing Pages</TabsTrigger>
          <TabsTrigger value="funnel">GA4 Funnel</TabsTrigger>
          <TabsTrigger value="seo">SEO vs. Paid Search</TabsTrigger>
          <TabsTrigger value="attribution">Multi-Touch Attribution</TabsTrigger>
        </TabsList>

        <TabsContent value="traffic">
          <Ga4TrafficTab />
        </TabsContent>
        <TabsContent value="funnel">
          <FunnelTab />
        </TabsContent>
        <TabsContent value="seo">
          <SeoTab />
        </TabsContent>
        <TabsContent value="attribution">
          <AttributionTab />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
