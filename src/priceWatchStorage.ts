import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type PriceSnapshot = {
  checkedAt: string;
  symbol: string;
  price: number;
};

export type PriceWatch = {
  symbol: string;
  intervalSeconds: number;
  createdAt: string;
  lastRunAt?: string;
  lastError?: string;
  snapshots: PriceSnapshot[];
};

export type PriceWatchState = {
  watches: PriceWatch[];
};

const storageDir = path.join(process.cwd(), "storage");
const statePath = path.join(storageDir, "price-watch-state.json");

const maxSnapshotsPerWatch = 100;

export function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

export async function readPriceWatchState(): Promise<PriceWatchState> {
  try {
    const raw = await readFile(statePath, "utf-8");
    return JSON.parse(raw) as PriceWatchState;
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return { watches: [] };
    }

    throw error;
  }
}

export async function writePriceWatchState(state: PriceWatchState): Promise<void> {
  await mkdir(storageDir, { recursive: true });

  await writeFile(
    statePath,
    JSON.stringify(state, null, 2),
    "utf-8",
  );
}

export async function upsertPriceWatch(params: {
  symbol: string;
  intervalSeconds: number;
}): Promise<PriceWatch> {
  const symbol = normalizeSymbol(params.symbol);
  const state = await readPriceWatchState();

  const existing = state.watches.find((watch) => watch.symbol === symbol);

  if (existing) {
    existing.intervalSeconds = params.intervalSeconds;
    existing.lastError = undefined;

    await writePriceWatchState(state);
    return existing;
  }

  const watch: PriceWatch = {
    symbol,
    intervalSeconds: params.intervalSeconds,
    createdAt: new Date().toISOString(),
    snapshots: [],
  };

  state.watches.push(watch);
  await writePriceWatchState(state);

  return watch;
}

export async function appendPriceSnapshot(snapshot: PriceSnapshot): Promise<void> {
  const symbol = normalizeSymbol(snapshot.symbol);
  const state = await readPriceWatchState();

  const watch = state.watches.find((item) => item.symbol === symbol);

  if (!watch) {
    throw new Error(`Price watch for ${symbol} does not exist`);
  }

  watch.snapshots.push({
    ...snapshot,
    symbol,
  });

  watch.snapshots = watch.snapshots.slice(-maxSnapshotsPerWatch);
  watch.lastRunAt = snapshot.checkedAt;
  watch.lastError = undefined;

  await writePriceWatchState(state);
}

export async function markPriceWatchError(params: {
  symbol: string;
  errorMessage: string;
}): Promise<void> {
  const symbol = normalizeSymbol(params.symbol);
  const state = await readPriceWatchState();

  const watch = state.watches.find((item) => item.symbol === symbol);

  if (!watch) {
    return;
  }

  watch.lastRunAt = new Date().toISOString();
  watch.lastError = params.errorMessage;

  await writePriceWatchState(state);
}

export async function removePriceWatch(symbol: string): Promise<boolean> {
  const normalizedSymbol = normalizeSymbol(symbol);
  const state = await readPriceWatchState();

  const initialCount = state.watches.length;
  state.watches = state.watches.filter(
    (watch) => watch.symbol !== normalizedSymbol,
  );

  await writePriceWatchState(state);

  return state.watches.length !== initialCount;
}

function isFileNotFoundError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}