import React from 'react';
import { useRightPanel } from '@/core/workspace';
import { Badge, ScrollArea, Sheet, SheetContent, SheetHeader, SheetTitle } from '@/shared/ui';

/**
 * Reserved slide-over inspector drawer.
 * Phase 1: Campaign / entity quick inspector.
 * Phase 3: Hosts AI Agent Run Inspector & Tool-Call Copilot in the exact same slot.
 */
export function RightPanelDrawer(): React.ReactElement {
  const { panel, isOpen, closePanel } = useRightPanel();

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && closePanel()}>
      <SheetContent side="right" className="p-0 sm:max-w-lg">
        {panel && (
          <>
            <SheetHeader className="pr-10">
              <div className="flex items-center gap-2">
                <SheetTitle className="truncate">{panel.title}</SheetTitle>
                {panel.badge && (
                  <Badge variant="secondary" className="text-[10px]">
                    {panel.badge}
                  </Badge>
                )}
              </div>
              {panel.subtitle && (
                <p className="mt-1 text-xs text-muted-foreground">{panel.subtitle}</p>
              )}
            </SheetHeader>
            <ScrollArea className="flex-1 px-5 py-4">{panel.content}</ScrollArea>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
