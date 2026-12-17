import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Search } from 'lucide-react';
import type { SymbolHistoryPayload } from '../types/market';
import {
  computePeriodAnalytics,
  formatCompactVolume,
  formatNumber,
  formatSignedPct,
} from '../utils/financialMath';

interface HistoricalLedgerSectionProps {
  primaryPayload: SymbolHistoryPayload | null;
  benchmarkPayload: SymbolHistoryPayload | null;
  riskFreeRatePct: number;
}

export const HistoricalLedgerSection: React.FC<HistoricalLedgerSectionProps> = ({
  primaryPayload,
  benchmarkPayload,
  riskFreeRatePct,
}) => {
  const [dateFilter, setDateFilter] = useState('');
  const [sortDesc, setSortDesc] = useState(true);
  const [page, setPage] = useState(0);
  const pageSize = 15;

  const analytics = useMemo(
    () =>
      primaryPayload
        ? computePeriodAnalytics(primaryPayload, benchmarkPayload, riskFreeRatePct)
        : null,
    [primaryPayload, benchmarkPayload, riskFreeRatePct]
  );

  const enrichedRows = useMemo(() => {
    if (!primaryPayload) return [];
    const bars = primaryPayload.bars;
    const rows = bars.map((b, idx) => {
      const prev = idx > 0 ? bars[idx - 1].close : primaryPayload.priorClose;
      const dailyPct = prev && prev > 0 ? ((b.close - prev) / prev) * 100 : 0;
      const intradayRangePct = b.low > 0 ? ((b.high - b.low) / b.low) * 100 : 0;
      return {
        ...b,
        dailyPct,
        intradayRangePct,
      };
    });

    const filtered = dateFilter.trim()
      ? rows.filter((r) => r.date.includes(dateFilter.trim()))
      : rows;

    return sortDesc ? [...filtered].reverse() : filtered;
  }, [primaryPayload, dateFilter, sortDesc]);

  const totalPages = Math.max(1, Math.ceil(enrichedRows.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = enrichedRows.slice(safePage * pageSize, (safePage + 1) * pageSize);

  return (
    <section
      id="ledger"
      aria-labelledby="ledger-heading"
      className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2
            id="ledger-heading"
            className="font-display text-lg font-bold text-slate-900 dark:text-white"
          >
            Daily Historical Ledger ({primaryPayload?.meta.symbol ?? '—'})
          </h2>
          {analytics && (
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{analytics.tradingDays} trading sessions</span>
              <span aria-hidden="true">·</span>
              <span>
                Best Day: <strong className="font-mono text-emerald-700 dark:text-emerald-400">{formatSignedPct(analytics.bestDayPct)}</strong> ({analytics.bestDayDate})
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Worst Day: <strong className="font-mono text-red-600 dark:text-red-400">{formatSignedPct(analytics.worstDayPct)}</strong> ({analytics.worstDayDate})
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800/70">
            <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(0);
              }}
              placeholder="Filter date (e.g. 2026-08)"
              aria-label="Filter trading sessions by date"
              className="w-40 bg-transparent font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
            />
          </div>

          <button
            type="button"
            onClick={() => setSortDesc((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sortDesc ? 'Newest First' : 'Oldest First'}</span>
          </button>
        </div>
      </div>

      {pageRows.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No trading sessions match your current date filter.
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 px-3 text-right">Open</th>
                  <th className="py-2.5 px-3 text-right">High</th>
                  <th className="py-2.5 px-3 text-right">Low</th>
                  <th className="py-2.5 px-3 text-right">Close</th>
                  <th className="py-2.5 px-3 text-right">Adj Close</th>
                  <th className="py-2.5 px-3 text-right">Daily %</th>
                  <th className="py-2.5 px-3 text-right">Range %</th>
                  <th className="py-2.5 pl-3 text-right">Volume</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {pageRows.map((row) => {
                  const pos = row.dailyPct >= 0;
                  return (
                    <tr
                      key={row.date}
                      className="h-10 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2 pr-4 font-mono font-medium text-slate-900 tabular-nums dark:text-white">
                        {row.date}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {formatNumber(row.open)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {formatNumber(row.high)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {formatNumber(row.low)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                        {formatNumber(row.close)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-500 tabular-nums dark:text-slate-400">
                        {formatNumber(row.adjClose)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${
                          pos
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {formatSignedPct(row.dailyPct)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-500 tabular-nums dark:text-slate-400">
                        {row.intradayRangePct.toFixed(2)}%
                      </td>
                      <td className="py-2 pl-3 text-right font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {row.volume > 0 ? formatCompactVolume(row.volume) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Showing {safePage * pageSize + 1}–
              {Math.min((safePage + 1) * pageSize, enrichedRows.length)} of {enrichedRows.length}{' '}
              sessions
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="rounded-md border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Previous
              </button>
              <span className="font-mono tabular-nums">
                Page {safePage + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                className="rounded-md border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
