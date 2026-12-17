import React from 'react';
import {
  BarChart3,
  CheckSquare,
  FileSpreadsheet,
  Gift,
  LayoutDashboard,
  ReceiptText,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type NavRoute =
  | 'overview'
  | 'scanner'
  | 'receipts'
  | 'surveys'
  | 'rewards'
  | 'insights'
  | 'reports'
  | 'settings';

export const NAV_ITEMS: Array<{
  id: NavRoute;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { id: 'scanner', label: 'Scan Receipt', Icon: ScanLine },
  { id: 'receipts', label: 'My Receipts', Icon: ReceiptText },
  { id: 'surveys', label: 'Survey Center', Icon: CheckSquare },
  { id: 'rewards', label: 'Rewards Wallet', Icon: Gift },
  { id: 'insights', label: 'Purchase Intelligence', Icon: BarChart3 },
  { id: 'reports', label: 'Reports', Icon: FileSpreadsheet },
  { id: 'settings', label: 'Privacy & Settings', Icon: ShieldCheck },
];

interface SidebarNavProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  availableSurveyCount: number;
  awaitingRewardsCount: number;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeRoute,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  availableSurveyCount,
  awaitingRewardsCount,
}) => {
  const handleSelect = (id: NavRoute) => {
    onNavigate(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between border-r border-slate-200 bg-white px-4 py-5 dark:border-slate-800 dark:bg-slate-900">
      <div>
        <div className="flex items-center justify-between px-2 pb-5 border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-teal-600 rounded-md"
          >
            <svg className="h-7 w-7 shrink-0" viewBox="0 0 512 512" fill="none" aria-hidden="true">
              <rect width="512" height="512" rx="112" fill="#0F766E" />
              <path
                d="M144 112C144 101 153 92 164 92H348C359 92 368 101 368 112V408L338 388L308 408L278 388L256 408L234 388L204 408L174 388L144 408V112Z"
                fill="#FFFFFF"
              />
              <rect x="184" y="146" width="144" height="18" rx="9" fill="#0F766E" />
              <rect x="184" y="188" width="100" height="14" rx="7" fill="#CBD5E1" />
              <rect x="184" y="220" width="124" height="14" rx="7" fill="#CBD5E1" />
              <circle cx="316" cy="312" r="32" fill="#0F766E" />
              <path
                d="M302 312L312 322L331 302"
                stroke="#FFFFFF"
                strokeWidth="8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap dark:text-slate-100">
              SmartReceipt AI
            </span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 md:hidden dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Main navigation" className="mt-5 space-y-1">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activeRoute === id;
            const countHint =
              id === 'surveys' && availableSurveyCount > 0
                ? availableSurveyCount
                : id === 'rewards' && awaitingRewardsCount > 0
                  ? awaitingRewardsCount
                  : null;

            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelect(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </span>
                {countHint !== null && (
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {countHint}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
        <PWAInstallButton />
        <p className="px-2 text-xs text-slate-500 dark:text-slate-400">
          Local-first vault · SQLite &amp; IndexedDB
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:block md:w-64 md:shrink-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-64 max-w-[82vw]">{navContent}</aside>
        </div>
      )}
    </>
  );
};
