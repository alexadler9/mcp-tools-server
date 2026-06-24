import {
  normalizeSymbol,
  readPriceWatchState,
  type PriceSnapshot,
} from "./priceWatchStorage.js";

export type PriceWatchSummaryResult = {
  symbol: string;
  isWatching: boolean;
  snapshotsCount: number;
  summaryText: string;
};

export async function getPriceWatchSummary(
  symbol: string,
): Promise<PriceWatchSummaryResult> {
  const normalizedSymbol = normalizeSymbol(symbol);
  const state = await readPriceWatchState();

  const watch = state.watches.find((item) => item.symbol === normalizedSymbol);

  if (!watch) {
    return {
      symbol: normalizedSymbol,
      isWatching: false,
      snapshotsCount: 0,
      summaryText: `Price watch for ${normalizedSymbol} was not found.`,
    };
  }

  if (watch.snapshots.length === 0) {
    return {
      symbol: normalizedSymbol,
      isWatching: true,
      snapshotsCount: 0,
      summaryText: [
        `Price watch summary for ${normalizedSymbol}`,
        "",
        "Snapshots collected: 0",
        "No price data has been collected yet.",
        watch.lastError ? `Last error: ${watch.lastError}` : undefined,
      ].filter(Boolean).join("\n"),
    };
  }

  const snapshots = watch.snapshots;
  const prices = snapshots.map((snapshot) => snapshot.price);

  const firstSnapshot = snapshots[0];
  const lastSnapshot = snapshots[snapshots.length - 1];

  const firstPrice = firstSnapshot.price;
  const lastPrice = lastSnapshot.price;

  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const averagePrice = prices.reduce((sum, price) => sum + price, 0) / prices.length;

  const absoluteChange = lastPrice - firstPrice;
  const percentChange = firstPrice === 0
    ? 0
    : (absoluteChange / firstPrice) * 100;

  const recentSnapshots = snapshots
    .slice(-5)
    .reverse()
    .map(formatSnapshot)
    .join("\n");

  return {
    symbol: normalizedSymbol,
    isWatching: true,
    snapshotsCount: snapshots.length,
    summaryText: [
      `Price watch summary for ${normalizedSymbol}`,
      "",
      `Snapshots collected: ${snapshots.length}`,
      `Interval: ${watch.intervalSeconds} seconds`,
      `First price: ${formatPrice(firstPrice)}`,
      `Last price: ${formatPrice(lastPrice)}`,
      `Min price: ${formatPrice(minPrice)}`,
      `Max price: ${formatPrice(maxPrice)}`,
      `Average price: ${formatPrice(averagePrice)}`,
      `Change: ${formatSignedPrice(absoluteChange)} (${formatSignedPercent(percentChange)})`,
      `First check: ${firstSnapshot.checkedAt}`,
      `Last check: ${lastSnapshot.checkedAt}`,
      watch.lastError ? `Last error: ${watch.lastError}` : undefined,
      "",
      "Recent snapshots:",
      recentSnapshots,
    ].filter(Boolean).join("\n"),
  };
}

function formatSnapshot(snapshot: PriceSnapshot): string {
  return `- ${snapshot.checkedAt}: ${formatPrice(snapshot.price)}`;
}

function formatPrice(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  });
}

function formatSignedPrice(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${formatPrice(value)}`;
}

function formatSignedPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(4)}%`;
}