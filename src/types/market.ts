export interface OhlcvBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  adjClose: number;
  volume: number;
}

export interface TickerMeta {
  symbol: string;
  name: string;
  currency: string;
  exchangeName: string;
  instrumentType: string;
  timezone: string;
  regularMarketPrice: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
}

export interface SymbolHistoryPayload {
  meta: TickerMeta;
  bars: OhlcvBar[];
  warmupBars: OhlcvBar[];
  priorClose: number | null;
}

export interface TickerSearchResult {
  symbol: string;
  name: string;
  exchange: string;
  quoteType: string;
  sector: string;
}

export interface PeriodAnalytics {
  symbol: string;
  name: string;
  tradingDays: number;
  startDate: string;
  endDate: string;
  startPrice: number;
  endPrice: number;
  pointChange: number;
  totalReturnPct: number;
  cagrPct: number | null;
  periodHigh: number;
  periodHighDate: string;
  periodLow: number;
  periodLowDate: string;
  annualizedVolatilityPct: number;
  sharpeRatio: number | null;
  sortinoRatio: number | null;
  maxDrawdownPct: number;
  maxDrawdownPeakDate: string;
  maxDrawdownTroughDate: string;
  beta: number | null;
  alphaPct: number | null;
  winRatePct: number;
  bestDayPct: number;
  bestDayDate: string;
  worstDayPct: number;
  worstDayDate: string;
  avgVolume: number;
}

export interface DcaSimulationPoint {
  date: string;
  investedCapital: number;
  portfolioValue: number;
  benchmarkValue: number;
}

export interface DcaSimulationSummary {
  points: DcaSimulationPoint[];
  totalInvested: number;
  endingValue: number;
  netProfit: number;
  totalRoiPct: number;
  benchmarkEndingValue: number;
  benchmarkRoiPct: number;
  maxDrawdownPct: number;
  sharesAccumulated: number;
}

export interface TechnicalSummary {
  latestClose: number;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  rsi14: number | null;
  macdLine: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  bollingerUpper: number | null;
  bollingerLower: number | null;
  distFromHighPct: number;
  distFromLowPct: number;
  trendLabel: 'Bullish' | 'Neutral' | 'Bearish';
}

export interface ReturnBucket {
  label: string;
  minPct: number;
  maxPct: number;
  count: number;
}

export interface TopGainerItem {
  rank: number;
  symbol: string;
  name: string;
  sector: string;
  nDayReturnPct: number;
  nDayPointChange: number;
  latestClose: number;
  nDaysAgoClose: number;
  asOfDate: string;
  fromDate: string;
  history: SymbolHistoryPayload;
}

export interface TopGainersResponse {
  days: 1 | 5 | 10;
  asOfDate: string;
  universeCount: number;
  gainers: TopGainerItem[];
}

