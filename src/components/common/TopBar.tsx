import React from 'react';
import { Menu, ScanLine } from 'lucide-react';
import { NAV_ITEMS, type NavRoute } from './SidebarNav';

interface TopBarProps {
  activeRoute: NavRoute;
  onOpenMobileMenu: () => void;
  onNavigate: (route: NavRoute) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeRoute,
  onOpenMobileMenu,
  onNavigate,
}) => {
  const currentTitle = NAV_ITEMS.find((n) => n.id === activeRoute)?.label || 'Overview';

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-sm md:px-8 dark:border-slate-800 dark:bg-slate-900/95">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-400 dark:text-slate-500 whitespace-nowrap">
            Vault
          </span>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
            /
          </span>
          <h1 className="font-display text-base font-semibold text-slate-900 truncate dark:text-slate-100">
            {currentTitle}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('scanner')}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
        >
          <ScanLine className="h-4 w-4 shrink-0" />
          Scan Receipt
        </button>
      </div>
    </header>
  );
};
