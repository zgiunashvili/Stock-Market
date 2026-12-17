import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { SymbolHistoryPayload } from '../types/market';
import {
  SECTOR_ETFS,
  computePeriodAnalytics,
  formatNumber,
  formatSignedPct,
} from '../utils/financialMath';

interface SectorPerformanceSectionProps {
  sectorSeries: Record<string, SymbolHistoryPayload>;
  benchmarkPayload: SymbolHistoryPayload | null;
  riskFreeRatePct: number;
  loading: boolean;
  comparedSymbols: string[];
  onAddSymbolToCompare: (symbol: string) => void;
}

type SortKey = 'return' | 'volatility' | 'sharpe';

export const SectorPerformanceSection: React.FC<SectorPerformanceSectionProps> = ({
  sectorSeries,
  benchmarkPayload,
  riskFreeRatePct,
  loading,
  comparedSymbols,
  onAddSymbolToCompare,
}) => {
  const [sortBy, setSortBy] = useState<SortKey>('return');

  const rows = useMemo(() => {
    const list = SECTOR_ETFS.map((sec) => {
      const payload = sectorSeries[sec.symbol];
      if (!payload) return null;
      const analytics = computePeriodAnalytics(
        payload,
        benchmarkPayload,
        riskFreeRatePct,
        sec.name
      );
      if (!analytics) return null;
      return {
        symbol: sec.symbol,
        name: sec.name,
        analytics,
      };
    }).filter((r): r is NonNullable<typeof r> => r !== null);

    list.sort((a, b) => {
      if (sortBy === 'volatility') {
        return b.analytics.annualizedVolatilityPct - a.analytics.annualizedVolatilityPct;
      }
      if (sortBy === 'sharpe') {
        return (b.analytics.sharpeRatio ?? -99) - (a.analytics.sharpeRatio ?? -99);
      }
      return b.analytics.totalReturnPct - a.analytics.totalReturnPct;
    });

    return list;
  }, [sectorSeries, benchmarkPayload, riskFreeRatePct, sortBy]);

  const maxAbsReturn = useMemo(() => {
    let maxVal = 1;
    for (const r of rows) {
      const abs = Math.abs(r.analytics.totalReturnPct);
      if (abs > maxVal) maxVal = abs;
    }
    return maxVal;
  }, [rows]);

  return (
    <section
      id="sectors"
      aria-labelledby="sectors-heading"
      className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2
            id="sectors-heading"
            className="font-display text-lg font-bold text-slate-900 dark:text-white"
          >
            GICS Sector ETF Performance
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            SPDR Select Sector ETFs ranked over your selected date span
          </p>
        </div>

        <div
          role="group"
          aria-label="Sort sectors by"
          className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          {(
            [
              { key: 'return', label: 'Period Return' },
              { key: 'sharpe', label: 'Sharpe Ratio' },
              { key: 'volatility', label: 'Volatility' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setSortBy(item.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                sortBy === item.key
                  ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {loading && rows.length === 0 ? (
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-9 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800/60"
            />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Sector ETF data is unavailable for this date range.
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4">Sector</th>
                <th className="py-2.5 px-3">Ticker</th>
                <th className="py-2.5 px-3 w-[34%]">Relative Return Bar</th>
                <th className="py-2.5 px-3 text-right">Return %</th>
                <th className="py-2.5 px-3 text-right">End Close</th>
                <th className="py-2.5 px-3 text-right">Volatility</th>
                <th className="py-2.5 px-3 text-right">Max DD</th>
                <th className="py-2.5 px-3 text-right">Sharpe</th>
                <th className="py-2.5 pl-3 text-right">Compare</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {rows.map(({ symbol, name, analytics }) => {
                const pos = analytics.totalReturnPct >= 0;
                const barWidthPct = Math.min(
                  100,
                  (Math.abs(analytics.totalReturnPct) / maxAbsReturn) * 100
                );
                const inComparison = comparedSymbols.includes(symbol);

                return (
                  <tr
                    key={symbol}
                    className="h-11 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-2 pr-4 font-medium text-slate-900 dark:text-white">
                      {name}
                    </td>
                    <td className="py-2 px-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {symbol}
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex h-3 w-full items-center rounded-xs bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-xs ${
                            pos ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-red-600 dark:bg-red-500'
                          }`}
                          style={{ width: `${barWidthPct.toFixed(1)}%` }}
                        />
                      </div>
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono text-xs font-semibold tabular-nums ${
                        pos
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {formatSignedPct(analytics.totalReturnPct)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                      ${formatNumber(analytics.endPrice)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                      {analytics.annualizedVolatilityPct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-xs text-red-600 tabular-nums dark:text-red-400">
                      {analytics.maxDrawdownPct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-xs text-slate-700 tabular-nums dark:text-slate-200">
                      {analytics.sharpeRatio !== null ? analytics.sharpeRatio.toFixed(2) : '—'}
                    </td>
                    <td className="py-2 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onAddSymbolToCompare(symbol)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          inComparison
                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                        }`}
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        {inComparison ? 'Focus' : 'Compare'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
