import "node:http";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.ts";
import { CHAIN_ID, TOKENS } from "./allowlist.ts";
import { fetchNews } from "./news.ts";
import { fetchSecondPriceWethUsd, fetchUniswapQuote } from "./market.ts";
import { getAiDecision } from "./agent.ts";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const LANDING_DIR = join(__dirname, "..", "landing");
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const ANALYSIS_COOLDOWN_MS = Number(process.env.ANALYSIS_COOLDOWN_MS ?? 12_000);
let analysisInFlight = false;
let lastAnalysisAt = 0;
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

type AnalysisResult = {
  ok: boolean;
  error?: string;
  meta: {
    mode: string;
    chainName: string;
    chainId: number;
    pair: string;
    tokenIn: { symbol: string; address: string };
    tokenOut: { symbol: string; address: string };
    swapper: string;
  };
  news: { title: string; url: string; publishedAt: string; source: string }[];
  quote: null | {
    routing: string;
    amountIn: number;
    amountOut: number;
    amountInRaw: string;
    amountOutRaw: string;
    priceUsdcPerWeth: number;
    gasUseEstimate: string | null;
    gasFeeUsd: number | null;
    requestId?: string;
  };
  secondPrice: null | { source: string; priceUsd: number };
  comparison: null | { diffPct: number; withinThreshold: boolean; thresholdPct: number };
  decision: null | {
    action: "BUY" | "SELL" | "HOLD";
    confidence: number;
    reason: string;
    tokenAddress: string;
    amountUsdHint: number;
    model: string;
    invalidReason?: string;
    note: string;
  };
  logs: string[];
};

function short(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function actionNote(action: "BUY" | "SELL" | "HOLD"): string {
  if (action === "BUY") return "AI view: conditions may favor buying. Not financial advice.";
  if (action === "SELL") return "AI view: conditions may favor selling/reducing. Not financial advice.";
  return "AI view: HOLD / no swap right now. Safest default when signals are unclear.";
}

async function runAnalysis(): Promise<AnalysisResult> {
  const logs: string[] = [];
  const log = (m: string) => { logs.push(m); console.log(m); };

  const swapper = config.walletAddress;
  const result: AnalysisResult = {
    ok: false,
    meta: {
      mode: config.agentMode,
      chainName: config.chainName,
      chainId: config.chainId,
      pair: `${TOKENS.WETH.symbol} -> ${TOKENS.USDC_NATIVE.symbol}`,
      tokenIn: { symbol: TOKENS.WETH.symbol, address: TOKENS.WETH.address },
      tokenOut: { symbol: TOKENS.USDC_NATIVE.symbol, address: TOKENS.USDC_NATIVE.address },
      swapper: swapper && ADDRESS_RE.test(swapper) ? short(swapper) : "(not set)",
    },
    news: [],
    quote: null,
    secondPrice: null,
    comparison: null,
    decision: null,
    logs,
  };

  try {
    if (config.chainId !== CHAIN_ID) throw new Error(`Config chainId ${config.chainId} != expected ${CHAIN_ID}`);
    if (!swapper || !ADDRESS_RE.test(swapper)) {
      throw new Error("Missing/invalid wallet address. Set WALLET_ADDRESS or address in .env (public address only).");
    }

    log("Fetching 10 latest news headlines...");
    try {
      result.news = await fetchNews(10);
      log(`News fetched: ${result.news.length} items.`);
    } catch (err) {
      log(`NEWS ERROR: ${err instanceof Error ? err.message : String(err)}`);
      result.news = [];
    }

    log("Fetching Uniswap quote (read-only, no tx)...");
    const amountWeth = "0.01";
    const quote = await fetchUniswapQuote({ config, amountWeth, swapper });
    result.quote = {
      routing: quote.routing,
      amountIn: quote.amountIn,
      amountOut: quote.amountOut,
      amountInRaw: quote.amountInRaw,
      amountOutRaw: quote.amountOutRaw,
      priceUsdcPerWeth: quote.priceUsdcPerWeth,
      gasUseEstimate: quote.gasUseEstimate,
      gasFeeUsd: quote.gasFeeUsd,
      requestId: quote.requestId,
    };
    log(`Uniswap: ${quote.amountIn} WETH -> ${quote.amountOut} USDC (${quote.priceUsdcPerWeth.toFixed(6)} USDC/WETH)`);

    log("Fetching second independent price...");
    const second = await fetchSecondPriceWethUsd();
    result.secondPrice = { source: second.source, priceUsd: second.priceUsd };
    log(`Second source (${second.source}): ${second.priceUsd.toFixed(6)} USD/WETH`);

    const diffPct = Math.abs(quote.priceUsdcPerWeth - second.priceUsd) / second.priceUsd * 100;
    result.comparison = { diffPct, withinThreshold: diffPct <= 2, thresholdPct: 2 };
    log(`Price diff: ${diffPct.toFixed(4)}% (within 2%: ${diffPct <= 2 ? "YES" : "NO"})`);

    log("Asking AI for structured decision (BUY/SELL/HOLD)...");
    const ai = await getAiDecision({
      config,
      news: result.news,
      quote,
      secondPriceUsd: second.priceUsd,
      priceDiffPct: diffPct,
    });
    result.decision = {
      action: ai.decision.action,
      confidence: ai.decision.confidence,
      reason: ai.decision.reason,
      tokenAddress: ai.decision.tokenAddress,
      amountUsdHint: ai.decision.amountUsdHint,
      model: ai.model,
      invalidReason: ai.invalidReason,
      note: actionNote(ai.decision.action),
    };
    log(`AI decision: ${ai.decision.action} (confidence ${ai.decision.confidence})`);
    if (ai.invalidReason) log(`Validation: INVALID AI OUTPUT -> HOLD (${ai.invalidReason})`);
    else log("Validation: OK (structured JSON)");
    log("Analysis complete. No transactions were built, signed, or sent.");

    result.ok = true;
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log(`FATAL: ${msg}`);
    result.error = msg;
    return result;
  }
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, mode: config.agentMode }));
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/analyze") {
    if (analysisInFlight) {
      res.writeHead(429, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({
        ok: false,
        error: "An analysis is already running. Please wait a few seconds.",
        logs: [],
      }));
      return;
    }
    const waitMs = ANALYSIS_COOLDOWN_MS - (Date.now() - lastAnalysisAt);
    if (lastAnalysisAt > 0 && waitMs > 0) {
      res.writeHead(429, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({
        ok: false,
        error: `Please wait ${Math.ceil(waitMs / 1000)}s before running another analysis.`,
        logs: [],
      }));
      return;
    }

    analysisInFlight = true;
    try {
      const result = await runAnalysis();
      res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } finally {
      analysisInFlight = false;
      lastAnalysisAt = Date.now();
    }
    return;
  }

  if (req.method === "GET") {
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    const safePath = path.replace(/\.\./g, "");
    const filePath = join(LANDING_DIR, safePath);
    try {
      const data = await readFile(filePath);
      res.writeHead(200, { "content-type": MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream" });
      res.end(data);
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
    }
    return;
  }

  res.writeHead(405, { "content-type": "text/plain; charset=utf-8" });
  res.end("Method not allowed");
});

server.listen(PORT, HOST, () => {
  console.log(`SwapWise analyzer UI listening on ${HOST}:${PORT}`);
  console.log(`Mode: ${config.agentMode} (read-only, no trades)`);
});

