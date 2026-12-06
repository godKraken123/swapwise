import "dotenv/config";

export type AgentMode = "ANALYZE";

function readEnv(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function requireEnv(...names: string[]): string {
  for (const name of names) {
    const value = readEnv(name);
    if (value) return value;
  }
  throw new Error(`Missing required env var. Set one of: ${names.join(", ")}`);
}

function resolveMode(raw: string | undefined): AgentMode {
  const value = (raw ?? "").trim().toUpperCase();
  if (value === "AUTONOMOUS" || value === "PROPOSE") {
    console.warn(`[config] ${value} mode is disabled. This project is analyzer-only -> ANALYZE.`);
  } else if (value && value !== "READ_ONLY" && value !== "ANALYZE") {
    console.warn(`[config] Unknown AGENT_MODE "${raw}" -> ANALYZE.`);
  }
  // Analyzer-only by design: no trading, no autonomous execution.
  return "ANALYZE";
}

const agentMode = resolveMode(readEnv("AGENT_MODE"));

export const config = {
  agentMode,
  chainId: 42161 as const,
  chainName: "Arbitrum One",
  arbitrumRpc: requireEnv("ARBITRUM_RPC", "arbitrumRPC"),
  uniswapApiKey: requireEnv("UNISWAP_API_KEY", "uniswapAPI"),
  deepseekApiKey: readEnv("DEEPSEEK_API_KEY") ?? readEnv("deepseekAPI"),
  // Public address used only for read-only quote requests. Private key is NEVER loaded.
  walletAddress: readEnv("WALLET_ADDRESS") ?? readEnv("address"),
} as const;

export type AppConfig = typeof config;
