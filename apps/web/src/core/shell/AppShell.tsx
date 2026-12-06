import React, { useState } from 'react';
import { CommandPalette } from './CommandPalette';
import { LiveModeBanner } from './LiveModeBanner';
import { RightPanelDrawer } from './RightPanelDrawer';
import { MobileSidebar, Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { useGlobalShortcuts } from './useGlobalShortcuts';

export function AppShell({ children }: { children: React.ReactNode }): React.ReactElement {
  const [commandOpen, setCommandOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useGlobalShortcuts({ disabled: commandOpen });

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <LiveModeBanner />
      <div className="flex flex-1">
        <Sidebar />
        <MobileSidebar open={mobileNavOpen} onOpenChange={setMobileNavOpen} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar
            onOpenCommand={() => setCommandOpen(true)}
            onOpenMobileNav={() => setMobileNavOpen(true)}
          />
          <main className="flex-1 p-3 sm:p-4 md:p-6">{children}</main>
        </div>
      </div>
      <RightPanelDrawer />
      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
    </div>
  );
}
