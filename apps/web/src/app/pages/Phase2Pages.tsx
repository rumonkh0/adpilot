import React from 'react';
import { PhasePlaceholderView } from '@/shared/patterns';

export function WebsiteSeoPlaceholderPage(): React.ReactElement {
  return (
    <PhasePlaceholderView
      title="Website Funnel & SEO"
      description="Connect ad spend to GA4 on-site conversion funnels, Google Search Console overlap, and multi-touch attribution."
      capabilities={[
        'GA4 funnel drop-off visualization across Visit -> Product -> Cart -> Checkout -> Purchase',
        'GSC SEO vs. Paid Search cannibalization and organic gap detection',
        'Multi-touch attribution model switcher (First, Last, Linear, Time Decay)',
      ]}
      endpoints={[
        'GET /analytics/funnel',
        'GET /analytics/seo/keywords',
        'GET /analytics/attribution',
      ]}
    />
  );
}
