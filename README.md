# Sentinel (Analyzer Mode)

Read-only AI analyzer for **WETH / native USDC** on **Arbitrum One (42161)**.

## What it does
- Fetches ~10 recent crypto news headlines (RSS).
- Fetches a Uniswap quote (read-only) and a second price source (CoinGecko).
- Asks AI for a strict JSON decision: `BUY` / `SELL` / `HOLD` + reason + confidence.
- If AI output is invalid/unclear, it defaults to `HOLD`.

## What it does NOT do
- No autonomous trading.
- No transaction signing.
- No transaction sending.
- Not financial advice.

## Run
```bash
npm install
npm run dev
```

Requires `.env` values (names supported): `ARBITRUM_RPC`/`arbitrumRPC`, `UNISWAP_API_KEY`/`uniswapAPI`, `DEEPSEEK_API_KEY`/`deepseekAPI`, `WALLET_ADDRESS`/`address` (public address, for quote only).
