import type { PriceSnapshot } from "./priceWatchStorage.js";
import { normalizeSymbol } from "./priceWatchStorage.js";

type BinanceTickerPriceResponse = {
  symbol: string;
  price: string;
};

const binanceTickerPriceUrl = "https://data-api.binance.vision/api/v3/ticker/price";

export async function loadCurrentPriceSnapshot(symbol: string): Promise<PriceSnapshot> {
  const normalizedSymbol = normalizeSymbol(symbol);

  const url = new URL(binanceTickerPriceUrl);
  url.searchParams.set("symbol", normalizedSymbol);

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "mcp-tools-server-price-watch",
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `Failed to load price for ${normalizedSymbol}: HTTP ${response.status}. ${body}`,
    );
  }

  const payload = (await response.json()) as BinanceTickerPriceResponse;
  const price = Number(payload.price);

  if (!Number.isFinite(price)) {
    throw new Error(
      `Invalid price for ${normalizedSymbol}: ${payload.price}`,
    );
  }

  return {
    checkedAt: new Date().toISOString(),
    symbol: normalizedSymbol,
    price,
  };
}