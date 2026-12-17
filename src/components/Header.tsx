import React, { useState } from 'react';
import { BarChart3, Download } from 'lucide-react';

interface HeaderProps {
  onExportCsv: () => void;
  canExport: boolean;
  onSelectGainersNav: () => void;
}

const LOGO_SRC = '/src/assets/images/marketscope_logo_1797498268754.jpg';

export const Header: React.FC<HeaderProps> = ({
  onExportCsv,
  canExport,
  onSelectGainersNav,
}) => {
  const [logoError, setLogoError] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
      <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        <a
          href="#top"
          className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
        >
          {!logoError ? (
            <img
              src={LOGO_SRC}
              alt="MarketScope logo"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-8 w-8 rounded-lg border border-slate-200 bg-white object-cover dark:border-slate-700"
            />
          ) : (
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <span>MarketScope</span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
        >
          <a
            href="#overview"
            className="hover:text-blue-600 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 dark:hover:text-blue-400"
          >
            Overview
          </a>
          <a
            href="#gainers"
            onClick={onSelectGainersNav}
            className="hover:text-blue-600 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 dark:hover:text-blue-400"
          >
            Top Gainers
          </a>
          <a
            href="#charts"
            className="hover:text-blue-600 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 dark:hover:text-blue-400"
          >
            Charts
          </a>
          <a
            href="#sectors"
            className="hover:text-blue-600 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 dark:hover:text-blue-400"
          >
            Sectors
          </a>
          <a
            href="#tools"
            className="hover:text-blue-600 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 dark:hover:text-blue-400"
          >
            Analysis Tools
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onExportCsv}
            disabled={!canExport}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>
    </header>
  );
};
