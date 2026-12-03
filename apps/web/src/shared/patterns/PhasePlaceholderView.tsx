import { ArrowLeft, Layers } from 'lucide-react';
import React from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui';

export function PhasePlaceholderView({
  title,
  description,
  capabilities,
  endpoints,
}: {
  title: string;
  description: string;
  capabilities: string[];
  endpoints: string[];
}): React.ReactElement {
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <Badge variant="info">Phase 2</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Overview
          </Link>
        </Button>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <div className="flex items-center gap-2 text-primary">
            <Layers className="h-4 w-4" />
            <CardTitle>Scheduled for Frontend Phase 2</CardTitle>
          </div>
          <CardDescription>
            Backend API contracts are ready. This view is wired into the workspace shell and will
            be implemented in the guarded write &amp; operations milestone.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Planned Capabilities
            </h4>
            <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
              {capabilities.map((cap) => (
                <li key={cap}>{cap}</li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Backed By API Endpoints
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {endpoints.map((ep) => (
                <code
                  key={ep}
                  className="rounded border border-border bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                >
                  {ep}
                </code>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
