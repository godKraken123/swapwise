import { config } from "./config.ts";
import { CHAIN_ID, TOKENS } from "./allowlist.ts";
import { fetchNews } from "./news.ts";
import { fetchSecondPriceWethUsd, fetchUniswapQuote } from "./market.ts";
import { getAiDecision } from "./agent.ts";

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

function short(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function actionNote(action: "BUY" | "SELL" | "HOLD"): string {
  if (action === "BUY") return "AI view: conditions may favor buying (not financial advice).";
  if (action === "SELL") return "AI view: conditions may favor selling/reducing (not financial advice).";
  return "AI view: HOLD / no swap right now (safest default when unclear).";
}

async function main(): Promise<void> {
  console.log("=== agentuniswap / analyzer (read-only) ===");
  console.log("NOT FINANCIAL ADVICE. Informational only. No trades are executed.");
  console.log(`Mode: ${config.agentMode} (analyzer-only, no autonomous swap)`);
  console.log(`Chain: ${config.chainName} (${config.chainId})`);
  console.log(`Pair: ${TOKENS.WETH.symbol} -> ${TOKENS.USDC_NATIVE.symbol} (native USDC)`);
  console.log(`RPC configured: ${Boolean(config.arbitrumRpc)}`);
  console.log(`Uniswap key configured: ${Boolean(config.uniswapApiKey)}`);
  console.log(`DeepSeek key configured: ${Boolean(config.deepseekApiKey)}`);
  console.log("");

  if (config.chainId !== CHAIN_ID) {
    throw new Error(`Config chainId ${config.chainId} != expected ${CHAIN_ID}`);
  }

  const swapper = config.walletAddress;
  if (!swapper || !ADDRESS_RE.test(swapper)) {
    throw new Error(
      "Missing/invalid wallet address. Set WALLET_ADDRESS or address in .env (public address only).",
    );
  }
  console.log(`Swapper (public, quote only): ${short(swapper)}`);
  console.log("");

  // 1) News
  console.log("Fetching 10 latest news headlines...");
  let news: Awaited<ReturnType<typeof fetchNews>> = [];
  try {
    news = await fetchNews(10);
  } catch (err) {
    console.error("NEWS ERROR:", err instanceof Error ? err.message : String(err));
    news = [];
  }
  console.log(`\n--- NEWS (${news.length}) ---`);
  news.forEach((n, i) => {
    const date = n.publishedAt ? n.publishedAt : "unknown-date";
    console.log(`${i + 1}. [${date}] ${n.title}`);
    if (n.url) console.log(`   ${n.url}`);
  });
  if (news.length === 0) {
    console.log("(no news items fetched - check network/RSS source)");
  }

  // 2) Uniswap quote (read-only)
  console.log("\nFetching Uniswap quote (read-only, no tx)...");
  const amountWeth = "0.01";
  const quote = await fetchUniswapQuote({ config, amountWeth, swapper });
  console.log("\n--- UNISWAP QUOTE ---");
  console.log(`Routing: ${quote.routing}`);
  console.log(`In:  ${quote.amountIn} ${TOKENS.WETH.symbol} (${quote.amountInRaw} wei)`);
  console.log(`Out: ${quote.amountOut} ${TOKENS.USDC_NATIVE.symbol} (${quote.amountOutRaw} raw)`);
  console.log(`Price: ${quote.priceUsdcPerWeth.toFixed(6)} USDC per WETH`);
  console.log(`Gas estimate: ${quote.gasUseEstimate ?? "n/a"}`);
  console.log(`Gas fee USD: ${quote.gasFeeUsd ?? "n/a"}`);
  if (quote.requestId) console.log(`RequestId: ${quote.requestId}`);

  // 3) Second independent price
  console.log("\nFetching second independent price...");
  const second = await fetchSecondPriceWethUsd();
  console.log("\n--- SECOND PRICE SOURCE ---");
  console.log(`Source: ${second.source}`);
  console.log(`Price: ${second.priceUsd.toFixed(6)} USD per WETH`);

  // 4) Compare
  const diffPct = Math.abs(quote.priceUsdcPerWeth - second.priceUsd) / second.priceUsd * 100;
  console.log("\n--- COMPARISON ---");
  console.log(`Uniswap: ${quote.priceUsdcPerWeth.toFixed(6)} USD/WETH`);
  console.log(`Second:  ${second.priceUsd.toFixed(6)} USD/WETH`);
  console.log(`Diff:    ${diffPct.toFixed(4)}%`);
  console.log(`Within 2% safety threshold: ${diffPct <= 2 ? "YES" : "NO (would be unsafe to swap)"}`);

  // 5) AI decision (structured JSON, HOLD on invalid)
  console.log("\nAsking AI for structured decision (BUY/SELL/HOLD)...");
  const ai = await getAiDecision({
    config,
    news,
    quote,
    secondPriceUsd: second.priceUsd,
    priceDiffPct: diffPct,
  });

  console.log("\n--- AI DECISION (ADVICE ONLY) ---");
  console.log(`Model: ${ai.model}`);
  console.log(`Action: ${ai.decision.action}`);
  console.log(`Confidence: ${ai.decision.confidence}`);
  console.log(`Token: ${ai.decision.tokenAddress}`);
  console.log(`Amount USD hint: ${ai.decision.amountUsdHint}`);
  console.log("Reason:");
  for (const line of ai.decision.reason.split(/\r?\n/)) {
    console.log(`- ${line}`);
  }
  if (ai.invalidReason) {
    console.log(`Validation: INVALID AI OUTPUT -> HOLD (${ai.invalidReason})`);
  } else {
    console.log("Validation: OK (structured JSON)");
  }
  console.log(`Note: ${actionNote(ai.decision.action)}`);

  console.log("\nAnalysis complete. No transactions were built, signed, or sent.");
}

main().catch((err) => {
  console.error("\nFATAL:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
