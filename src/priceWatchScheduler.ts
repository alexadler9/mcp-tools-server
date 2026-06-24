import { loadCurrentPriceSnapshot } from "./priceFeed.js";
import {
  appendPriceSnapshot,
  markPriceWatchError,
  normalizeSymbol,
  readPriceWatchState,
  removePriceWatch,
  upsertPriceWatch,
  type PriceSnapshot,
} from "./priceWatchStorage.js";

type TimerId = ReturnType<typeof setInterval>;

const timers = new Map<string, TimerId>();
const runningCollections = new Set<string>();

const minIntervalSeconds = 10;
const maxIntervalSeconds = 60 * 60;

export type PriceWatchStartResult = {
  symbol: string;
  intervalSeconds: number;
  firstSnapshot?: PriceSnapshot;
  message: string;
};

export type PriceWatchStopResult = {
  symbol: string;
  wasRunning: boolean;
  wasStored: boolean;
  message: string;
};

export async function startPriceWatch(params: {
  symbol: string;
  intervalSeconds: number;
}): Promise<PriceWatchStartResult> {
  const symbol = normalizeSymbol(params.symbol);
  const intervalSeconds = normalizeIntervalSeconds(params.intervalSeconds);

  await upsertPriceWatch({
    symbol,
    intervalSeconds,
  });

  clearTimer(symbol);

  const firstSnapshot = await collectPriceSnapshot(symbol);

  const timer = setInterval(() => {
    void collectPriceSnapshot(symbol);
  }, intervalSeconds * 1000);

  timers.set(symbol, timer);

  return {
    symbol,
    intervalSeconds,
    firstSnapshot,
    message: `Price watch started for ${symbol} every ${intervalSeconds} seconds.`,
  };
}

export async function stopPriceWatch(symbol: string): Promise<PriceWatchStopResult> {
  const normalizedSymbol = normalizeSymbol(symbol);

  const wasRunning = clearTimer(normalizedSymbol);
  const wasStored = await removePriceWatch(normalizedSymbol);

  return {
    symbol: normalizedSymbol,
    wasRunning,
    wasStored,
    message: wasRunning || wasStored
      ? `Price watch stopped for ${normalizedSymbol}.`
      : `Price watch for ${normalizedSymbol} was not active.`,
  };
}

export async function restorePriceWatchSchedulers(): Promise<number> {
  const state = await readPriceWatchState();

  for (const watch of state.watches) {
    await startPriceWatch({
      symbol: watch.symbol,
      intervalSeconds: watch.intervalSeconds,
    });
  }

  return state.watches.length;
}

export function getRunningPriceWatchSymbols(): string[] {
  return Array.from(timers.keys()).sort();
}

async function collectPriceSnapshot(symbol: string): Promise<PriceSnapshot | undefined> {
  const normalizedSymbol = normalizeSymbol(symbol);

  if (runningCollections.has(normalizedSymbol)) {
    return undefined;
  }

  runningCollections.add(normalizedSymbol);

  try {
    const snapshot = await loadCurrentPriceSnapshot(normalizedSymbol);
    await appendPriceSnapshot(snapshot);

    console.log(
      `[price-watch] ${snapshot.symbol}: ${snapshot.price} at ${snapshot.checkedAt}`,
    );

    return snapshot;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    await markPriceWatchError({
      symbol: normalizedSymbol,
      errorMessage: message,
    });

    console.error(`[price-watch] ${normalizedSymbol}: ${message}`);

    return undefined;
  } finally {
    runningCollections.delete(normalizedSymbol);
  }
}

function clearTimer(symbol: string): boolean {
  const timer = timers.get(symbol);

  if (!timer) {
    return false;
  }

  clearInterval(timer);
  timers.delete(symbol);

  return true;
}

function normalizeIntervalSeconds(intervalSeconds: number): number {
  if (!Number.isInteger(intervalSeconds)) {
    throw new Error("intervalSeconds must be an integer");
  }

  if (intervalSeconds < minIntervalSeconds || intervalSeconds > maxIntervalSeconds) {
    throw new Error(
      `intervalSeconds must be from ${minIntervalSeconds} to ${maxIntervalSeconds}`,
    );
  }

  return intervalSeconds;
}