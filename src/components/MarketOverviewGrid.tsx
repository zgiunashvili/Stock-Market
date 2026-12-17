import React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type { OhlcvBar, SymbolHistoryPayload } from '../types/market';
import {
  BENCHMARK_ITEMS,
  computePeriodAnalytics,
  formatNumber,
  formatSignedPct,
} from '../utils/financialMath';

interface MarketOverviewGridProps {
  benchmarkSeries: Record<string, SymbolHistoryPayload>;
  riskFreeRatePct: number;
  loading: boolean;
  primarySymbol: string;
  onFocusSymbol: (symbol: string) => void;
}

function buildSparklinePath(bars: OhlcvBar[], width: number, height: number): string {
  if (bars.length < 2) return '';
  let min = Infinity;
  let max = -Infinity;
  for (const b of bars) {
    if (b.close < min) min = b.close;
    if (b.close > max) max = b.close;
  }
  const range = max - min || 1;
  return bars
    .map((b, i) => {
      const x = (i / (bars.length - 1)) * width;
      const y = height - ((b.close - min) / range) * (height - 4) - 2;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export const MarketOverviewGrid: React.FC<MarketOverviewGridProps> = ({
  benchmarkSeries,
  riskFreeRatePct,
  loading,
  primarySymbol,
  onFocusSymbol,
}) => {
  const sp500 = benchmarkSeries['^GSPC'] ?? null;

  return (
    <section id="overview" aria-labelledby="overview-heading" className="scroll-mt-20">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2
            id="overview-heading"
            className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white"
          >
            Major Market Benchmarks
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Period performance across U.S. equity indices and volatility between your selected dates
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {BENCHMARK_ITEMS.map((item) => {
          const payload = benchmarkSeries[item.symbol];
          const analytics = payload
            ? computePeriodAnalytics(payload, sp500, riskFreeRatePct, item.label)
            : null;
          const isFocused = primarySymbol === item.symbol;
          const isVix = item.symbol === '^VIX';

          if (loading && !analytics) {
            return (
              <div
                key={item.symbol}
                className="h-[152px] animate-pulse rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-4 h-7 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-6 h-8 w-full rounded bg-slate-100 dark:bg-slate-800/60" />
              </div>
            );
          }

          if (!analytics || !payload) {
            return (
              <div
                key={item.symbol}
                className="flex h-[152px] flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="text-xs font-semibold text-slate-500">{item.label}</span>
                <span className="text-xs text-slate-400">No data in range</span>
              </div>
            );
          }

          const positive = analytics.totalReturnPct >= 0;
          const strokeColor = isVix
            ? '#D97706'
            : positive
            ? '#16A34A'
            : '#DC2626';
          const sparkPath = buildSparklinePath(payload.bars, 160, 38);

          return (
            <button
              key={item.symbol}
              type="button"
              onClick={() => onFocusSymbol(item.symbol)}
              className={`group flex flex-col justify-between rounded-xl border bg-white p-4 text-left transition-colors dark:bg-slate-900 ${
                isFocused
                  ? 'border-blue-600 ring-1 ring-blue-600 dark:border-blue-500 dark:ring-blue-500'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {item.shortLabel}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {item.symbol}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-0.5 font-mono text-xs font-semibold tabular-nums shrink-0 ${
                    isVix
                      ? 'text-amber-700 dark:text-amber-400'
                      : positive
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {positive ? (
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {formatSignedPct(analytics.totalReturnPct)}
                </span>
              </div>

              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                  {formatNumber(analytics.endPrice)}
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {analytics.pointChange >= 0 ? '+' : ''}
                  {formatNumber(analytics.pointChange)} pts
                </span>
              </div>

              <div className="mt-2">
                <svg
                  viewBox="0 0 160 38"
                  className="h-9 w-full overflow-visible"
                  aria-hidden="true"
                >
                  <path
                    d={sparkPath}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                  <span>L {formatNumber(analytics.periodLow, 0)}</span>
                  <span>H {formatNumber(analytics.periodHigh, 0)}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
