import { Layers, Plus, Search, Sparkles, Wand2 } from 'lucide-react';
import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DraftsTab } from '@/features/approvals';
import { PageShell } from '@/shared/patterns';
import {
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/shared/ui';
import { CreativeLibraryTab } from '../components/CreativeLibraryTab';

const TEMPLATES = [
  {
    title: 'Google Search Campaign',
    description: 'Keywords, negative exclusions, bidding & Responsive Search Ad with SERP preview.',
    href: '/builder/new?platform=GOOGLE&kind=CAMPAIGN',
    icon: Search,
    accent: 'text-blue-500',
  },
  {
    title: 'Meta Conversions Campaign',
    description: 'Audience targeting, placements & Feed/Reels creative with live preview.',
    href: '/builder/new?platform=META&kind=CAMPAIGN',
    icon: Sparkles,
    accent: 'text-purple-500',
  },
  {
    title: 'Add Ad Group / Ad Set',
    description: 'Attach a new targeting or keyword group to an existing campaign.',
    href: '/builder/new?kind=AD_GROUP',
    icon: Layers,
    accent: 'text-indigo-500',
  },
  {
    title: 'Add Standalone Ad',
    description: 'Publish a new creative from your library into an existing ad group.',
    href: '/builder/new?kind=AD',
    icon: Wand2,
    accent: 'text-emerald-500',
  },
] as const;

export function BuilderHomeView(): React.ReactElement {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'creatives' ? 'creatives' : 'drafts';

  const setActiveTab = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  return (
    <PageShell
      title="Ad Builder"
      description="Create PAUSED-first Google Search and Meta campaigns, ad sets, and reusable creatives."
      showFilters={false}
      actions={
        <Button asChild size="sm">
          <Link to="/builder/new">
            <Plus className="h-3.5 w-3.5" />
            New Campaign Draft
          </Link>
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {TEMPLATES.map((tpl) => {
          const Icon = tpl.icon;
          return (
            <Link key={tpl.title} to={tpl.href} className="group">
              <Card className="h-full transition-colors group-hover:border-primary/60">
                <CardHeader className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 ${tpl.accent}`} />
                    <CardTitle className="text-sm">{tpl.title}</CardTitle>
                  </div>
                  <CardDescription>{tpl.description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          );
        })}
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="drafts">Drafts</TabsTrigger>
          <TabsTrigger value="creatives">Creative Library</TabsTrigger>
        </TabsList>

        <TabsContent value="drafts">
          <DraftsTab />
        </TabsContent>
        <TabsContent value="creatives">
          <CreativeLibraryTab />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
