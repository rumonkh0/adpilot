import type { Metadata } from 'next';
import React from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'AdPilot — Marketing Operations & Analytics',
  description: 'Unified Google Ads and Meta Ads control platform',
};

const NAV_ITEMS = [
  { label: '1. Overview', href: '/' },
  { label: '2. Google Ads', href: '/google' },
  { label: '3. Meta Ads', href: '/meta' },
  { label: '4. Cross-Channel', href: '/cross-channel' },
  { label: '5. Ad Builder', href: '/ad-builder' },
  { label: '6. Connections & Health', href: '/connections' },
  { label: '7. Audit & Sync History', href: '/audit' },
];

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        <div className="flex min-h-screen">
          <aside className="w-64 border-r border-slate-800 bg-slate-900/60 p-5">
            <div className="mb-8">
              <div className="text-xl font-bold tracking-tight text-white">AdPilot</div>
              <div className="text-xs text-slate-400">Marketing Control Engine</div>
            </div>
            <nav className="space-y-1.5">
              {NAV_ITEMS.map((item) => (
                <div
                  key={item.href}
                  className="rounded-md px-3 py-2 text-sm text-slate-300 hover:bg-slate-800/70 hover:text-white"
                >
                  {item.label}
                </div>
              ))}
            </nav>
          </aside>
          <main className="flex-1 p-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
