export type SafetyContext = {
  nowMs: number;
  chainId: number;
  modeKillSwitch: boolean; // env/file kill switch
  tokenIn: string;
  tokenOut: string;
  amountUsd: number;
  slippagePct: number;
  priceImpactPct?: number | null;
  uniswapPriceUsdPerWeth: number;
  secondPriceUsdPerWeth: number;
  liquidityUsd?: number | null;
  gasUsd?: number | null;
  expectedGainUsd?: number | null; // estimated edge/gain in USD for this trade
  feeUsd?: number | null; // protocol/LP fee estimate in USD
  quoteTimestampMs: number;
  minOutRaw?: string | null;
  simulatedOutRaw?: string | null;
  simulationOk: boolean;
  routerTo?: string | null;
  allowedRouterAddresses: string[];
  // state
  tradesToday: number;
  usdTradedToday: number;
  lastTradeAtMs?: number | null;
  dailyLossUsd: number;
  consecutiveLosses: number;
};

export type SafetyResult = {
  ok: boolean;
  reasons: string[];
};
