import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export interface RightPanelDescriptor {
  title: string;
  subtitle?: string;
  badge?: string;
  content: React.ReactNode;
}

interface RightPanelContextValue {
  panel: RightPanelDescriptor | null;
  isOpen: boolean;
  openPanel: (descriptor: RightPanelDescriptor) => void;
  closePanel: () => void;
}

const RightPanelContext = createContext<RightPanelContextValue | null>(null);

export function RightPanelProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [panel, setPanel] = useState<RightPanelDescriptor | null>(null);

  const openPanel = useCallback((descriptor: RightPanelDescriptor) => {
    setPanel(descriptor);
  }, []);

  const closePanel = useCallback(() => {
    setPanel(null);
  }, []);

  const value = useMemo<RightPanelContextValue>(
    () => ({
      panel,
      isOpen: panel !== null,
      openPanel,
      closePanel,
    }),
    [panel, openPanel, closePanel],
  );

  return <RightPanelContext.Provider value={value}>{children}</RightPanelContext.Provider>;
}

export function useRightPanel(): RightPanelContextValue {
  const ctx = useContext(RightPanelContext);
  if (!ctx) {
    throw new Error('useRightPanel must be used inside RightPanelProvider');
  }
  return ctx;
}
