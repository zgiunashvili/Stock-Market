import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Layers } from 'lucide-react';
import type { SymbolHistoryPayload, TopGainersResponse } from '../types/market';
import {
  computePeriodAnalytics,
  computeTechnicalSummary,
  formatCompactVolume,
  formatNumber,
  formatSignedPct,
} from '../utils/financialMath';

interface TopGainersSectionProps {
  data: TopGainersResponse | null;
  selectedDays: 1 | 5 | 10;
  onSelectDays: (days: 1 | 5 | 10) => void;
  loading: boolean;
  error: string | null;
  benchmarkPayload: SymbolHistoryPayload | null;
  riskFreeRatePct: number;
  showFullAnalytics: boolean;
  onToggleFullAnalytics: (show: boolean) => void;
  onFocusSymbol: (symbol: string) => void;
  onCompareTopGainers: (symbols: string[]) => void;
}

const DAY_OPTIONS: Array<{ days: 1 | 5 | 10; label: string }> = [
  { days: 1, label: 'Last 1 Day (n=1)' },
  { days: 5, label: 'Last 5 Days (n=5)' },
  { days: 10, label: 'Last 10 Days (n=10)' },
];

export const TopGainersSection: React.FC<TopGainersSectionProps> = ({
  data,
  selectedDays,
  onSelectDays,
  loading,
  error,
  benchmarkPayload,
  riskFreeRatePct,
  showFullAnalytics,
  onToggleFullAnalytics,
  onFocusSymbol,
  onCompareTopGainers,
}) => {
  const [selectedGainerSymbol, setSelectedGainerSymbol] = useState<string | null>(null);

  const enrichedGainers = useMemo(() => {
    if (!data?.gainers) return [];
    return data.gainers.map((item) => {
      const analytics = computePeriodAnalytics(
        item.history,
        benchmarkPayload,
        riskFreeRatePct,
        item.name
      );
      const technicals = computeTechnicalSummary(item.history);
      return {
        ...item,
        analytics,
        technicals,
      };
    });
  }, [data, benchmarkPayload, riskFreeRatePct]);

  const spotlight = useMemo(() => {
    if (enrichedGainers.length === 0) return null;
    if (selectedGainerSymbol) {
      const found = enrichedGainers.find((g) => g.symbol === selectedGainerSymbol);
      if (found) return found;
    }
    return enrichedGainers[0];
  }, [enrichedGainers, selectedGainerSymbol]);

  const handleLoadTop5 = () => {
    const syms = enrichedGainers.slice(0, 5).map((g) => g.symbol);
    if (syms.length > 0) {
      onCompareTopGainers(syms);
    }
  };

  return (
    <section
      id="gainers"
      aria-labelledby="gainers-heading"
      className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2
            id="gainers-heading"
            className="font-display text-lg font-bold text-slate-900 dark:text-white"
          >
            Top 10 Market Gainers (Last {selectedDays} Trading {selectedDays === 1 ? 'Day' : 'Days'})
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Screened across {data?.universeCount ?? 80} liquid S&amp;P 500 &amp; NASDAQ-100 equities
            </span>
            {data?.asOfDate && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">As of {data.asOfDate}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Click any row to inspect full period &amp; technical analytics</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Top gainers lookback window"
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
          >
            {DAY_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                role="tab"
                aria-selected={selectedDays === opt.days}
                onClick={() => {
                  onSelectDays(opt.days);
                  onToggleFullAnalytics(true);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedDays === opt.days
                    ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onToggleFullAnalytics(!showFullAnalytics)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              showFullAnalytics
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            {showFullAnalytics ? 'Full Analytics: On' : 'Show Full Analytics'}
          </button>

          <button
            type="button"
            onClick={handleLoadTop5}
            disabled={enrichedGainers.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Compare Top 5 in Chart</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading && enrichedGainers.length === 0 ? (
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-11 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800/60"
            />
          ))}
        </div>
      ) : enrichedGainers.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          No top gainers data available right now.
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-3">#</th>
                  <th className="py-2.5 pr-4">Ticker &amp; Company</th>
                  <th className="py-2.5 px-2.5 text-right">{selectedDays}D Gain</th>
                  <th className="py-2.5 px-2.5 text-right">Last Close</th>
                  {showFullAnalytics && (
                    <>
                      <th className="py-2.5 px-2.5 text-right">Period Return</th>
                      <th className="py-2.5 px-2.5 text-right">CAGR</th>
                      <th className="py-2.5 px-2.5 text-right">Ann. Vol</th>
                      <th className="py-2.5 px-2.5 text-right">Sharpe</th>
                      <th className="py-2.5 px-2.5 text-right">Max DD</th>
                      <th className="py-2.5 px-2.5 text-right">Beta</th>
                      <th className="py-2.5 px-2.5 text-right">RSI (14)</th>
                      <th className="py-2.5 px-2.5 text-right">Trend</th>
                      <th className="py-2.5 px-2.5 text-right">Avg Vol</th>
                    </>
                  )}
                  <th className="py-2.5 pl-3 text-right">Workbench</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {enrichedGainers.map((g) => {
                  const isSelected = spotlight?.symbol === g.symbol;
                  const a = g.analytics;
                  const t = g.technicals;
                  const periodPos = (a?.totalReturnPct ?? 0) >= 0;

                  return (
                    <tr
                      key={g.symbol}
                      onClick={() => setSelectedGainerSymbol(g.symbol)}
                      className={`h-12 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2 pr-3 font-mono font-semibold text-slate-400 tabular-nums">
                        {String(g.rank).padStart(2, '0')}
                      </td>
                      <td className="py-2 pr-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {g.symbol}
                          </span>
                          <span className="text-[11px] text-slate-400">·</span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {g.sector}
                          </span>
                        </div>
                        <div className="max-w-[200px] truncate text-[11px] text-slate-600 dark:text-slate-300">
                          {g.name}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-0.5 font-mono font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatSignedPct(g.nDayReturnPct)}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                          +${formatNumber(g.nDayPointChange)}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                        ${formatNumber(g.latestClose)}
                      </td>

                      {showFullAnalytics && (
                        <>
                          <td
                            className={`py-2 px-2.5 text-right font-mono font-semibold tabular-nums ${
                              periodPos
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {a ? formatSignedPct(a.totalReturnPct) : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-slate-300">
                            {a && a.cagrPct !== null ? formatSignedPct(a.cagrPct) : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-slate-300">
                            {a ? `${a.annualizedVolatilityPct.toFixed(1)}%` : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                            {a && a.sharpeRatio !== null ? a.sharpeRatio.toFixed(2) : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-red-600 tabular-nums dark:text-red-400">
                            {a ? `${a.maxDrawdownPct.toFixed(1)}%` : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-slate-300">
                            {a && a.beta !== null ? a.beta.toFixed(2) : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-slate-700 tabular-nums dark:text-slate-300">
                            {t && t.rsi14 !== null ? t.rsi14.toFixed(1) : '—'}
                          </td>
                          <td
                            className={`py-2 px-2.5 text-right font-mono font-semibold ${
                              t?.trendLabel === 'Bullish'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : t?.trendLabel === 'Bearish'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {t ? t.trendLabel : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-slate-300">
                            {a ? formatCompactVolume(a.avgVolume) : '—'}
                          </td>
                        </>
                      )}

                      <td className="py-2 pl-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onFocusSymbol(g.symbol);
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-600 hover:text-blue-600 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-400 dark:hover:text-blue-400"
                        >
                          Focus Chart
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Full Ticker Analytics Spotlight for the selected Gainer */}
          {showFullAnalytics && spotlight && spotlight.analytics && (
            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Full Analytics Spotlight: {spotlight.name} ({spotlight.symbol})
                </div>
                <div className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {selectedDays}D Window: {spotlight.fromDate} (${formatNumber(spotlight.nDaysAgoClose)}) →{' '}
                  {spotlight.asOfDate} (${formatNumber(spotlight.latestClose)})
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Period High / Low</div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-white">
                    ${formatNumber(spotlight.analytics.periodHigh)} / $
                    {formatNumber(spotlight.analytics.periodLow)}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {spotlight.analytics.periodHighDate} · {spotlight.analytics.periodLowDate}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Alpha / Sortino</div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-white">
                    {spotlight.analytics.alphaPct !== null
                      ? formatSignedPct(spotlight.analytics.alphaPct)
                      : '—'}{' '}
                    /{' '}
                    {spotlight.analytics.sortinoRatio !== null
                      ? spotlight.analytics.sortinoRatio.toFixed(2)
                      : '—'}
                  </div>
                  <div className="text-[10px] text-slate-400">vs S&amp;P 500</div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Win Rate</div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-white">
                    {spotlight.analytics.winRatePct.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    {spotlight.analytics.tradingDays} sessions
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Best Session</div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {formatSignedPct(spotlight.analytics.bestDayPct)}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {spotlight.analytics.bestDayDate}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Worst Session</div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    {formatSignedPct(spotlight.analytics.worstDayPct)}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {spotlight.analytics.worstDayDate}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Moving Averages (20 / 50 / 200)
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-white">
                    {spotlight.technicals?.sma20 !== null && spotlight.technicals?.sma20 !== undefined
                      ? formatNumber(spotlight.technicals.sma20, 0)
                      : '—'}{' '}
                    /{' '}
                    {spotlight.technicals?.sma50 !== null && spotlight.technicals?.sma50 !== undefined
                      ? formatNumber(spotlight.technicals.sma50, 0)
                      : '—'}{' '}
                    /{' '}
                    {spotlight.technicals?.sma200 !== null &&
                    spotlight.technicals?.sma200 !== undefined
                      ? formatNumber(spotlight.technicals.sma200, 0)
                      : '—'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    MACD{' '}
                    {spotlight.technicals?.macdLine !== null &&
                    spotlight.technicals?.macdLine !== undefined
                      ? spotlight.technicals.macdLine.toFixed(2)
                      : '—'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
