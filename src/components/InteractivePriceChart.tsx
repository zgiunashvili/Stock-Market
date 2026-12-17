import React, { useMemo, useState } from 'react';
import type { OhlcvBar, SymbolHistoryPayload } from '../types/market';
import {
  CHART_PALETTE,
  computeBollingerSeries,
  computeDrawdownSeries,
  computeRollingVolatilitySeries,
  computeSmaSeries,
  formatCompactVolume,
  formatNumber,
  formatSignedPct,
} from '../utils/financialMath';

type ChartMode = 'indexed' | 'price' | 'candlestick' | 'drawdown' | 'volatility';

interface InteractivePriceChartProps {
  seriesMap: Record<string, SymbolHistoryPayload>;
  comparedSymbols: string[];
  primarySymbol: string;
  loading: boolean;
}

const CHART_W = 960;
const CHART_H = 380;
const PAD = { top: 24, right: 64, bottom: 34, left: 16 };
const PLOT_W = CHART_W - PAD.left - PAD.right;
const PLOT_H = CHART_H - PAD.top - PAD.bottom;

export const InteractivePriceChart: React.FC<InteractivePriceChartProps> = ({
  seriesMap,
  comparedSymbols,
  primarySymbol,
  loading,
}) => {
  const [mode, setMode] = useState<ChartMode>('indexed');
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(true);
  const [showSma200, setShowSma200] = useState(false);
  const [showBollinger, setShowBollinger] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [pinStartIdx, setPinStartIdx] = useState<number | null>(null);

  const primaryPayload = seriesMap[primarySymbol];
  const primaryBars: OhlcvBar[] = primaryPayload?.bars ?? [];

  // Master date timeline from primary symbol (or longest series)
  const timeline = useMemo(() => {
    if (primaryBars.length > 0) return primaryBars.map((b) => b.date);
    for (const sym of comparedSymbols) {
      if (seriesMap[sym]?.bars?.length) {
        return seriesMap[sym].bars.map((b) => b.date);
      }
    }
    return [];
  }, [primaryBars, comparedSymbols, seriesMap]);

  // Precompute technical overlays for primary symbol
  const overlays = useMemo(() => {
    if (!primaryPayload) {
      return {
        sma20: new Map<string, number>(),
        sma50: new Map<string, number>(),
        sma200: new Map<string, number>(),
        bollinger: new Map<string, { middle: number; upper: number; lower: number }>(),
      };
    }
    const allBars = [...primaryPayload.warmupBars, ...primaryPayload.bars];
    return {
      sma20: computeSmaSeries(allBars, 20),
      sma50: computeSmaSeries(allBars, 50),
      sma200: computeSmaSeries(allBars, 200),
      bollinger: computeBollingerSeries(allBars, 20, 2),
    };
  }, [primaryPayload]);

  // Build plotted lines depending on chart mode
  const chartModel = useMemo(() => {
    if (timeline.length < 2) return null;

    if (mode === 'indexed' || mode === 'drawdown' || mode === 'volatility') {
      const lines: Array<{
        symbol: string;
        name: string;
        color: string;
        values: Array<number | null>;
      }> = [];

      let minY = Infinity;
      let maxY = -Infinity;

      comparedSymbols.forEach((sym, sIdx) => {
        const payload = seriesMap[sym];
        if (!payload || payload.bars.length < 2) return;

        let valMap = new Map<string, number | null>();
        if (mode === 'indexed') {
          const base = payload.bars[0].close;
          for (const b of payload.bars) {
            const pct = base > 0 ? ((b.close - base) / base) * 100 : 0;
            valMap.set(b.date, pct);
          }
        } else if (mode === 'drawdown') {
          for (const pt of computeDrawdownSeries(payload.bars)) {
            valMap.set(pt.date, pt.drawdownPct);
          }
        } else {
          for (const pt of computeRollingVolatilitySeries(payload.bars, 20)) {
            valMap.set(pt.date, pt.volPct);
          }
        }

        const values = timeline.map((d) => {
          const v = valMap.get(d) ?? null;
          if (v !== null) {
            if (v < minY) minY = v;
            if (v > maxY) maxY = v;
          }
          return v;
        });

        lines.push({
          symbol: sym,
          name: payload.meta.name,
          color: CHART_PALETTE[sIdx % CHART_PALETTE.length],
          values,
        });
      });

      if (!Number.isFinite(minY) || !Number.isFinite(maxY)) {
        minY = -5;
        maxY = 5;
      }
      if (mode === 'drawdown') {
        maxY = Math.max(0, maxY);
      }
      const padSpan = (maxY - minY || 4) * 0.1;
      return {
        kind: 'multi' as const,
        lines,
        minY: minY - (mode === 'volatility' ? 0 : padSpan),
        maxY: maxY + (mode === 'drawdown' ? 0.5 : padSpan),
      };
    }

    // Price or Candlestick for primary symbol
    if (!primaryPayload || primaryBars.length < 2) return null;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxVol = 0;

    for (const b of primaryBars) {
      if (b.low < minY) minY = b.low;
      if (b.high > maxY) maxY = b.high;
      if (b.volume > maxVol) maxVol = b.volume;
      if (showBollinger) {
        const bb = overlays.bollinger.get(b.date);
        if (bb) {
          if (bb.lower < minY) minY = bb.lower;
          if (bb.upper > maxY) maxY = bb.upper;
        }
      }
      if (showSma20) {
        const v = overlays.sma20.get(b.date);
        if (v !== undefined) {
          if (v < minY) minY = v;
          if (v > maxY) maxY = v;
        }
      }
      if (showSma50) {
        const v = overlays.sma50.get(b.date);
        if (v !== undefined) {
          if (v < minY) minY = v;
          if (v > maxY) maxY = v;
        }
      }
      if (showSma200) {
        const v = overlays.sma200.get(b.date);
        if (v !== undefined) {
          if (v < minY) minY = v;
          if (v > maxY) maxY = v;
        }
      }
    }

    const span = maxY - minY || 1;
    // Leave bottom 18% for volume histogram
    return {
      kind: 'single' as const,
      bars: primaryBars,
      minY: minY - span * 0.22,
      maxY: maxY + span * 0.08,
      maxVol: maxVol || 1,
    };
  }, [
    timeline,
    mode,
    comparedSymbols,
    seriesMap,
    primaryPayload,
    primaryBars,
    overlays,
    showBollinger,
    showSma20,
    showSma50,
    showSma200,
  ]);

  const toX = (idx: number) =>
    PAD.left + (idx / Math.max(1, timeline.length - 1)) * PLOT_W;

  const toY = (val: number, minY: number, maxY: number) => {
    const range = maxY - minY || 1;
    return PAD.top + PLOT_H - ((val - minY) / range) * PLOT_H;
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (timeline.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * CHART_W;
    const clamped = Math.max(PAD.left, Math.min(PAD.left + PLOT_W, relX));
    const ratio = (clamped - PAD.left) / PLOT_W;
    const idx = Math.round(ratio * (timeline.length - 1));
    setHoverIndex(Math.max(0, Math.min(timeline.length - 1, idx)));
  };

  const handleChartClick = () => {
    if (hoverIndex === null) return;
    if (pinStartIdx === null) {
      setPinStartIdx(hoverIndex);
    } else if (pinStartIdx === hoverIndex) {
      setPinStartIdx(null);
    } else {
      setPinStartIdx(hoverIndex);
    }
  };

  const yTicks = useMemo(() => {
    if (!chartModel) return [];
    const count = 5;
    const step = (chartModel.maxY - chartModel.minY) / count;
    return Array.from({ length: count + 1 }, (_, i) => chartModel.minY + i * step);
  }, [chartModel]);

  const xTickIndices = useMemo(() => {
    if (timeline.length < 2) return [];
    const count = Math.min(6, timeline.length);
    const idxs: number[] = [];
    for (let i = 0; i < count; i += 1) {
      idxs.push(Math.round((i / Math.max(1, count - 1)) * (timeline.length - 1)));
    }
    return Array.from(new Set(idxs));
  }, [timeline]);

  // Span measurement between pinned point and hovered point
  const spanMeasure = useMemo(() => {
    if (pinStartIdx === null || hoverIndex === null || !primaryBars.length) return null;
    const i1 = Math.min(pinStartIdx, hoverIndex);
    const i2 = Math.max(pinStartIdx, hoverIndex);
    const b1 = primaryBars[i1];
    const b2 = primaryBars[i2];
    if (!b1 || !b2 || b1.close <= 0) return null;
    const pct = ((b2.close - b1.close) / b1.close) * 100;
    return {
      fromDate: b1.date,
      toDate: b2.date,
      fromClose: b1.close,
      toClose: b2.close,
      pct,
      tradingDays: i2 - i1,
    };
  }, [pinStartIdx, hoverIndex, primaryBars]);

  const activeIdx = hoverIndex !== null ? hoverIndex : Math.max(0, timeline.length - 1);
  const activeDate = timeline[activeIdx];

  return (
    <section
      id="charts"
      aria-labelledby="charts-heading"
      className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Chart Header & Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2
            id="charts-heading"
            className="font-display text-lg font-bold text-slate-900 dark:text-white"
          >
            Interactive Market Trajectory
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Primary: {primaryPayload?.meta.name ?? primarySymbol}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{primarySymbol}</span>
            <span aria-hidden="true">·</span>
            <span>Click chart to pin a date and measure any sub-range</span>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Chart visualization mode"
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          {(
            [
              { key: 'indexed', label: 'Indexed %' },
              { key: 'price', label: 'Price & SMAs' },
              { key: 'candlestick', label: 'Candlestick' },
              { key: 'drawdown', label: 'Drawdown %' },
              { key: 'volatility', label: '20D Volatility' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={mode === tab.key}
              onClick={() => setMode(tab.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === tab.key
                  ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Overlay Toggles or Comparison Legend */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        {mode === 'price' || mode === 'candlestick' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-slate-500 dark:text-slate-400">Overlays:</span>
            <button
              type="button"
              onClick={() => setShowSma20((v) => !v)}
              className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                showSma20
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-400'
              }`}
            >
              SMA 20
            </button>
            <button
              type="button"
              onClick={() => setShowSma50((v) => !v)}
              className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                showSma50
                  ? 'border-amber-600 bg-amber-50 text-amber-700 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-400'
              }`}
            >
              SMA 50
            </button>
            <button
              type="button"
              onClick={() => setShowSma200((v) => !v)}
              className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                showSma200
                  ? 'border-violet-600 bg-violet-50 text-violet-700 dark:border-violet-500 dark:bg-violet-950/60 dark:text-violet-300'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-400'
              }`}
            >
              SMA 200
            </button>
            <button
              type="button"
              onClick={() => setShowBollinger((v) => !v)}
              className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                showBollinger
                  ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-300'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-400'
              }`}
            >
              Bollinger (20, 2)
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-4 text-xs">
            {chartModel?.kind === 'multi' &&
              chartModel.lines.map((line) => {
                const val = line.values[activeIdx];
                return (
                  <div key={line.symbol} className="flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-xs"
                      style={{ backgroundColor: line.color }}
                      aria-hidden="true"
                    />
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {line.symbol}
                    </span>
                    <span className="font-mono text-slate-600 tabular-nums dark:text-slate-300">
                      {val !== null && val !== undefined
                        ? mode === 'volatility'
                          ? `${val.toFixed(2)}%`
                          : formatSignedPct(val)
                        : '—'}
                    </span>
                  </div>
                );
              })}
          </div>
        )}

        {/* Active Hover / Pin Readout */}
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
          {activeDate && <span>Date: {activeDate}</span>}
          {(mode === 'price' || mode === 'candlestick') && primaryBars[activeIdx] && (
            <>
              <span>O {formatNumber(primaryBars[activeIdx].open)}</span>
              <span>H {formatNumber(primaryBars[activeIdx].high)}</span>
              <span>L {formatNumber(primaryBars[activeIdx].low)}</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                C {formatNumber(primaryBars[activeIdx].close)}
              </span>
              <span>Vol {formatCompactVolume(primaryBars[activeIdx].volume)}</span>
            </>
          )}
          {spanMeasure && (
            <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
              Span ({spanMeasure.fromDate} → {spanMeasure.toDate}):{' '}
              {formatSignedPct(spanMeasure.pct)} ({spanMeasure.tradingDays}d)
              <button
                type="button"
                onClick={() => setPinStartIdx(null)}
                className="ml-2 underline hover:no-underline"
              >
                Clear
              </button>
            </span>
          )}
        </div>
      </div>

      {/* Main SVG Canvas */}
      <div className="relative mt-3 w-full">
        {loading && !chartModel ? (
          <div className="flex h-[380px] items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-500 dark:bg-slate-800/40 dark:text-slate-400">
            Loading market series for selected date window...
          </div>
        ) : !chartModel ? (
          <div className="flex h-[380px] items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            No trading sessions available between the selected dates.
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="h-auto w-full select-none cursor-crosshair"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverIndex(null)}
            onClick={handleChartClick}
            role="img"
            aria-label={`${mode} chart for ${primarySymbol}`}
          >
            {/* Horizontal Gridlines & Right Y-Axis */}
            {yTicks.map((tick, idx) => {
              const y = toY(tick, chartModel.minY, chartModel.maxY);
              const label =
                mode === 'indexed' || mode === 'drawdown'
                  ? `${tick > 0 ? '+' : ''}${tick.toFixed(1)}%`
                  : mode === 'volatility'
                  ? `${tick.toFixed(1)}%`
                  : formatNumber(tick, tick >= 1000 ? 0 : 2);
              return (
                <g key={idx}>
                  <line
                    x1={PAD.left}
                    x2={PAD.left + PLOT_W}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    className="text-slate-100 dark:text-slate-800"
                    strokeWidth="1"
                  />
                  <text
                    x={PAD.left + PLOT_W + 8}
                    y={y + 4}
                    fontSize="11"
                    className="fill-slate-400 font-mono tabular-nums dark:fill-slate-500"
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {/* Zero baseline for Indexed / Drawdown */}
            {(mode === 'indexed' || mode === 'drawdown') &&
              chartModel.minY <= 0 &&
              chartModel.maxY >= 0 && (
                <line
                  x1={PAD.left}
                  x2={PAD.left + PLOT_W}
                  y1={toY(0, chartModel.minY, chartModel.maxY)}
                  y2={toY(0, chartModel.minY, chartModel.maxY)}
                  stroke="currentColor"
                  className="text-slate-300 dark:text-slate-600"
                  strokeDasharray="4 4"
                  strokeWidth="1.2"
                />
              )}

            {/* Pinned Range Highlight */}
            {pinStartIdx !== null && hoverIndex !== null && (
              <rect
                x={toX(Math.min(pinStartIdx, hoverIndex))}
                y={PAD.top}
                width={Math.max(2, Math.abs(toX(hoverIndex) - toX(pinStartIdx)))}
                height={PLOT_H}
                className="fill-blue-500/10 dark:fill-blue-400/10"
              />
            )}

            {/* Multi-line rendering */}
            {chartModel.kind === 'multi' &&
              chartModel.lines.map((line) => {
                const segments: string[] = [];
                let started = false;
                line.values.forEach((val, idx) => {
                  if (val === null) {
                    started = false;
                    return;
                  }
                  const x = toX(idx);
                  const y = toY(val, chartModel.minY, chartModel.maxY);
                  segments.push(`${started ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`);
                  started = true;
                });

                const pathD = segments.join(' ');
                const hoverVal = line.values[activeIdx];
                return (
                  <g key={line.symbol}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={line.color}
                      strokeWidth={line.symbol === primarySymbol ? 2.25 : 1.65}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    {hoverVal !== null && hoverVal !== undefined && (
                      <circle
                        cx={toX(activeIdx)}
                        cy={toY(hoverVal, chartModel.minY, chartModel.maxY)}
                        r="4"
                        fill={line.color}
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                    )}
                  </g>
                );
              })}

            {/* Single-symbol Price / Candlestick + Volume + Overlays */}
            {chartModel.kind === 'single' && (
              <g>
                {/* Volume Bars */}
                {chartModel.bars.map((b, idx) => {
                  const barW = Math.max(1.5, (PLOT_W / chartModel.bars.length) * 0.68);
                  const x = toX(idx) - barW / 2;
                  const volH = (b.volume / chartModel.maxVol) * (PLOT_H * 0.16);
                  const y = PAD.top + PLOT_H - volH;
                  const up = b.close >= b.open;
                  return (
                    <rect
                      key={`vol-${b.date}`}
                      x={x}
                      y={y}
                      width={barW}
                      height={volH}
                      className={
                        up
                          ? 'fill-emerald-500/25 dark:fill-emerald-400/20'
                          : 'fill-red-500/25 dark:fill-red-400/20'
                      }
                    />
                  );
                })}

                {/* Bollinger Bands */}
                {showBollinger &&
                  (() => {
                    const upperPts: string[] = [];
                    const lowerPts: string[] = [];
                    chartModel.bars.forEach((b, idx) => {
                      const bb = overlays.bollinger.get(b.date);
                      if (!bb) return;
                      const x = toX(idx).toFixed(1);
                      upperPts.push(
                        `${upperPts.length === 0 ? 'M' : 'L'}${x},${toY(
                          bb.upper,
                          chartModel.minY,
                          chartModel.maxY
                        ).toFixed(1)}`
                      );
                      lowerPts.push(
                        `${lowerPts.length === 0 ? 'M' : 'L'}${x},${toY(
                          bb.lower,
                          chartModel.minY,
                          chartModel.maxY
                        ).toFixed(1)}`
                      );
                    });
                    return (
                      <g>
                        <path
                          d={upperPts.join(' ')}
                          fill="none"
                          stroke="#0D9488"
                          strokeWidth="1.2"
                          strokeDasharray="3 3"
                        />
                        <path
                          d={lowerPts.join(' ')}
                          fill="none"
                          stroke="#0D9488"
                          strokeWidth="1.2"
                          strokeDasharray="3 3"
                        />
                      </g>
                    );
                  })()}

                {/* Price Area + Line OR Candlesticks */}
                {mode === 'price' ? (
                  <g>
                    <path
                      d={
                        chartModel.bars
                          .map((b, idx) => {
                            const x = toX(idx).toFixed(1);
                            const y = toY(b.close, chartModel.minY, chartModel.maxY).toFixed(1);
                            return `${idx === 0 ? 'M' : 'L'}${x},${y}`;
                          })
                          .join(' ') +
                        ` L${toX(chartModel.bars.length - 1).toFixed(1)},${(
                          PAD.top + PLOT_H
                        ).toFixed(1)} L${toX(0).toFixed(1)},${(PAD.top + PLOT_H).toFixed(1)} Z`
                      }
                      className="fill-blue-500/10 dark:fill-blue-400/10"
                    />
                    <path
                      d={chartModel.bars
                        .map((b, idx) => {
                          const x = toX(idx).toFixed(1);
                          const y = toY(b.close, chartModel.minY, chartModel.maxY).toFixed(1);
                          return `${idx === 0 ? 'M' : 'L'}${x},${y}`;
                        })
                        .join(' ')}
                      fill="none"
                      stroke="#1A73E8"
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                  </g>
                ) : (
                  <g>
                    {chartModel.bars.map((b, idx) => {
                      const cx = toX(idx);
                      const candleW = Math.max(2, Math.min(10, (PLOT_W / chartModel.bars.length) * 0.65));
                      const yHigh = toY(b.high, chartModel.minY, chartModel.maxY);
                      const yLow = toY(b.low, chartModel.minY, chartModel.maxY);
                      const yOpen = toY(b.open, chartModel.minY, chartModel.maxY);
                      const yClose = toY(b.close, chartModel.minY, chartModel.maxY);
                      const up = b.close >= b.open;
                      const color = up ? '#16A34A' : '#DC2626';
                      const bodyTop = Math.min(yOpen, yClose);
                      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
                      return (
                        <g key={b.date}>
                          <line x1={cx} x2={cx} y1={yHigh} y2={yLow} stroke={color} strokeWidth="1.2" />
                          <rect
                            x={cx - candleW / 2}
                            y={bodyTop}
                            width={candleW}
                            height={bodyH}
                            fill={color}
                          />
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* SMA Lines */}
                {showSma20 && (
                  <path
                    d={chartModel.bars
                      .map((b, idx) => {
                        const v = overlays.sma20.get(b.date);
                        if (v === undefined) return null;
                        return `${toX(idx).toFixed(1)},${toY(v, chartModel.minY, chartModel.maxY).toFixed(1)}`;
                      })
                      .filter(Boolean)
                      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt}`)
                      .join(' ')}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="1.4"
                  />
                )}
                {showSma50 && (
                  <path
                    d={chartModel.bars
                      .map((b, idx) => {
                        const v = overlays.sma50.get(b.date);
                        if (v === undefined) return null;
                        return `${toX(idx).toFixed(1)},${toY(v, chartModel.minY, chartModel.maxY).toFixed(1)}`;
                      })
                      .filter(Boolean)
                      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt}`)
                      .join(' ')}
                    fill="none"
                    stroke="#D97706"
                    strokeWidth="1.4"
                  />
                )}
                {showSma200 && (
                  <path
                    d={chartModel.bars
                      .map((b, idx) => {
                        const v = overlays.sma200.get(b.date);
                        if (v === undefined) return null;
                        return `${toX(idx).toFixed(1)},${toY(v, chartModel.minY, chartModel.maxY).toFixed(1)}`;
                      })
                      .filter(Boolean)
                      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt}`)
                      .join(' ')}
                    fill="none"
                    stroke="#7C3AED"
                    strokeWidth="1.5"
                  />
                )}

                {chartModel.bars[activeIdx] && (
                  <circle
                    cx={toX(activeIdx)}
                    cy={toY(chartModel.bars[activeIdx].close, chartModel.minY, chartModel.maxY)}
                    r="4"
                    fill="#1A73E8"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            )}

            {/* Vertical Crosshair */}
            {hoverIndex !== null && (
              <line
                x1={toX(hoverIndex)}
                x2={toX(hoverIndex)}
                y1={PAD.top}
                y2={PAD.top + PLOT_H}
                stroke="currentColor"
                className="text-slate-400 dark:text-slate-500"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
            )}

            {/* Pin Anchor Line */}
            {pinStartIdx !== null && (
              <line
                x1={toX(pinStartIdx)}
                x2={toX(pinStartIdx)}
                y1={PAD.top}
                y2={PAD.top + PLOT_H}
                stroke="#1A73E8"
                strokeWidth="1.5"
              />
            )}

            {/* Bottom X-Axis Dates */}
            {xTickIndices.map((idx) => (
              <text
                key={idx}
                x={toX(idx)}
                y={CHART_H - 10}
                textAnchor={idx === 0 ? 'start' : idx === timeline.length - 1 ? 'end' : 'middle'}
                fontSize="11"
                className="fill-slate-400 font-mono tabular-nums dark:fill-slate-500"
              >
                {timeline[idx]}
              </text>
            ))}
          </svg>
        )}
      </div>
    </section>
  );
};
