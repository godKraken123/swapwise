import { formatUnits, parseUnits } from "viem";
import { CHAIN_ID, TOKENS, sameAddress } from "./allowlist.ts";
import type { AppConfig } from "./config.ts";

export type QuoteResult = {
  routing: string;
  amountInRaw: string;
  amountOutRaw: string;
  amountIn: number;
  amountOut: number;
  priceUsdcPerWeth: number;
  gasFeeUsd: number | null;
  gasUseEstimate: string | null;
  requestId?: string;
  raw: unknown;
};

const UNISWAP_API = "https://trade-api.gateway.uniswap.org/v1";
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

function assertAddress(value: string, label: string): void {
  if (!ADDRESS_RE.test(value)) throw new Error(`[market] Invalid ${label} address: ${value}`);
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

async function fetchWithBackoff(url: string, init: RequestInit, maxAttempts = 3): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, init);
      if (res.status !== 429) return res;
      const retryAfter = Number(res.headers.get("retry-after") ?? "1");
      const waitMs = Math.max(500, Math.min(5000, (Number.isFinite(retryAfter) ? retryAfter : 1) * 1000));
      if (attempt === maxAttempts) return res;
      await new Promise((r) => setTimeout(r, waitMs));
    } catch (err) {
      lastErr = err;
      if (attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
  throw lastErr ?? new Error("fetch failed");
}

export async function fetchUniswapQuote(params: {
  config: AppConfig;
  amountWeth: string; // human amount, e.g. "0.01"
  swapper: string;
}): Promise<QuoteResult> {
  const { config, amountWeth, swapper } = params;
  assertAddress(swapper, "swapper");
  assertAddress(TOKENS.WETH.address, "tokenIn");
  assertAddress(TOKENS.USDC_NATIVE.address, "tokenOut");
  if (CHAIN_ID !== 42161) throw new Error("[market] Unexpected chainId");

  const amount = parseUnits(amountWeth, TOKENS.WETH.decimals).toString();
  const body = {
    swapper,
    tokenIn: TOKENS.WETH.address,
    tokenOut: TOKENS.USDC_NATIVE.address,
    tokenInChainId: String(CHAIN_ID), // must be string
    tokenOutChainId: String(CHAIN_ID), // must be string
    amount,
    type: "EXACT_INPUT",
    slippageTolerance: 0.5,
    routingPreference: "BEST_PRICE",
  };

  const res = await fetchWithBackoff(`${UNISWAP_API}/quote`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": config.uniswapApiKey,
      "x-universal-router-version": "2.0",
      "x-agent-info": JSON.stringify({
        integration_name: "swap-integration",
        decision_origin: "human_mediated",
        version: "1.6.0",
      }),
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Uniswap quote returned non-JSON (${res.status}): ${text.slice(0, 300)}`);
  }
  if (!res.ok) {
    throw new Error(`Uniswap quote failed (${res.status}): ${text.slice(0, 400)}`);
  }

  // Support CLASSIC and UniswapX response shapes.
  const quote = json?.quote;
  const inAmountRaw = quote?.input?.amount ?? quote?.orderInfo?.input?.startAmount;
  const outAmountRaw = quote?.output?.amount ?? quote?.orderInfo?.outputs?.[0]?.startAmount;
  if (typeof inAmountRaw !== "string" || typeof outAmountRaw !== "string") {
    throw new Error(`Uniswap quote missing amount fields. routing=${String(json?.routing)}`);
  }

  const inToken = quote?.input?.token ?? quote?.orderInfo?.input?.token;
  const outToken = quote?.output?.token ?? quote?.orderInfo?.outputs?.[0]?.token;
  if (typeof inToken === "string" && !sameAddress(inToken, TOKENS.WETH.address)) {
    throw new Error(`Quote tokenIn mismatch: ${inToken}`);
  }
  if (typeof outToken === "string" && !sameAddress(outToken, TOKENS.USDC_NATIVE.address)) {
    throw new Error(`Quote tokenOut mismatch: ${outToken}`);
  }

  const amountIn = Number(formatUnits(BigInt(inAmountRaw), TOKENS.WETH.decimals));
  const amountOut = Number(formatUnits(BigInt(outAmountRaw), TOKENS.USDC_NATIVE.decimals));
  const priceUsdcPerWeth = amountIn > 0 ? amountOut / amountIn : 0;

  return {
    routing: String(json?.routing ?? "UNKNOWN"),
    amountInRaw: inAmountRaw,
    amountOutRaw: outAmountRaw,
    amountIn,
    amountOut,
    priceUsdcPerWeth,
    gasFeeUsd: asNumber(quote?.gasFeeUSD),
    gasUseEstimate: typeof quote?.gasUseEstimate === "string" ? quote.gasUseEstimate : null,
    requestId: typeof json?.requestId === "string" ? json.requestId : undefined,
    raw: json,
  };
}

export async function fetchSecondPriceWethUsd(): Promise<{ priceUsd: number; source: string }> {
  // Independent source #2 (CoinGecko simple price). No API key required.
  const url =
    "https://api.coingecko.com/api/v3/simple/price?ids=weth&vs_currencies=usd";
  const res = await fetchWithBackoff(url, { headers: { "accept": "application/json" } }, 3);
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Second price non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!res.ok) throw new Error(`Second price failed (${res.status}): ${text.slice(0, 300)}`);
  const price = asNumber(json?.weth?.usd);
  if (price === null || price <= 0) throw new Error("Second price missing/invalid weth.usd");
  return { priceUsd: price, source: "coingecko:weth/usd" };
}
