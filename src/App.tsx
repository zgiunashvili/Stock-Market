import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, BarChart3, RefreshCw } from 'lucide-react';
import { FinancialAnalysisTools } from './components/FinancialAnalysisTools';
import { Header } from './components/Header';
import { HistoricalLedgerSection } from './components/HistoricalLedgerSection';
import { InteractivePriceChart } from './components/InteractivePriceChart';
import { MarketOverviewGrid } from './components/MarketOverviewGrid';
import { type DatePresetKey, PeriodControlBar } from './components/PeriodControlBar';
import { SectorPerformanceSection } from './components/SectorPerformanceSection';
import { TopGainersSection } from './components/TopGainersSection';
import type { SymbolHistoryPayload, TopGainersResponse } from './types/market';
import {
  BENCHMARK_ITEMS,
  SECTOR_ETFS,
  computePeriodAnalytics,
  exportPeriodCsv,
  formatNumber,
  formatSignedPct,
} from './utils/financialMath';

const HERO_BANNER_SRC = '/src/assets/images/market_site_banner_1797494999203.jpg';

function toIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function computePresetDates(preset: Exclude<DatePresetKey, 'CUSTOM'>): {
  start: string;
  end: string;
} {
  const now = new Date();
  const end = toIsoDate(now);
  const startObj = new Date(now.getTime());

  if (preset === '1M') startObj.setMonth(startObj.getMonth() - 1);
  else if (preset === '3M') startObj.setMonth(startObj.getMonth() - 3);
  else if (preset === '6M') startObj.setMonth(startObj.getMonth() - 6);
  else if (preset === 'YTD') {
    startObj.setMonth(0);
    startObj.setDate(1);
  } else if (preset === '1Y') startObj.setFullYear(startObj.getFullYear() - 1);
  else if (preset === '3Y') startObj.setFullYear(startObj.getFullYear() - 3);
  else if (preset === '5Y') startObj.setFullYear(startObj.getFullYear() - 5);

  return { start: toIsoDate(startObj), end };
}

export default function App() {
  const initialDates = useMemo(() => computePresetDates('1Y'), []);

  const [startDate, setStartDate] = useState(initialDates.start);
  const [endDate, setEndDate] = useState(initialDates.end);
  const [activePreset, setActivePreset] = useState<DatePresetKey>('1Y');

  const [comparedSymbols, setComparedSymbols] = useState<string[]>([
    '^GSPC',
    '^IXIC',
    'AAPL',
    'NVDA',
  ]);
  const [primarySymbol, setPrimarySymbol] = useState<string>('^GSPC');
  const [riskFreeRatePct, setRiskFreeRatePct] = useState<number>(4.25);

  const [seriesMap, setSeriesMap] = useState<Record<string, SymbolHistoryPayload>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [gainersDays, setGainersDays] = useState<1 | 5 | 10>(1);
  const [gainersData, setGainersData] = useState<TopGainersResponse | null>(null);
  const [gainersLoading, setGainersLoading] = useState<boolean>(true);
  const [gainersError, setGainersError] = useState<string | null>(null);
  const [showGainersFullAnalytics, setShowGainersFullAnalytics] = useState<boolean>(true);

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('marketscope_theme') === 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      window.localStorage.setItem('marketscope_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('marketscope_theme', 'light');
    }
  }, [isDark]);

  const requiredSymbols = useMemo(() => {
    const all = new Set<string>([
      ...BENCHMARK_ITEMS.map((b) => b.symbol),
      ...SECTOR_ETFS.map((s) => s.symbol),
      ...comparedSymbols,
      primarySymbol,
    ]);
    return Array.from(all);
  }, [comparedSymbols, primarySymbol]);

  const fetchMarketBatch = useCallback(async () => {
    if (!startDate || !endDate || startDate > endDate) {
      setErrorMsg('Please choose a valid start and end date range.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch(
        `/api/market/batch?symbols=${encodeURIComponent(
          requiredSymbols.join(',')
        )}&start=${encodeURIComponent(startDate)}&end=${encodeURIComponent(endDate)}`
      );

      if (!res.ok) {
        throw new Error(`Market data service returned status ${res.status}`);
      }

      const data = (await res.json()) as {
        series?: Record<string, SymbolHistoryPayload>;
        errors?: Record<string, string>;
      };

      const nextSeries = data.series ?? {};
      setSeriesMap(nextSeries);

      if (Object.keys(nextSeries).length === 0) {
        const firstErr = Object.values(data.errors ?? {})[0];
        setErrorMsg(firstErr || 'No market series available for this date range.');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to fetch stock market history right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [requiredSymbols, startDate, endDate]);

  useEffect(() => {
    void fetchMarketBatch();
  }, [fetchMarketBatch]);

  const fetchTopGainers = useCallback(async () => {
    if (!startDate || !endDate || startDate > endDate) return;
    setGainersLoading(true);
    setGainersError(null);
    try {
      const res = await fetch(
        `/api/market/top-gainers?days=${gainersDays}&start=${encodeURIComponent(
          startDate
        )}&end=${encodeURIComponent(endDate)}`
      );
      if (!res.ok) {
        throw new Error(`Top gainers service returned status ${res.status}`);
      }
      const data = (await res.json()) as TopGainersResponse;
      setGainersData(data);
    } catch (err) {
      setGainersError(
        err instanceof Error ? err.message : 'Unable to load top gainers right now.'
      );
    } finally {
      setGainersLoading(false);
    }
  }, [gainersDays, startDate, endDate]);

  useEffect(() => {
    void fetchTopGainers();
  }, [fetchTopGainers]);

  const handleSelectPreset = (preset: DatePresetKey) => {
    if (preset === 'CUSTOM') {
      setActivePreset('CUSTOM');
      return;
    }
    const { start, end } = computePresetDates(preset);
    setStartDate(start);
    setEndDate(end);
    setActivePreset(preset);
  };

  const handleStartDateChange = (date: string) => {
    if (!date) return;
    setStartDate(date);
    setActivePreset('CUSTOM');
  };

  const handleEndDateChange = (date: string) => {
    if (!date) return;
    setEndDate(date);
    setActivePreset('CUSTOM');
  };

  const handleAddOrFocusSymbol = (symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    setPrimarySymbol(clean);
    setComparedSymbols((prev) => {
      if (prev.includes(clean)) return prev;
      if (prev.length >= 5) {
        return [...prev.slice(0, 4), clean];
      }
      return [...prev, clean];
    });
  };

  const handleRemoveSymbol = (symbol: string) => {
    setComparedSymbols((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((s) => s !== symbol);
      if (primarySymbol === symbol) {
        setPrimarySymbol(next[0]);
      }
      return next;
    });
  };

  const handleCompareTopGainers = (symbols: string[]) => {
    const clean = symbols.slice(0, 5);
    if (clean.length === 0) return;
    setComparedSymbols(clean);
    setPrimarySymbol(clean[0]);
    document.getElementById('charts')?.scrollIntoView({ behavior: 'smooth' });
  };

  const benchmarkPayload = seriesMap['^GSPC'] ?? null;
  const primaryPayload = seriesMap[primarySymbol] ?? null;

  const spAnalytics = useMemo(
    () =>
      benchmarkPayload
        ? computePeriodAnalytics(benchmarkPayload, benchmarkPayload, riskFreeRatePct, 'S&P 500')
        : null,
    [benchmarkPayload, riskFreeRatePct]
  );

  const primaryAnalytics = useMemo(
    () =>
      primaryPayload
        ? computePeriodAnalytics(primaryPayload, benchmarkPayload, riskFreeRatePct)
        : null,
    [primaryPayload, benchmarkPayload, riskFreeRatePct]
  );

  const exportableAnalytics = useMemo(() => {
    return comparedSymbols
      .map((sym) => {
        const p = seriesMap[sym];
        return p ? computePeriodAnalytics(p, benchmarkPayload, riskFreeRatePct) : null;
      })
      .filter((a): a is NonNullable<typeof a> => a !== null);
  }, [comparedSymbols, seriesMap, benchmarkPayload, riskFreeRatePct]);

  const handleExportCsv = () => {
    if (!primaryPayload || exportableAnalytics.length === 0) return;
    exportPeriodCsv(primaryPayload, exportableAnalytics, startDate, endDate);
  };

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        onExportCsv={handleExportCsv}
        canExport={Boolean(primaryPayload && primaryPayload.bars.length > 0)}
        onSelectGainersNav={() => setShowGainersFullAnalytics(true)}
      />

      {/* Google-Site Editorial Hero Banner */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-slate-900 dark:border-slate-800">
        {!heroImgFailed ? (
          <img
            src={HERO_BANNER_SRC}
            alt="Sunlit modern financial exchange atrium"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-end bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 pr-12 opacity-90">
            <BarChart3 className="h-40 w-40 text-blue-400/20" aria-hidden="true" />
          </div>
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/80 to-slate-950/55"
        />

        <div className="relative mx-auto max-w-[1320px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="grid grid-cols-1 items-end gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-blue-300">
                <span>Equities &amp; Macro Research Portal</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {startDate} to {endDate}
                </span>
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#eb0a19] sm:text-3xl [text-wrap:balance]">
                Stock Market Period Summary &amp; Financial Analysis
              </h1>
              <p className="text-sm font-medium text-slate-300 sm:text-base">
                from Zakaria Giunashvili
              </p>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
                Compare major U.S. benchmarks, inspect sector rotation, evaluate risk-adjusted
                returns, and backtest portfolio allocations across any custom date window.
              </p>
            </div>

            {/* Hero Quantitative Period Readout */}
            <div className="lg:col-span-5 grid grid-cols-2 gap-4 rounded-xl border border-white/15 bg-slate-950/75 p-4 backdrop-blur-sm">
              <div>
                <div className="text-xs text-slate-300">S&amp;P 500 Period Return</div>
                <div
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    (spAnalytics?.totalReturnPct ?? 0) >= 0
                      ? 'text-emerald-400'
                      : 'text-red-400'
                  }`}
                >
                  {spAnalytics ? formatSignedPct(spAnalytics.totalReturnPct) : '—'}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {spAnalytics
                    ? `${formatNumber(spAnalytics.startPrice, 0)} → ${formatNumber(
                        spAnalytics.endPrice,
                        0
                      )}`
                    : 'Loading range...'}
                </div>
              </div>

              <div>
                <div className="truncate text-xs text-slate-300">
                  Focused: {primarySymbol}
                </div>
                <div
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    (primaryAnalytics?.totalReturnPct ?? 0) >= 0
                      ? 'text-emerald-400'
                      : 'text-red-400'
                  }`}
                >
                  {primaryAnalytics ? formatSignedPct(primaryAnalytics.totalReturnPct) : '—'}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {primaryAnalytics
                    ? `Vol ${primaryAnalytics.annualizedVolatilityPct.toFixed(1)}% · Max DD ${primaryAnalytics.maxDrawdownPct.toFixed(1)}%`
                    : 'Loading range...'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <PeriodControlBar
        startDate={startDate}
        endDate={endDate}
        activePreset={activePreset}
        onStartDateChange={handleStartDateChange}
        onEndDateChange={handleEndDateChange}
        onSelectPreset={handleSelectPreset}
        comparedSymbols={comparedSymbols}
        primarySymbol={primarySymbol}
        onSelectPrimarySymbol={setPrimarySymbol}
        onAddSymbol={handleAddOrFocusSymbol}
        onRemoveSymbol={handleRemoveSymbol}
        riskFreeRatePct={riskFreeRatePct}
        onRiskFreeRateChange={setRiskFreeRatePct}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />

      <main className="mx-auto max-w-[1320px] space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        {errorMsg && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchMarketBatch()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        <MarketOverviewGrid
          benchmarkSeries={seriesMap}
          riskFreeRatePct={riskFreeRatePct}
          loading={loading}
          primarySymbol={primarySymbol}
          onFocusSymbol={handleAddOrFocusSymbol}
        />

        <TopGainersSection
          data={gainersData}
          selectedDays={gainersDays}
          onSelectDays={setGainersDays}
          loading={gainersLoading}
          error={gainersError}
          benchmarkPayload={benchmarkPayload}
          riskFreeRatePct={riskFreeRatePct}
          showFullAnalytics={showGainersFullAnalytics}
          onToggleFullAnalytics={setShowGainersFullAnalytics}
          onFocusSymbol={(sym) => {
            handleAddOrFocusSymbol(sym);
            document.getElementById('charts')?.scrollIntoView({ behavior: 'smooth' });
          }}
          onCompareTopGainers={handleCompareTopGainers}
        />

        <InteractivePriceChart
          seriesMap={seriesMap}
          comparedSymbols={comparedSymbols}
          primarySymbol={primarySymbol}
          loading={loading}
        />

        <SectorPerformanceSection
          sectorSeries={seriesMap}
          benchmarkPayload={benchmarkPayload}
          riskFreeRatePct={riskFreeRatePct}
          loading={loading}
          comparedSymbols={comparedSymbols}
          onAddSymbolToCompare={handleAddOrFocusSymbol}
        />

        <FinancialAnalysisTools
          seriesMap={seriesMap}
          comparedSymbols={comparedSymbols}
          primarySymbol={primarySymbol}
          benchmarkPayload={benchmarkPayload}
          riskFreeRatePct={riskFreeRatePct}
        />

        <HistoricalLedgerSection
          primaryPayload={primaryPayload}
          benchmarkPayload={benchmarkPayload}
          riskFreeRatePct={riskFreeRatePct}
        />
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6 lg:px-8 dark:text-slate-400">
          <div>
            MarketScope · Historical market series sourced from Yahoo Finance · For analytical and
            educational research
          </div>
          <div className="flex items-center gap-5">
            <a href="#overview" className="hover:text-slate-900 dark:hover:text-white">
              Benchmarks
            </a>
            <a href="#gainers" className="hover:text-slate-900 dark:hover:text-white">
              Top Gainers
            </a>
            <a href="#charts" className="hover:text-slate-900 dark:hover:text-white">
              Charts
            </a>
            <a href="#sectors" className="hover:text-slate-900 dark:hover:text-white">
              Sectors
            </a>
            <a href="#tools" className="hover:text-slate-900 dark:hover:text-white">
              Analysis Tools
            </a>
            <a href="#ledger" className="hover:text-slate-900 dark:hover:text-white">
              Data Ledger
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
