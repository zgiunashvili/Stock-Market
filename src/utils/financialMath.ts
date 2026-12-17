import type {
  DcaSimulationPoint,
  DcaSimulationSummary,
  OhlcvBar,
  PeriodAnalytics,
  ReturnBucket,
  SymbolHistoryPayload,
  TechnicalSummary,
} from '../types/market';

export const BENCHMARK_ITEMS = [
  { symbol: '^GSPC', label: 'S&P 500', shortLabel: 'S&P 500' },
  { symbol: '^IXIC', label: 'NASDAQ Composite', shortLabel: 'NASDAQ' },
  { symbol: '^DJI', label: 'Dow Jones Industrial', shortLabel: 'Dow 30' },
  { symbol: '^RUT', label: 'Russell 2000', shortLabel: 'Russell 2K' },
  { symbol: '^VIX', label: 'CBOE Volatility', shortLabel: 'VIX' },
] as const;

export const SECTOR_ETFS = [
  { symbol: 'XLK', name: 'Technology' },
  { symbol: 'XLF', name: 'Financials' },
  { symbol: 'XLV', name: 'Health Care' },
  { symbol: 'XLY', name: 'Consumer Discretionary' },
  { symbol: 'XLC', name: 'Comm. Services' },
  { symbol: 'XLI', name: 'Industrials' },
  { symbol: 'XLP', name: 'Consumer Staples' },
  { symbol: 'XLE', name: 'Energy' },
  { symbol: 'XLU', name: 'Utilities' },
  { symbol: 'XLRE', name: 'Real Estate' },
  { symbol: 'XLB', name: 'Materials' },
] as const;

export const CHART_PALETTE = [
  '#1A73E8', // Cobalt Blue (primary)
  '#0F766E', // Deep Teal
  '#D97706', // Amber
  '#7C3AED', // Indigo Violet
  '#DC2626', // Crimson
];

export function computeDailyReturns(bars: OhlcvBar[], useAdjusted = false): Array<{ date: string; ret: number }> {
  const returns: Array<{ date: string; ret: number }> = [];
  for (let i = 1; i < bars.length; i += 1) {
    const prev = useAdjusted ? bars[i - 1].adjClose : bars[i - 1].close;
    const curr = useAdjusted ? bars[i].adjClose : bars[i].close;
    if (prev > 0) {
      returns.push({ date: bars[i].date, ret: (curr - prev) / prev });
    }
  }
  return returns;
}

export function computeDrawdownSeries(bars: OhlcvBar[]): Array<{ date: string; drawdownPct: number }> {
  let peak = -Infinity;
  return bars.map((bar) => {
    if (bar.close > peak) peak = bar.close;
    const dd = peak > 0 ? ((bar.close - peak) / peak) * 100 : 0;
    return { date: bar.date, drawdownPct: dd };
  });
}

export function computeRollingVolatilitySeries(
  bars: OhlcvBar[],
  windowSize = 20
): Array<{ date: string; volPct: number | null }> {
  const daily = computeDailyReturns(bars, false);
  const retByDate = new Map(daily.map((d) => [d.date, d.ret]));
  const result: Array<{ date: string; volPct: number | null }> = [];
  const windowArr: number[] = [];

  for (const bar of bars) {
    const r = retByDate.get(bar.date);
    if (r !== undefined) {
      windowArr.push(r);
      if (windowArr.length > windowSize) windowArr.shift();
    }
    if (windowArr.length === windowSize) {
      const mean = windowArr.reduce((acc, v) => acc + v, 0) / windowSize;
      const variance =
        windowArr.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / (windowSize - 1);
      result.push({ date: bar.date, volPct: Math.sqrt(variance) * Math.sqrt(252) * 100 });
    } else {
      result.push({ date: bar.date, volPct: null });
    }
  }
  return result;
}

export function computeSmaSeries(allBars: OhlcvBar[], period: number): Map<string, number> {
  const map = new Map<string, number>();
  let sum = 0;
  for (let i = 0; i < allBars.length; i += 1) {
    sum += allBars[i].close;
    if (i >= period) {
      sum -= allBars[i - period].close;
    }
    if (i >= period - 1) {
      map.set(allBars[i].date, sum / period);
    }
  }
  return map;
}

export function computeBollingerSeries(
  allBars: OhlcvBar[],
  period = 20,
  mult = 2
): Map<string, { middle: number; upper: number; lower: number }> {
  const map = new Map<string, { middle: number; upper: number; lower: number }>();
  for (let i = period - 1; i < allBars.length; i += 1) {
    const slice = allBars.slice(i - period + 1, i + 1);
    const mean = slice.reduce((acc, b) => acc + b.close, 0) / period;
    const variance = slice.reduce((acc, b) => acc + (b.close - mean) ** 2, 0) / period;
    const std = Math.sqrt(variance);
    map.set(allBars[i].date, {
      middle: mean,
      upper: mean + mult * std,
      lower: mean - mult * std,
    });
  }
  return map;
}

export function computePeriodAnalytics(
  payload: SymbolHistoryPayload,
  benchmarkPayload: SymbolHistoryPayload | null,
  riskFreeRatePct: number,
  displayName?: string
): PeriodAnalytics | null {
  const bars = payload.bars;
  if (bars.length < 2) return null;

  const firstBar = bars[0];
  const lastBar = bars[bars.length - 1];
  const startPrice = firstBar.close;
  const endPrice = lastBar.close;
  const pointChange = endPrice - startPrice;
  const totalReturnPct = startPrice > 0 ? ((endPrice - startPrice) / startPrice) * 100 : 0;

  const startMs = Date.parse(`${firstBar.date}T00:00:00Z`);
  const endMs = Date.parse(`${lastBar.date}T00:00:00Z`);
  const calendarDays = Math.max(1, (endMs - startMs) / 86400000);
  const years = calendarDays / 365.25;
  const cagrPct =
    years >= 0.08 && startPrice > 0 && endPrice > 0
      ? (Math.pow(endPrice / startPrice, 1 / years) - 1) * 100
      : null;

  let periodHigh = -Infinity;
  let periodHighDate = firstBar.date;
  let periodLow = Infinity;
  let periodLowDate = firstBar.date;
  let peak = -Infinity;
  let peakDate = firstBar.date;
  let maxDrawdownPct = 0;
  let maxDrawdownPeakDate = firstBar.date;
  let maxDrawdownTroughDate = firstBar.date;
  let totalVolume = 0;

  for (const bar of bars) {
    if (bar.high > periodHigh) {
      periodHigh = bar.high;
      periodHighDate = bar.date;
    }
    if (bar.low < periodLow) {
      periodLow = bar.low;
      periodLowDate = bar.date;
    }
    if (bar.close > peak) {
      peak = bar.close;
      peakDate = bar.date;
    }
    const dd = peak > 0 ? ((bar.close - peak) / peak) * 100 : 0;
    if (dd < maxDrawdownPct) {
      maxDrawdownPct = dd;
      maxDrawdownPeakDate = peakDate;
      maxDrawdownTroughDate = bar.date;
    }
    totalVolume += bar.volume;
  }

  const daily = computeDailyReturns(bars, false);
  const rfDaily = riskFreeRatePct / 100 / 252;

  let meanDaily = 0;
  for (const d of daily) meanDaily += d.ret;
  meanDaily /= Math.max(1, daily.length);

  let variance = 0;
  let downsideSqSum = 0;
  let positiveDays = 0;
  let bestDayPct = -Infinity;
  let bestDayDate = bars[0].date;
  let worstDayPct = Infinity;
  let worstDayDate = bars[0].date;

  for (const d of daily) {
    variance += (d.ret - meanDaily) ** 2;
    if (d.ret < rfDaily) {
      downsideSqSum += (d.ret - rfDaily) ** 2;
    }
    if (d.ret > 0) positiveDays += 1;
    const pct = d.ret * 100;
    if (pct > bestDayPct) {
      bestDayPct = pct;
      bestDayDate = d.date;
    }
    if (pct < worstDayPct) {
      worstDayPct = pct;
      worstDayDate = d.date;
    }
  }

  const stdDaily = daily.length > 1 ? Math.sqrt(variance / (daily.length - 1)) : 0;
  const annualizedVolatilityPct = stdDaily * Math.sqrt(252) * 100;

  const annualizedReturnFromDaily = meanDaily * 252 * 100;
  const sharpeRatio =
    annualizedVolatilityPct > 0.0001
      ? (annualizedReturnFromDaily - riskFreeRatePct) / annualizedVolatilityPct
      : null;

  const downsideDevDaily = daily.length > 1 ? Math.sqrt(downsideSqSum / daily.length) : 0;
  const annualizedDownsidePct = downsideDevDaily * Math.sqrt(252) * 100;
  const sortinoRatio =
    annualizedDownsidePct > 0.0001
      ? (annualizedReturnFromDaily - riskFreeRatePct) / annualizedDownsidePct
      : null;

  // Beta and Alpha vs Benchmark
  let beta: number | null = null;
  let alphaPct: number | null = null;
  if (benchmarkPayload && benchmarkPayload.bars.length >= 2) {
    if (benchmarkPayload.meta.symbol === payload.meta.symbol) {
      beta = 1;
      alphaPct = 0;
    } else {
      const benchDaily = computeDailyReturns(benchmarkPayload.bars, false);
      const benchMap = new Map(benchDaily.map((b) => [b.date, b.ret]));
      const pairedAsset: number[] = [];
      const pairedBench: number[] = [];
      for (const d of daily) {
        const br = benchMap.get(d.date);
        if (br !== undefined) {
          pairedAsset.push(d.ret);
          pairedBench.push(br);
        }
      }
      if (pairedAsset.length >= 5) {
        const meanA = pairedAsset.reduce((s, v) => s + v, 0) / pairedAsset.length;
        const meanB = pairedBench.reduce((s, v) => s + v, 0) / pairedBench.length;
        let cov = 0;
        let varB = 0;
        for (let i = 0; i < pairedAsset.length; i += 1) {
          cov += (pairedAsset[i] - meanA) * (pairedBench[i] - meanB);
          varB += (pairedBench[i] - meanB) ** 2;
        }
        if (varB > 0) {
          beta = cov / varB;
          const annA = meanA * 252 * 100;
          const annB = meanB * 252 * 100;
          alphaPct = annA - (riskFreeRatePct + beta * (annB - riskFreeRatePct));
        }
      }
    }
  }

  return {
    symbol: payload.meta.symbol,
    name: displayName || payload.meta.name,
    tradingDays: bars.length,
    startDate: firstBar.date,
    endDate: lastBar.date,
    startPrice,
    endPrice,
    pointChange,
    totalReturnPct,
    cagrPct,
    periodHigh,
    periodHighDate,
    periodLow,
    periodLowDate,
    annualizedVolatilityPct,
    sharpeRatio,
    sortinoRatio,
    maxDrawdownPct,
    maxDrawdownPeakDate,
    maxDrawdownTroughDate,
    beta,
    alphaPct,
    winRatePct: daily.length > 0 ? (positiveDays / daily.length) * 100 : 0,
    bestDayPct: Number.isFinite(bestDayPct) ? bestDayPct : 0,
    bestDayDate,
    worstDayPct: Number.isFinite(worstDayPct) ? worstDayPct : 0,
    worstDayDate,
    avgVolume: totalVolume / bars.length,
  };
}

export function computeCorrelationMatrix(
  seriesList: SymbolHistoryPayload[]
): { symbols: string[]; matrix: number[][] } {
  const symbols = seriesList.map((s) => s.meta.symbol);
  const returnMaps = seriesList.map((s) => {
    const daily = computeDailyReturns(s.bars, false);
    return new Map(daily.map((d) => [d.date, d.ret]));
  });

  const n = symbols.length;
  const matrix: number[][] = Array.from({ length: n }, () => Array(n).fill(1));

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const mapA = returnMaps[i];
      const mapB = returnMaps[j];
      const xs: number[] = [];
      const ys: number[] = [];
      mapA.forEach((valA, date) => {
        const valB = mapB.get(date);
        if (valB !== undefined) {
          xs.push(valA);
          ys.push(valB);
        }
      });
      let corr = 0;
      if (xs.length >= 3) {
        const meanX = xs.reduce((s, v) => s + v, 0) / xs.length;
        const meanY = ys.reduce((s, v) => s + v, 0) / ys.length;
        let num = 0;
        let denX = 0;
        let denY = 0;
        for (let k = 0; k < xs.length; k += 1) {
          const dx = xs[k] - meanX;
          const dy = ys[k] - meanY;
          num += dx * dy;
          denX += dx * dx;
          denY += dy * dy;
        }
        const denom = Math.sqrt(denX * denY);
        corr = denom > 0 ? num / denom : 0;
      }
      matrix[i][j] = corr;
      matrix[j][i] = corr;
    }
  }
  return { symbols, matrix };
}

export function simulateDcaBacktest(
  assetPayload: SymbolHistoryPayload,
  benchmarkPayload: SymbolHistoryPayload | null,
  initialLumpSum: number,
  monthlyContribution: number,
  useAdjustedClose = true
): DcaSimulationSummary | null {
  const bars = assetPayload.bars;
  if (bars.length < 2) return null;

  const benchMap = new Map<string, number>();
  if (benchmarkPayload) {
    for (const b of benchmarkPayload.bars) {
      benchMap.set(b.date, useAdjustedClose ? b.adjClose : b.close);
    }
  }

  let shares = 0;
  let benchShares = 0;
  let invested = 0;
  let lastMonth = '';
  let peakValue = 0;
  let maxDrawdownPct = 0;

  const firstPrice = useAdjustedClose ? bars[0].adjClose : bars[0].close;
  const firstBenchPrice = benchMap.get(bars[0].date) ?? firstPrice;

  if (initialLumpSum > 0 && firstPrice > 0) {
    shares += initialLumpSum / firstPrice;
    invested += initialLumpSum;
    if (firstBenchPrice > 0) {
      benchShares += initialLumpSum / firstBenchPrice;
    }
  }
  lastMonth = bars[0].date.slice(0, 7);

  const points: DcaSimulationPoint[] = [];

  for (let i = 0; i < bars.length; i += 1) {
    const bar = bars[i];
    const price = useAdjustedClose ? bar.adjClose : bar.close;
    const benchPrice = benchMap.get(bar.date) ?? price;
    const currentMonth = bar.date.slice(0, 7);

    if (i > 0 && currentMonth !== lastMonth && monthlyContribution > 0 && price > 0) {
      shares += monthlyContribution / price;
      invested += monthlyContribution;
      if (benchPrice > 0) {
        benchShares += monthlyContribution / benchPrice;
      }
      lastMonth = currentMonth;
    }

    const portfolioValue = shares * price;
    const benchmarkValue = benchShares * benchPrice;

    if (portfolioValue > peakValue) peakValue = portfolioValue;
    if (peakValue > 0) {
      const dd = ((portfolioValue - peakValue) / peakValue) * 100;
      if (dd < maxDrawdownPct) maxDrawdownPct = dd;
    }

    points.push({
      date: bar.date,
      investedCapital: invested,
      portfolioValue,
      benchmarkValue,
    });
  }

  const lastPoint = points[points.length - 1];
  const endingValue = lastPoint.portfolioValue;
  const netProfit = endingValue - invested;
  const totalRoiPct = invested > 0 ? (netProfit / invested) * 100 : 0;
  const benchmarkEndingValue = lastPoint.benchmarkValue;
  const benchmarkRoiPct =
    invested > 0 ? ((benchmarkEndingValue - invested) / invested) * 100 : 0;

  return {
    points,
    totalInvested: invested,
    endingValue,
    netProfit,
    totalRoiPct,
    benchmarkEndingValue,
    benchmarkRoiPct,
    maxDrawdownPct,
    sharesAccumulated: shares,
  };
}

function computeEmaArray(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return result;
  let sum = 0;
  for (let i = 0; i < period; i += 1) sum += values[i];
  let ema = sum / period;
  result[period - 1] = ema;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i += 1) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = ema;
  }
  return result;
}

export function computeTechnicalSummary(payload: SymbolHistoryPayload): TechnicalSummary | null {
  const allBars = [...payload.warmupBars, ...payload.bars];
  if (payload.bars.length === 0 || allBars.length === 0) return null;

  const closes = allBars.map((b) => b.close);
  const latestClose = payload.bars[payload.bars.length - 1].close;

  const avgTail = (n: number): number | null => {
    if (closes.length < n) return null;
    const slice = closes.slice(-n);
    return slice.reduce((s, v) => s + v, 0) / n;
  };

  const sma20 = avgTail(20);
  const sma50 = avgTail(50);
  const sma200 = avgTail(200);

  // Bollinger (20, 2)
  let bollingerUpper: number | null = null;
  let bollingerLower: number | null = null;
  if (closes.length >= 20 && sma20 !== null) {
    const slice = closes.slice(-20);
    const variance = slice.reduce((s, v) => s + (v - sma20) ** 2, 0) / 20;
    const std = Math.sqrt(variance);
    bollingerUpper = sma20 + 2 * std;
    bollingerLower = sma20 - 2 * std;
  }

  // RSI 14 (Wilder smoothing)
  let rsi14: number | null = null;
  if (closes.length >= 15) {
    let avgGain = 0;
    let avgLoss = 0;
    for (let i = 1; i <= 14; i += 1) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) avgGain += diff;
      else avgLoss += Math.abs(diff);
    }
    avgGain /= 14;
    avgLoss /= 14;
    for (let i = 15; i < closes.length; i += 1) {
      const diff = closes[i] - closes[i - 1];
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? Math.abs(diff) : 0;
      avgGain = (avgGain * 13 + gain) / 14;
      avgLoss = (avgLoss * 13 + loss) / 14;
    }
    rsi14 = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }

  // MACD (12, 26, 9)
  let macdLine: number | null = null;
  let macdSignal: number | null = null;
  let macdHistogram: number | null = null;
  if (closes.length >= 35) {
    const ema12 = computeEmaArray(closes, 12);
    const ema26 = computeEmaArray(closes, 26);
    const macdSeries: number[] = [];
    for (let i = 0; i < closes.length; i += 1) {
      const e12 = ema12[i];
      const e26 = ema26[i];
      if (e12 !== null && e26 !== null) {
        macdSeries.push(e12 - e26);
      }
    }
    const signalArr = computeEmaArray(macdSeries, 9);
    const lastMacd = macdSeries[macdSeries.length - 1];
    const lastSig = signalArr[signalArr.length - 1];
    if (lastMacd !== undefined && lastSig !== null && lastSig !== undefined) {
      macdLine = lastMacd;
      macdSignal = lastSig;
      macdHistogram = lastMacd - lastSig;
    }
  }

  let periodHigh = -Infinity;
  let periodLow = Infinity;
  for (const b of payload.bars) {
    if (b.high > periodHigh) periodHigh = b.high;
    if (b.low < periodLow) periodLow = b.low;
  }

  const distFromHighPct = periodHigh > 0 ? ((latestClose - periodHigh) / periodHigh) * 100 : 0;
  const distFromLowPct = periodLow > 0 ? ((latestClose - periodLow) / periodLow) * 100 : 0;

  let bullishVotes = 0;
  let totalVotes = 0;
  if (sma50 !== null) {
    totalVotes += 1;
    if (latestClose > sma50) bullishVotes += 1;
  }
  if (sma200 !== null) {
    totalVotes += 1;
    if (latestClose > sma200) bullishVotes += 1;
  }
  if (macdHistogram !== null) {
    totalVotes += 1;
    if (macdHistogram > 0) bullishVotes += 1;
  }
  const ratio = totalVotes > 0 ? bullishVotes / totalVotes : 0.5;
  const trendLabel = ratio >= 0.66 ? 'Bullish' : ratio <= 0.34 ? 'Bearish' : 'Neutral';

  return {
    latestClose,
    sma20,
    sma50,
    sma200,
    rsi14,
    macdLine,
    macdSignal,
    macdHistogram,
    bollingerUpper,
    bollingerLower,
    distFromHighPct,
    distFromLowPct,
    trendLabel,
  };
}

export function computeReturnDistribution(bars: OhlcvBar[]): ReturnBucket[] {
  const daily = computeDailyReturns(bars, false).map((d) => d.ret * 100);
  const ranges: Array<{ label: string; min: number; max: number }> = [
    { label: '<-3%', min: -Infinity, max: -3 },
    { label: '-3 to -2%', min: -3, max: -2 },
    { label: '-2 to -1%', min: -2, max: -1 },
    { label: '-1 to 0%', min: -1, max: 0 },
    { label: '0 to +1%', min: 0, max: 1 },
    { label: '+1 to +2%', min: 1, max: 2 },
    { label: '+2 to +3%', min: 2, max: 3 },
    { label: '>+3%', min: 3, max: Infinity },
  ];

  return ranges.map((r) => ({
    label: r.label,
    minPct: r.min,
    maxPct: r.max,
    count: daily.filter((v) => v >= r.min && v < r.max).length,
  }));
}

export function formatCurrency(val: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(val);
  } catch {
    return `$${val.toFixed(2)}`;
  }
}

export function formatNumber(val: number, decimals = 2): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

export function formatSignedPct(val: number, decimals = 2): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)}%`;
}

export function formatCompactVolume(vol: number): string {
  if (vol >= 1e9) return `${(vol / 1e9).toFixed(2)}B`;
  if (vol >= 1e6) return `${(vol / 1e6).toFixed(2)}M`;
  if (vol >= 1e3) return `${(vol / 1e3).toFixed(1)}K`;
  return String(Math.round(vol));
}

export function exportPeriodCsv(
  primaryPayload: SymbolHistoryPayload,
  analyticsList: PeriodAnalytics[],
  startDate: string,
  endDate: string
): void {
  const lines: string[] = [];
  lines.push(`MarketScope Stock Market Summary,${startDate} to ${endDate}`);
  lines.push('');
  lines.push(
    'Symbol,Name,Trading Days,Start Price,End Price,Total Return %,CAGR %,Ann. Volatility %,Sharpe Ratio,Max Drawdown %,Beta,Win Rate %'
  );
  for (const a of analyticsList) {
    lines.push(
      [
        a.symbol,
        `"${a.name.replace(/"/g, '""')}"`,
        a.tradingDays,
        a.startPrice.toFixed(2),
        a.endPrice.toFixed(2),
        a.totalReturnPct.toFixed(2),
        a.cagrPct !== null ? a.cagrPct.toFixed(2) : '',
        a.annualizedVolatilityPct.toFixed(2),
        a.sharpeRatio !== null ? a.sharpeRatio.toFixed(2) : '',
        a.maxDrawdownPct.toFixed(2),
        a.beta !== null ? a.beta.toFixed(2) : '',
        a.winRatePct.toFixed(1),
      ].join(',')
    );
  }
  lines.push('');
  lines.push(`Daily Historical Bars (${primaryPayload.meta.symbol})`);
  lines.push('Date,Open,High,Low,Close,Adjusted Close,Volume,Daily Return %');
  const bars = primaryPayload.bars;
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const dailyPct =
      i > 0 && bars[i - 1].close > 0 ? ((b.close - bars[i - 1].close) / bars[i - 1].close) * 100 : 0;
    lines.push(
      [
        b.date,
        b.open.toFixed(2),
        b.high.toFixed(2),
        b.low.toFixed(2),
        b.close.toFixed(2),
        b.adjClose.toFixed(2),
        b.volume,
        i === 0 ? '0.00' : dailyPct.toFixed(2),
      ].join(',')
    );
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `marketscope_${primaryPayload.meta.symbol.replace('^', '')}_${startDate}_to_${endDate}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
