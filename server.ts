import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface OhlcvBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  adjClose: number;
  volume: number;
}

interface TickerMeta {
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

interface SymbolHistoryPayload {
  meta: TickerMeta;
  bars: OhlcvBar[];
  warmupBars: OhlcvBar[];
  priorClose: number | null;
}

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const apiCache = new Map<string, CacheEntry>();

function getCached<T>(key: string): T | null {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached(key: string, data: unknown): void {
  if (apiCache.size > 400) {
    const firstKey = apiCache.keys().next().value;
    if (firstKey) apiCache.delete(firstKey);
  }
  apiCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
}

function parseIsoDate(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

function formatDateInTimeZone(unixSeconds: number, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(unixSeconds * 1000));
  } catch {
    return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
  }
}

async function fetchYahooHistory(
  rawSymbol: string,
  startStr: string,
  endStr: string
): Promise<SymbolHistoryPayload> {
  const symbol = rawSymbol.trim().toUpperCase();
  const startMs = parseIsoDate(startStr);
  const endMs = parseIsoDate(endStr);

  if (!symbol || startMs === null || endMs === null) {
    throw new Error('Invalid symbol or date format (expected YYYY-MM-DD).');
  }
  if (startMs > endMs) {
    throw new Error('Start date must be on or before end date.');
  }

  const cacheKey = `hist:${symbol}:${startStr}:${endStr}`;
  const cached = getCached<SymbolHistoryPayload>(cacheKey);
  if (cached) return cached;

  // Include ~310 calendar days prior to startStr for SMA-200 & technical indicator warmup
  const warmupStartSec = Math.floor((startMs - 310 * 86400 * 1000) / 1000);
  const period2Sec = Math.floor((endMs + 2 * 86400 * 1000) / 1000);

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?period1=${warmupStartSec}&period2=${period2Sec}&interval=1d&includeAdjustedClose=true&events=div,splits`;

  const response = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Market data request failed for ${symbol} (${response.status}).`);
  }

  const json = (await response.json()) as {
    chart?: {
      result?: Array<{
        meta?: {
          symbol?: string;
          shortName?: string;
          longName?: string;
          currency?: string;
          exchangeName?: string;
          fullExchangeName?: string;
          instrumentType?: string;
          exchangeTimezoneName?: string;
          regularMarketPrice?: number;
          fiftyTwoWeekHigh?: number;
          fiftyTwoWeekLow?: number;
        };
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
          adjclose?: Array<{
            adjclose?: Array<number | null>;
          }>;
        };
      }>;
      error?: { description?: string } | null;
    };
  };

  const result = json.chart?.result?.[0];
  if (!result || json.chart?.error) {
    const desc = json.chart?.error?.description || `No market data found for ${symbol}.`;
    throw new Error(desc);
  }

  const rawMeta = result.meta ?? {};
  const timeZone = rawMeta.exchangeTimezoneName || 'America/New_York';
  const timestamps = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0] ?? {};
  const adjArr = result.indicators?.adjclose?.[0]?.adjclose ?? [];

  const deduped = new Map<string, OhlcvBar>();
  for (let i = 0; i < timestamps.length; i += 1) {
    const ts = timestamps[i];
    const closeVal = quote.close?.[i];
    if (ts == null || closeVal == null || !Number.isFinite(closeVal)) continue;

    const dateStr = formatDateInTimeZone(ts, timeZone);
    const openVal = quote.open?.[i] ?? closeVal;
    const highVal = quote.high?.[i] ?? Math.max(openVal, closeVal);
    const lowVal = quote.low?.[i] ?? Math.min(openVal, closeVal);
    const adjVal = adjArr[i] ?? closeVal;
    const volVal = quote.volume?.[i] ?? 0;

    deduped.set(dateStr, {
      date: dateStr,
      open: Number(openVal.toFixed(4)),
      high: Number(highVal.toFixed(4)),
      low: Number(lowVal.toFixed(4)),
      close: Number(closeVal.toFixed(4)),
      adjClose: Number((Number.isFinite(adjVal) ? adjVal : closeVal).toFixed(4)),
      volume: Math.max(0, Math.round(volVal)),
    });
  }

  const allSorted = Array.from(deduped.values()).sort((a, b) => a.date.localeCompare(b.date));
  const warmupBars = allSorted.filter((b) => b.date < startStr);
  const bars = allSorted.filter((b) => b.date >= startStr && b.date <= endStr);
  const priorClose = warmupBars.length > 0 ? warmupBars[warmupBars.length - 1].close : null;

  const payload: SymbolHistoryPayload = {
    meta: {
      symbol: rawMeta.symbol || symbol,
      name: rawMeta.shortName || rawMeta.longName || symbol,
      currency: rawMeta.currency || 'USD',
      exchangeName: rawMeta.fullExchangeName || rawMeta.exchangeName || 'Market',
      instrumentType: rawMeta.instrumentType || 'EQUITY',
      timezone: timeZone,
      regularMarketPrice: rawMeta.regularMarketPrice ?? null,
      fiftyTwoWeekHigh: rawMeta.fiftyTwoWeekHigh ?? null,
      fiftyTwoWeekLow: rawMeta.fiftyTwoWeekLow ?? null,
    },
    bars,
    warmupBars,
    priorClose,
  };

  setCached(cacheKey, payload);
  return payload;
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<Array<PromiseSettledResult<R>>> {
  const results: Array<PromiseSettledResult<R>> = new Array(items.length);
  let index = 0;

  async function next(): Promise<void> {
    while (index < items.length) {
      const current = index;
      index += 1;
      try {
        const value = await worker(items[current]);
        results[current] = { status: 'fulfilled', value };
      } catch (reason) {
        results[current] = { status: 'rejected', reason };
      }
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.get('/api/market/search', async (req, res) => {
    const query = String(req.query.q || '').trim();
    if (!query || query.length < 1) {
      res.json({ results: [] });
      return;
    }

    const cacheKey = `search:${query.toLowerCase()}`;
    const cached = getCached<{ results: unknown[] }>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
        query
      )}&quotesCount=10&newsCount=0`;
      const response = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        res.status(502).json({ error: 'Unable to search tickers right now.' });
        return;
      }

      const json = (await response.json()) as {
        quotes?: Array<{
          symbol?: string;
          shortname?: string;
          longname?: string;
          exchDisp?: string;
          exchange?: string;
          quoteType?: string;
          sectorDisp?: string;
          sector?: string;
        }>;
      };

      const allowedTypes = new Set(['EQUITY', 'ETF', 'INDEX', 'CRYPTOCURRENCY', 'MUTUALFUND', 'CURRENCY']);
      const results = (json.quotes ?? [])
        .filter((q) => q.symbol && (!q.quoteType || allowedTypes.has(q.quoteType)))
        .slice(0, 8)
        .map((q) => ({
          symbol: q.symbol!,
          name: q.shortname || q.longname || q.symbol!,
          exchange: q.exchDisp || q.exchange || '',
          quoteType: q.quoteType || 'EQUITY',
          sector: q.sectorDisp || q.sector || '',
        }));

      const payload = { results };
      setCached(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ticker search failed.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/market/history', async (req, res) => {
    const symbol = String(req.query.symbol || '');
    const start = String(req.query.start || '');
    const end = String(req.query.end || '');

    try {
      const payload = await fetchYahooHistory(symbol, start, end);
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load market history.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/market/batch', async (req, res) => {
    const symbolsParam = String(req.query.symbols || '');
    const start = String(req.query.start || '');
    const end = String(req.query.end || '');

    const symbols = Array.from(
      new Set(
        symbolsParam
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      )
    ).slice(0, 20);

    if (symbols.length === 0) {
      res.status(400).json({ error: 'At least one symbol is required.' });
      return;
    }

    const settled = await runWithConcurrency(symbols, 5, (sym) =>
      fetchYahooHistory(sym, start, end)
    );

    const series: Record<string, SymbolHistoryPayload> = {};
    const errors: Record<string, string> = {};

    settled.forEach((outcome, idx) => {
      const sym = symbols[idx];
      if (outcome.status === 'fulfilled') {
        series[sym] = outcome.value;
      } else {
        errors[sym] =
          outcome.reason instanceof Error ? outcome.reason.message : 'Failed to fetch symbol.';
      }
    });

    res.json({ series, errors });
  });

  const TOP_GAINERS_UNIVERSE: Array<{ symbol: string; sector: string }> = [
    { symbol: 'AAPL', sector: 'Technology' },
    { symbol: 'MSFT', sector: 'Technology' },
    { symbol: 'NVDA', sector: 'Technology' },
    { symbol: 'AVGO', sector: 'Technology' },
    { symbol: 'ORCL', sector: 'Technology' },
    { symbol: 'CRM', sector: 'Technology' },
    { symbol: 'AMD', sector: 'Technology' },
    { symbol: 'ADBE', sector: 'Technology' },
    { symbol: 'CSCO', sector: 'Technology' },
    { symbol: 'QCOM', sector: 'Technology' },
    { symbol: 'TXN', sector: 'Technology' },
    { symbol: 'INTC', sector: 'Technology' },
    { symbol: 'MU', sector: 'Technology' },
    { symbol: 'AMAT', sector: 'Technology' },
    { symbol: 'LRCX', sector: 'Technology' },
    { symbol: 'PANW', sector: 'Technology' },
    { symbol: 'NOW', sector: 'Technology' },
    { symbol: 'PLTR', sector: 'Technology' },
    { symbol: 'ANET', sector: 'Technology' },
    { symbol: 'KLAC', sector: 'Technology' },
    { symbol: 'AMZN', sector: 'Consumer Discretionary' },
    { symbol: 'TSLA', sector: 'Consumer Discretionary' },
    { symbol: 'HD', sector: 'Consumer Discretionary' },
    { symbol: 'MCD', sector: 'Consumer Discretionary' },
    { symbol: 'LOW', sector: 'Consumer Discretionary' },
    { symbol: 'NKE', sector: 'Consumer Discretionary' },
    { symbol: 'SBUX', sector: 'Consumer Discretionary' },
    { symbol: 'BKNG', sector: 'Consumer Discretionary' },
    { symbol: 'TJX', sector: 'Consumer Discretionary' },
    { symbol: 'ABNB', sector: 'Consumer Discretionary' },
    { symbol: 'GOOGL', sector: 'Comm. Services' },
    { symbol: 'META', sector: 'Comm. Services' },
    { symbol: 'NFLX', sector: 'Comm. Services' },
    { symbol: 'DIS', sector: 'Comm. Services' },
    { symbol: 'CMCSA', sector: 'Comm. Services' },
    { symbol: 'TMUS', sector: 'Comm. Services' },
    { symbol: 'VZ', sector: 'Comm. Services' },
    { symbol: 'T', sector: 'Comm. Services' },
    { symbol: 'JPM', sector: 'Financials' },
    { symbol: 'V', sector: 'Financials' },
    { symbol: 'MA', sector: 'Financials' },
    { symbol: 'BAC', sector: 'Financials' },
    { symbol: 'WFC', sector: 'Financials' },
    { symbol: 'GS', sector: 'Financials' },
    { symbol: 'MS', sector: 'Financials' },
    { symbol: 'BLK', sector: 'Financials' },
    { symbol: 'AXP', sector: 'Financials' },
    { symbol: 'C', sector: 'Financials' },
    { symbol: 'SCHW', sector: 'Financials' },
    { symbol: 'BRK-B', sector: 'Financials' },
    { symbol: 'LLY', sector: 'Health Care' },
    { symbol: 'UNH', sector: 'Health Care' },
    { symbol: 'JNJ', sector: 'Health Care' },
    { symbol: 'ABBV', sector: 'Health Care' },
    { symbol: 'MRK', sector: 'Health Care' },
    { symbol: 'TMO', sector: 'Health Care' },
    { symbol: 'PFE', sector: 'Health Care' },
    { symbol: 'ISRG', sector: 'Health Care' },
    { symbol: 'AMGN', sector: 'Health Care' },
    { symbol: 'WMT', sector: 'Consumer Staples' },
    { symbol: 'COST', sector: 'Consumer Staples' },
    { symbol: 'PG', sector: 'Consumer Staples' },
    { symbol: 'KO', sector: 'Consumer Staples' },
    { symbol: 'PEP', sector: 'Consumer Staples' },
    { symbol: 'TGT', sector: 'Consumer Staples' },
    { symbol: 'XOM', sector: 'Energy' },
    { symbol: 'CVX', sector: 'Energy' },
    { symbol: 'COP', sector: 'Energy' },
    { symbol: 'SLB', sector: 'Energy' },
    { symbol: 'CAT', sector: 'Industrials' },
    { symbol: 'GE', sector: 'Industrials' },
    { symbol: 'HON', sector: 'Industrials' },
    { symbol: 'UNP', sector: 'Industrials' },
    { symbol: 'RTX', sector: 'Industrials' },
    { symbol: 'LMT', sector: 'Industrials' },
    { symbol: 'BA', sector: 'Industrials' },
    { symbol: 'UBER', sector: 'Industrials' },
    { symbol: 'NEE', sector: 'Utilities' },
    { symbol: 'LIN', sector: 'Materials' },
    { symbol: 'FCX', sector: 'Materials' },
  ];

  app.get('/api/market/top-gainers', async (req, res) => {
    const rawDays = Number(req.query.days ?? 1);
    const days: 1 | 5 | 10 = rawDays === 5 ? 5 : rawDays === 10 ? 10 : 1;
    const start = String(req.query.start || '');
    const end = String(req.query.end || '');

    if (parseIsoDate(start) === null || parseIsoDate(end) === null || start > end) {
      res.status(400).json({ error: 'Valid start and end dates (YYYY-MM-DD) are required.' });
      return;
    }

    const cacheKey = `top-gainers:${days}:${start}:${end}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const chunks: Array<Array<{ symbol: string; sector: string }>> = [];
      for (let i = 0; i < TOP_GAINERS_UNIVERSE.length; i += 20) {
        chunks.push(TOP_GAINERS_UNIVERSE.slice(i, i + 20));
      }

      const sectorMap = new Map(TOP_GAINERS_UNIVERSE.map((u) => [u.symbol, u.sector]));

      const sparkChunks = await Promise.all(
        chunks.map(async (chunk) => {
          const syms = chunk.map((c) => c.symbol).join(',');
          const url = `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${encodeURIComponent(
            syms
          )}&range=1mo&interval=1d`;
          const response = await fetch(url, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              Accept: 'application/json',
            },
          });
          if (!response.ok) return {} as Record<string, { timestamp?: number[]; close?: Array<number | null> }>;
          return (await response.json()) as Record<
            string,
            { timestamp?: number[]; close?: Array<number | null> }
          >;
        })
      );

      interface Candidate {
        symbol: string;
        sector: string;
        nDayReturnPct: number;
        nDayPointChange: number;
        latestClose: number;
        nDaysAgoClose: number;
        asOfDate: string;
        fromDate: string;
      }

      const candidates: Candidate[] = [];
      for (const chunkData of sparkChunks) {
        for (const [sym, item] of Object.entries(chunkData)) {
          const tsArr = item.timestamp ?? [];
          const closeArr = item.close ?? [];
          const validPairs: Array<{ date: string; close: number }> = [];
          for (let i = 0; i < tsArr.length; i += 1) {
            const c = closeArr[i];
            const t = tsArr[i];
            if (t == null || c == null || !Number.isFinite(c) || c <= 0) continue;
            const dateStr = formatDateInTimeZone(t, 'America/New_York');
            validPairs.push({ date: dateStr, close: c });
          }

          if (validPairs.length <= days) continue;
          const latest = validPairs[validPairs.length - 1];
          const prior = validPairs[validPairs.length - 1 - days];
          if (!latest || !prior || prior.close <= 0) continue;

          const pointChange = latest.close - prior.close;
          const returnPct = (pointChange / prior.close) * 100;
          candidates.push({
            symbol: sym,
            sector: sectorMap.get(sym) || 'Equity',
            nDayReturnPct: Number(returnPct.toFixed(2)),
            nDayPointChange: Number(pointChange.toFixed(2)),
            latestClose: Number(latest.close.toFixed(2)),
            nDaysAgoClose: Number(prior.close.toFixed(2)),
            asOfDate: latest.date,
            fromDate: prior.date,
          });
        }
      }

      candidates.sort((a, b) => b.nDayReturnPct - a.nDayReturnPct);
      const top10 = candidates.slice(0, 10);

      const histories = await runWithConcurrency(top10, 5, (c) =>
        fetchYahooHistory(c.symbol, start, end)
      );

      const gainers = top10
        .map((c, idx) => {
          const histOutcome = histories[idx];
          if (histOutcome.status !== 'fulfilled') return null;
          const history = histOutcome.value;
          return {
            rank: idx + 1,
            symbol: c.symbol,
            name: history.meta.name || c.symbol,
            sector: c.sector,
            nDayReturnPct: c.nDayReturnPct,
            nDayPointChange: c.nDayPointChange,
            latestClose: c.latestClose,
            nDaysAgoClose: c.nDaysAgoClose,
            asOfDate: c.asOfDate,
            fromDate: c.fromDate,
            history,
          };
        })
        .filter((g): g is NonNullable<typeof g> => g !== null);

      const payload = {
        days,
        asOfDate: gainers[0]?.asOfDate || end,
        universeCount: TOP_GAINERS_UNIVERSE.length,
        gainers,
      };

      setCached(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to compute top gainers.';
      res.status(500).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MarketScope server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
