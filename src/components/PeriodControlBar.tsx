import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Moon, Plus, Search, Sun, X } from 'lucide-react';
import type { TickerSearchResult } from '../types/market';

export type DatePresetKey = '1M' | '3M' | '6M' | 'YTD' | '1Y' | '3Y' | '5Y' | 'CUSTOM';

interface PeriodControlBarProps {
  startDate: string;
  endDate: string;
  activePreset: DatePresetKey;
  onStartDateChange: (date: string) => void;
  onEndDateChange: (date: string) => void;
  onSelectPreset: (preset: DatePresetKey) => void;
  comparedSymbols: string[];
  primarySymbol: string;
  onSelectPrimarySymbol: (symbol: string) => void;
  onAddSymbol: (symbol: string) => void;
  onRemoveSymbol: (symbol: string) => void;
  riskFreeRatePct: number;
  onRiskFreeRateChange: (val: number) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const PRESETS: Array<{ key: DatePresetKey; label: string }> = [
  { key: '1M', label: '1M' },
  { key: '3M', label: '3M' },
  { key: '6M', label: '6M' },
  { key: 'YTD', label: 'YTD' },
  { key: '1Y', label: '1Y' },
  { key: '3Y', label: '3Y' },
  { key: '5Y', label: '5Y' },
];

export const PeriodControlBar: React.FC<PeriodControlBarProps> = ({
  startDate,
  endDate,
  activePreset,
  onStartDateChange,
  onEndDateChange,
  onSelectPreset,
  comparedSymbols,
  primarySymbol,
  onSelectPrimarySymbol,
  onAddSymbol,
  onRemoveSymbol,
  riskFreeRatePct,
  onRiskFreeRateChange,
  isDark,
  onToggleTheme,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TickerSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/market/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { results?: TickerSearchResult[] };
          setResults(data.results ?? []);
          setDropdownOpen(true);
        }
      } catch {
        // Ignore aborted searches
      } finally {
        setSearching(false);
      }
    }, 240);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handlePickTicker = (symbol: string) => {
    onAddSymbol(symbol);
    setQuery('');
    setResults([]);
    setDropdownOpen(false);
  };

  return (
    <section
      aria-label="Date range and ticker workspace controls"
      className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mx-auto max-w-[1320px] px-4 py-4 sm:px-6 lg:px-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Date Inputs & Quick Presets */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800/70">
              <Calendar className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                From
                <input
                  type="date"
                  value={startDate}
                  max={endDate}
                  onChange={(e) => onStartDateChange(e.target.value)}
                  className="ml-2 bg-transparent font-mono text-xs font-medium text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                />
              </label>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                —
              </span>
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                To
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => onEndDateChange(e.target.value)}
                  className="ml-2 bg-transparent font-mono text-xs font-medium text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                />
              </label>
            </div>

            <div
              role="group"
              aria-label="Date range presets"
              className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
            >
              {PRESETS.map((preset) => {
                const active = activePreset === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => onSelectPreset(preset.key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search Ticker + Risk-Free Rate + Theme Toggle */}
          <div className="flex flex-wrap items-center gap-3">
            <div ref={searchBoxRef} className="relative">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 focus-within:border-blue-500 focus-within:bg-white dark:border-slate-700 dark:bg-slate-800/70 dark:focus-within:bg-slate-900">
                <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  value={query}
                  onFocus={() => {
                    if (results.length > 0) setDropdownOpen(true);
                  }}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Add ticker (AAPL, SPY, BTC-USD)"
                  aria-label="Search ticker symbol to add"
                  className="w-52 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                />
                {searching && (
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">...</span>
                )}
              </div>

              {dropdownOpen && results.length > 0 && (
                <ul className="absolute right-0 z-40 mt-1.5 max-h-72 w-80 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  {results.map((item) => {
                    const alreadyAdded = comparedSymbols.includes(item.symbol);
                    return (
                      <li key={item.symbol}>
                        <button
                          type="button"
                          onClick={() => handlePickTicker(item.symbol)}
                          className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                {item.symbol}
                              </span>
                              <span className="text-[11px] text-slate-400">{item.exchange}</span>
                            </div>
                            <p className="truncate text-slate-600 dark:text-slate-300">
                              {item.name}
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 shrink-0 dark:text-blue-400">
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            {alreadyAdded ? 'Focus' : 'Add'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              <span className="whitespace-nowrap">Risk-Free %</span>
              <input
                type="number"
                step="0.25"
                min="0"
                max="15"
                value={riskFreeRatePct}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 0 && n <= 15) onRiskFreeRateChange(n);
                }}
                className="w-12 bg-transparent text-right font-mono font-semibold text-slate-900 tabular-nums focus:outline-none dark:text-white"
              />
            </label>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Active Comparison Symbols Row */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            Active Comparison ({comparedSymbols.length}/5):
          </span>
          {comparedSymbols.map((sym) => {
            const isPrimary = sym === primarySymbol;
            return (
              <div
                key={sym}
                className={`inline-flex items-center rounded-md border text-xs transition-colors ${
                  isPrimary
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectPrimarySymbol(sym)}
                  className="px-2.5 py-1 font-mono font-semibold whitespace-nowrap shrink-0"
                  title="Set as primary ticker for detailed analysis"
                >
                  {sym}
                </button>
                {comparedSymbols.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveSymbol(sym)}
                    aria-label={`Remove ${sym} from comparison`}
                    className="border-l border-slate-200 px-1.5 py-1 text-slate-400 hover:text-slate-700 dark:border-slate-700 dark:hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
          <span className="text-xs text-slate-400 dark:text-slate-500 ml-auto hidden sm:inline">
            Click any symbol to focus technicals &amp; ledger
          </span>
        </div>
      </div>
    </section>
  );
};
