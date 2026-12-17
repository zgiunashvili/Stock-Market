import React, { useEffect, useMemo, useState } from 'react';
import type { SymbolHistoryPayload } from '../types/market';
import {
  CHART_PALETTE,
  computeCorrelationMatrix,
  computeDailyReturns,
  computePeriodAnalytics,
  computeReturnDistribution,
  computeTechnicalSummary,
  formatCurrency,
  formatNumber,
  formatSignedPct,
  simulateDcaBacktest,
} from '../utils/financialMath';

type ToolTab = 'risk' | 'dca' | 'correlation' | 'technicals';

interface FinancialAnalysisToolsProps {
  seriesMap: Record<string, SymbolHistoryPayload>;
  comparedSymbols: string[];
  primarySymbol: string;
  benchmarkPayload: SymbolHistoryPayload | null;
  riskFreeRatePct: number;
}

export const FinancialAnalysisTools: React.FC<FinancialAnalysisToolsProps> = ({
  seriesMap,
  comparedSymbols,
  primarySymbol,
  benchmarkPayload,
  riskFreeRatePct,
}) => {
  const [activeTab, setActiveTab] = useState<ToolTab>('risk');

  // DCA Simulator state
  const [lumpSum, setLumpSum] = useState(10000);
  const [monthlyContribution, setMonthlyContribution] = useState(500);
  const [useAdjClose, setUseAdjClose] = useState(true);
  const [dcaHoverIdx, setDcaHoverIdx] = useState<number | null>(null);

  // Portfolio Builder weights
  const [weights, setWeights] = useState<Record<string, number>>({});

  useEffect(() => {
    setWeights((prev) => {
      const next: Record<string, number> = {};
      const equal = Math.floor(100 / Math.max(1, comparedSymbols.length));
      comparedSymbols.forEach((sym, i) => {
        if (prev[sym] !== undefined) {
          next[sym] = prev[sym];
        } else {
          next[sym] =
            i === 0
              ? 100 - equal * (comparedSymbols.length - 1)
              : equal;
        }
      });
      return next;
    });
  }, [comparedSymbols]);

  const primaryPayload = seriesMap[primarySymbol] ?? null;

  // Tool 1: Risk & Return Matrix
  const analyticsList = useMemo(() => {
    const syms = Array.from(new Set([...comparedSymbols, '^GSPC']));
    return syms
      .map((sym) => {
        const p = seriesMap[sym] ?? (sym === '^GSPC' ? benchmarkPayload : null);
        if (!p) return null;
        return computePeriodAnalytics(p, benchmarkPayload, riskFreeRatePct);
      })
      .filter((a): a is NonNullable<typeof a> => a !== null);
  }, [comparedSymbols, seriesMap, benchmarkPayload, riskFreeRatePct]);

  // Tool 2: DCA Simulation
  const dcaResult = useMemo(() => {
    if (!primaryPayload) return null;
    return simulateDcaBacktest(
      primaryPayload,
      benchmarkPayload,
      lumpSum,
      monthlyContribution,
      useAdjClose
    );
  }, [primaryPayload, benchmarkPayload, lumpSum, monthlyContribution, useAdjClose]);

  // Tool 3: Correlation Matrix & Blended Portfolio
  const activePayloads = useMemo(
    () =>
      comparedSymbols
        .map((s) => seriesMap[s])
        .filter((p): p is SymbolHistoryPayload => Boolean(p && p.bars.length >= 2)),
    [comparedSymbols, seriesMap]
  );

  const correlation = useMemo(() => computeCorrelationMatrix(activePayloads), [activePayloads]);

  const blendedPortfolio = useMemo(() => {
    if (activePayloads.length === 0) return null;
    const rawWeights = activePayloads.map((p) => Math.max(0, weights[p.meta.symbol] ?? 0));
    const sumW = rawWeights.reduce((s, v) => s + v, 0);
    if (sumW <= 0) return null;
    const normWeights = rawWeights.map((w) => w / sumW);

    const returnMaps = activePayloads.map((p) => {
      const daily = computeDailyReturns(p.bars, false);
      return new Map(daily.map((d) => [d.date, d.ret]));
    });

    const masterDates = Array.from(returnMaps[0].keys());
    const blendedDaily: number[] = [];
    for (const date of masterDates) {
      let portRet = 0;
      let valid = true;
      for (let i = 0; i < returnMaps.length; i += 1) {
        const r = returnMaps[i].get(date);
        if (r === undefined) {
          valid = false;
          break;
        }
        portRet += normWeights[i] * r;
      }
      if (valid) blendedDaily.push(portRet);
    }

    if (blendedDaily.length < 2) return null;
    let cum = 1;
    let peak = 1;
    let maxDd = 0;
    for (const r of blendedDaily) {
      cum *= 1 + r;
      if (cum > peak) peak = cum;
      const dd = ((cum - peak) / peak) * 100;
      if (dd < maxDd) maxDd = dd;
    }

    const totalRetPct = (cum - 1) * 100;
    const mean = blendedDaily.reduce((s, v) => s + v, 0) / blendedDaily.length;
    const variance =
      blendedDaily.reduce((s, v) => s + (v - mean) ** 2, 0) / (blendedDaily.length - 1);
    const annVolPct = Math.sqrt(variance) * Math.sqrt(252) * 100;
    const annRetPct = mean * 252 * 100;
    const sharpe = annVolPct > 0.0001 ? (annRetPct - riskFreeRatePct) / annVolPct : null;

    return {
      totalRetPct,
      annVolPct,
      sharpe,
      maxDd,
      normWeights,
    };
  }, [activePayloads, weights, riskFreeRatePct]);

  // Tool 4: Technical Signals & Return Distribution
  const technicals = useMemo(
    () => (primaryPayload ? computeTechnicalSummary(primaryPayload) : null),
    [primaryPayload]
  );

  const histogram = useMemo(
    () => (primaryPayload ? computeReturnDistribution(primaryPayload.bars) : []),
    [primaryPayload]
  );

  const maxBucketCount = useMemo(
    () => Math.max(1, ...histogram.map((b) => b.count)),
    [histogram]
  );

  return (
    <section
      id="tools"
      aria-labelledby="tools-heading"
      className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2
            id="tools-heading"
            className="font-display text-lg font-bold text-slate-900 dark:text-white"
          >
            Financial Analysis Workbench
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Quantitative risk metrics, dollar-cost averaging backtest, correlation matrix, and technical indicators
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Financial analysis tool tabs"
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          {(
            [
              { key: 'risk', label: 'Risk & Return' },
              { key: 'dca', label: 'Investment & DCA' },
              { key: 'correlation', label: 'Correlation & Weights' },
              { key: 'technicals', label: 'Technicals & Distribution' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.key
                  ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: RISK & RETURN MATRIX */}
      {activeTab === 'risk' && (
        <div className="mt-5 overflow-x-auto">
          {analyticsList.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Select a valid date window with at least 2 trading days to compute risk metrics.
            </p>
          ) : (
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Symbol</th>
                  <th className="py-2.5 px-2.5 text-right">Start</th>
                  <th className="py-2.5 px-2.5 text-right">End</th>
                  <th className="py-2.5 px-2.5 text-right">Total Return</th>
                  <th className="py-2.5 px-2.5 text-right">CAGR</th>
                  <th className="py-2.5 px-2.5 text-right">Ann. Vol</th>
                  <th className="py-2.5 px-2.5 text-right">Sharpe</th>
                  <th className="py-2.5 px-2.5 text-right">Sortino</th>
                  <th className="py-2.5 px-2.5 text-right">Max Drawdown</th>
                  <th className="py-2.5 px-2.5 text-right">Beta</th>
                  <th className="py-2.5 px-2.5 text-right">Alpha</th>
                  <th className="py-2.5 pl-2.5 text-right">Win Days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {analyticsList.map((a) => {
                  const pos = a.totalReturnPct >= 0;
                  const isFocus = a.symbol === primarySymbol;
                  return (
                    <tr
                      key={a.symbol}
                      className={`h-11 ${
                        isFocus
                          ? 'bg-blue-50/50 dark:bg-blue-950/20'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2 pr-4">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {a.symbol}
                        </div>
                        <div className="max-w-[150px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {a.name}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatNumber(a.startPrice)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                        {formatNumber(a.endPrice)}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-mono font-semibold tabular-nums ${
                          pos
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {formatSignedPct(a.totalReturnPct)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {a.cagrPct !== null ? formatSignedPct(a.cagrPct) : '—'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {a.annualizedVolatilityPct.toFixed(2)}%
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {a.sharpeRatio !== null ? a.sharpeRatio.toFixed(2) : '—'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {a.sortinoRatio !== null ? a.sortinoRatio.toFixed(2) : '—'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                        <div>{a.maxDrawdownPct.toFixed(2)}%</div>
                        <div className="text-[10px] text-slate-400">
                          {a.maxDrawdownTroughDate}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {a.beta !== null ? a.beta.toFixed(2) : '—'}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-mono tabular-nums ${
                          (a.alphaPct ?? 0) >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {a.alphaPct !== null ? formatSignedPct(a.alphaPct) : '—'}
                      </td>
                      <td className="py-2 pl-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {a.winRatePct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 2: INVESTMENT & DCA SIMULATOR */}
      {activeTab === 'dca' && (
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-4 dark:border-slate-800 dark:bg-slate-800/40">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Backtest Parameters ({primarySymbol})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Simulates investing on the first trading day of your selected date range plus monthly additions
                </p>
              </div>

              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Initial Lump Sum ($)
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={lumpSum}
                  onChange={(e) => setLumpSum(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Monthly Recurring Contribution ($)
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={monthlyContribution}
                  onChange={(e) =>
                    setMonthlyContribution(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAdjClose}
                  onChange={(e) => setUseAdjClose(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Use Dividend-Adjusted Close</span>
              </label>
            </div>

            {dcaResult && (
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Total Invested</div>
                  <div className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums dark:text-white">
                    {formatCurrency(dcaResult.totalInvested)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Ending Value</div>
                  <div className="mt-1 font-mono text-base font-bold text-blue-600 tabular-nums dark:text-blue-400">
                    {formatCurrency(dcaResult.endingValue)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Net Profit / ROI</div>
                  <div
                    className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                      dcaResult.netProfit >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatCurrency(dcaResult.netProfit)} ({formatSignedPct(dcaResult.totalRoiPct)})
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">S&amp;P 500 Benchmark</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                    {formatCurrency(dcaResult.benchmarkEndingValue)} (
                    {formatSignedPct(dcaResult.benchmarkRoiPct)})
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-8">
            {dcaResult && dcaResult.points.length >= 2 ? (
              <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                      <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
                      {primarySymbol} Value
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" />
                      S&amp;P 500 Benchmark
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-400" />
                      Invested Cost Basis
                    </span>
                  </div>
                  {(() => {
                    const pt =
                      dcaResult.points[
                        dcaHoverIdx !== null ? dcaHoverIdx : dcaResult.points.length - 1
                      ];
                    return (
                      <div className="font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {pt.date} · Value {formatCurrency(pt.portfolioValue)} · Basis{' '}
                        {formatCurrency(pt.investedCapital)}
                      </div>
                    );
                  })()}
                </div>

                {(() => {
                  const W = 680;
                  const H = 260;
                  const P = { t: 16, r: 58, b: 28, l: 12 };
                  const pw = W - P.l - P.r;
                  const ph = H - P.t - P.b;
                  const pts = dcaResult.points;
                  let maxV = 1;
                  for (const pt of pts) {
                    maxV = Math.max(maxV, pt.portfolioValue, pt.benchmarkValue, pt.investedCapital);
                  }
                  const toX = (i: number) => P.l + (i / (pts.length - 1)) * pw;
                  const toY = (v: number) => P.t + ph - (v / (maxV * 1.08)) * ph;

                  const makePath = (pick: (p: (typeof pts)[number]) => number) =>
                    pts
                      .map(
                        (p, i) =>
                          `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(pick(p)).toFixed(1)}`
                      )
                      .join(' ');

                  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => maxV * 1.08 * r);

                  return (
                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      className="h-auto w-full select-none cursor-crosshair"
                      onMouseMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const rx = ((e.clientX - rect.left) / rect.width) * W;
                        const clamped = Math.max(P.l, Math.min(P.l + pw, rx));
                        const idx = Math.round(((clamped - P.l) / pw) * (pts.length - 1));
                        setDcaHoverIdx(Math.max(0, Math.min(pts.length - 1, idx)));
                      }}
                      onMouseLeave={() => setDcaHoverIdx(null)}
                    >
                      {yTicks.map((tv, i) => (
                        <g key={i}>
                          <line
                            x1={P.l}
                            x2={P.l + pw}
                            y1={toY(tv)}
                            y2={toY(tv)}
                            stroke="currentColor"
                            className="text-slate-100 dark:text-slate-800"
                          />
                          <text
                            x={P.l + pw + 6}
                            y={toY(tv) + 4}
                            fontSize="10"
                            className="fill-slate-400 font-mono tabular-nums"
                          >
                            ${Math.round(tv / 1000)}k
                          </text>
                        </g>
                      ))}
                      <path
                        d={makePath((p) => p.investedCapital)}
                        fill="none"
                        stroke="#94A3B8"
                        strokeWidth="1.5"
                        strokeDasharray="4 3"
                      />
                      <path
                        d={makePath((p) => p.benchmarkValue)}
                        fill="none"
                        stroke="#0D9488"
                        strokeWidth="1.75"
                      />
                      <path
                        d={makePath((p) => p.portfolioValue)}
                        fill="none"
                        stroke="#1A73E8"
                        strokeWidth="2.4"
                      />
                      {dcaHoverIdx !== null && (
                        <line
                          x1={toX(dcaHoverIdx)}
                          x2={toX(dcaHoverIdx)}
                          y1={P.t}
                          y2={P.t + ph}
                          stroke="currentColor"
                          className="text-slate-400"
                          strokeDasharray="3 3"
                        />
                      )}
                      <text
                        x={P.l}
                        y={H - 8}
                        fontSize="10"
                        className="fill-slate-400 font-mono tabular-nums"
                      >
                        {pts[0].date}
                      </text>
                      <text
                        x={P.l + pw}
                        y={H - 8}
                        textAnchor="end"
                        fontSize="10"
                        className="fill-slate-400 font-mono tabular-nums"
                      >
                        {pts[pts.length - 1].date}
                      </text>
                    </svg>
                  );
                })()}
              </div>
            ) : (
              <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500 dark:border-slate-700">
                Select a date span with at least 2 sessions to simulate portfolio growth.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CORRELATION MATRIX & PORTFOLIO BUILDER */}
      {activeTab === 'correlation' && (
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Daily Return Correlation Matrix
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Pearson correlation (−1.00 inverse to +1.00 lockstep) across active symbols
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-center font-mono text-xs tabular-nums">
                <thead>
                  <tr>
                    <th className="p-2 text-left text-slate-500">Asset</th>
                    {correlation.symbols.map((s) => (
                      <th key={s} className="p-2 font-semibold text-slate-700 dark:text-slate-300">
                        {s}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {correlation.symbols.map((rowSym, rIdx) => (
                    <tr key={rowSym}>
                      <td className="p-2 text-left font-semibold text-slate-900 dark:text-white">
                        {rowSym}
                      </td>
                      {correlation.matrix[rIdx].map((val, cIdx) => {
                        const isDiag = rIdx === cIdx;
                        const bgClass = isDiag
                          ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          : val >= 0.7
                          ? 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200'
                          : val >= 0.3
                          ? 'bg-blue-50 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300'
                          : val <= -0.2
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                          : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300';
                        return (
                          <td
                            key={`${rowSym}-${correlation.symbols[cIdx]}`}
                            className={`border border-white p-2.5 font-semibold dark:border-slate-900 ${bgClass}`}
                          >
                            {val.toFixed(2)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Custom Allocation Stress-Test
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Adjust target weights below to inspect blended period return, volatility, and Sharpe ratio
              </p>
            </div>

            <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              {activePayloads.map((p, idx) => {
                const sym = p.meta.symbol;
                const rawW = weights[sym] ?? 0;
                const normPct = blendedPortfolio
                  ? (blendedPortfolio.normWeights[idx] * 100).toFixed(1)
                  : '0.0';
                return (
                  <div key={sym} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 font-mono font-semibold text-slate-900 dark:text-white">
                        <span
                          className="h-2.5 w-2.5 rounded-xs"
                          style={{
                            backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length],
                          }}
                        />
                        {sym}
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        Normalized: {normPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={rawW}
                      onChange={(e) =>
                        setWeights((prev) => ({
                          ...prev,
                          [sym]: Number(e.target.value),
                        }))
                      }
                      aria-label={`Portfolio weight for ${sym}`}
                      className="w-full accent-blue-600"
                    />
                  </div>
                );
              })}
            </div>

            {blendedPortfolio && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Blended Return</div>
                  <div
                    className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                      blendedPortfolio.totalRetPct >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatSignedPct(blendedPortfolio.totalRetPct)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Ann. Volatility</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                    {blendedPortfolio.annVolPct.toFixed(2)}%
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Blended Sharpe</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                    {blendedPortfolio.sharpe !== null ? blendedPortfolio.sharpe.toFixed(2) : '—'}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Max Drawdown</div>
                  <div className="mt-1 font-mono text-sm font-bold text-red-600 tabular-nums dark:text-red-400">
                    {blendedPortfolio.maxDd.toFixed(2)}%
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: TECHNICAL SIGNALS & RETURN DISTRIBUTION */}
      {activeTab === 'technicals' && (
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Technical Posture ({primarySymbol})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Calculated as of the selected End Date using 200-day warmup history
                </p>
              </div>
              {technicals && (
                <span
                  className={`font-mono text-xs font-bold ${
                    technicals.trendLabel === 'Bullish'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : technicals.trendLabel === 'Bearish'
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  Signal: {technicals.trendLabel}
                </span>
              )}
            </div>

            {technicals ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">RSI (14)</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                    {technicals.rsi14 !== null ? technicals.rsi14.toFixed(1) : '—'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {technicals.rsi14 === null
                      ? 'Insufficient data'
                      : technicals.rsi14 >= 70
                      ? 'Overbought zone'
                      : technicals.rsi14 <= 30
                      ? 'Oversold zone'
                      : 'Neutral momentum'}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">MACD (12,26,9)</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                    {technicals.macdLine !== null ? technicals.macdLine.toFixed(2) : '—'}
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    Sig {technicals.macdSignal !== null ? technicals.macdSignal.toFixed(2) : '—'}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">SMA 20</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                    {technicals.sma20 !== null ? formatNumber(technicals.sma20) : '—'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {technicals.sma20 !== null
                      ? technicals.latestClose >= technicals.sma20
                        ? 'Above SMA 20'
                        : 'Below SMA 20'
                      : '—'}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">SMA 50</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                    {technicals.sma50 !== null ? formatNumber(technicals.sma50) : '—'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {technicals.sma50 !== null
                      ? technicals.latestClose >= technicals.sma50
                        ? 'Above SMA 50'
                        : 'Below SMA 50'
                      : '—'}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">SMA 200</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                    {technicals.sma200 !== null ? formatNumber(technicals.sma200) : '—'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {technicals.sma200 !== null
                      ? technicals.latestClose >= technicals.sma200
                        ? 'Above SMA 200'
                        : 'Below SMA 200'
                      : '—'}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Period High / Low
                  </div>
                  <div className="mt-1 font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-white">
                    {formatSignedPct(technicals.distFromHighPct)} vs Hi
                  </div>
                  <div className="font-mono text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400">
                    {formatSignedPct(technicals.distFromLowPct)} vs Lo
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">No technical data available.</p>
            )}
          </div>

          <div className="lg:col-span-6 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Daily Return Frequency Distribution ({primarySymbol})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Count of trading sessions falling into each daily percentage move bucket
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex h-44 items-end gap-2">
                {histogram.map((bucket) => {
                  const heightPct = (bucket.count / maxBucketCount) * 100;
                  const isNeg = bucket.maxPct <= 0;
                  return (
                    <div
                      key={bucket.label}
                      className="flex flex-1 flex-col items-center justify-end h-full"
                    >
                      <span className="mb-1 font-mono text-[11px] font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                        {bucket.count}
                      </span>
                      <div className="flex w-full flex-1 items-end">
                        <div
                          className={`w-full rounded-t-xs transition-all ${
                            isNeg
                              ? 'bg-red-500/80 dark:bg-red-500/75'
                              : 'bg-emerald-600/80 dark:bg-emerald-500/75'
                          }`}
                          style={{ height: `${Math.max(4, heightPct)}%` }}
                        />
                      </div>
                      <span className="mt-2 text-center font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {bucket.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
