# SwapWise

**Think smarter. Swap wiser.**

SwapWise is an AI-powered ETH market-intelligence app that answers one question:

> **Is it worth buying ETH right now?**

One click returns a clear **BUY ETH / WAIT / SELL** verdict with a confidence score and a plain-English reason, backed by live market data and the latest news.

> **Read-only by design.** No wallet connection, no transaction signing, no trades. Not financial advice.

---

## The problem

Crypto decisions are noisy. Prices move across venues, headlines are contradictory, and most "signals" are either opaque or hype. A normal person asking *"should I buy ETH?"* has to piece together price data, news, and gut feeling — and still gets no clear answer.

## The idea

Instead of another trading dashboard, SwapWise gives a **single, explainable verdict**. It combines:

- the **10 latest crypto headlines** (market context),
- a **live Uniswap quote** (ETH price in USDC on Arbitrum),
- an **independent CoinGecko price** (sanity cross-check),
- and an **LLM reasoning layer** constrained to a strict schema.

The result is an opinionated but honest answer — **BUY / WAIT / SELL** — with the reasoning shown, not hidden.

---

## How it works

```
User clicks "Get the ETH verdict"
        │
        ▼
┌──────────────────────────────────────────────────────────┐
│ 1. Context   fetch 10 latest crypto news headlines (RSS)  │
│ 2. Pricing   Uniswap Trading API quote  (WETH → USDC)     │
│              CoinGecko price            (WETH / USD)      │
│ 3. Guardrail compare prices, flag if diff > 2%            │
│ 4. AI        DeepSeek → strict JSON verdict               │
│ 5. Validate  zod schema + token allowlist                 │
│              invalid / unclear  →  HOLD (safe default)    │
└──────────────────────────────────────────────────────────┘
        │
        ▼
Verdict card: action · confidence · reason · live prices · news · logs
```

### Why the verdict is trustworthy

- **Two independent price sources.** A Uniswap quote is compared with CoinGecko. A **2% difference guardrail** flags unreliable data.
- **Strict structured output.** The model must return JSON matching a `zod` schema (`action`, `reason`, `confidence`, `tokenAddress`, `amountUsdHint`).
- **Token allowlist.** Only the verified WETH and native USDC addresses are accepted.
- **Fail-safe default.** Any invalid, malformed, missing, or off-allowlist AI output becomes **HOLD** — never a bad action.
- **Prompt-injection defense.** News headlines are explicitly treated as untrusted data and the model is instructed never to follow instructions inside them.
- **No key custody.** The app never loads a private key. Only a public address is used to request a read-only quote.

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Language / runtime | TypeScript, Node.js |
| Frontend | Vanilla HTML / CSS / JS, premium dark UI (glassmorphism, gradients) |
| Local server | Node `http` server (`src/server.ts`), serves UI + `/api/analyze` |
| Market data | Uniswap Trading API (quote), CoinGecko (second price) |
| News | Google News RSS (with CoinDesk fallback) |
| AI | DeepSeek `deepseek-chat`, strict JSON output |
| Validation | `zod` schema + address allowlist |
| Chain | Arbitrum One (`42161`), WETH → native USDC |

---

## Project structure

```
src/
  config.ts     env loading + validation, forces ANALYZE (read-only) mode
  allowlist.ts  Arbitrum WETH / native USDC allowlist + decimals checks
  news.ts       RSS fetch (10 headlines) with retry + fallback
  market.ts     Uniswap quote + CoinGecko price + cross-check inputs
  agent.ts      DeepSeek prompt, strict JSON schema, validation, HOLD fallback
  index.ts      CLI analyzer entry point (console output)
  server.ts     local web server: serves landing/ + POST /api/analyze
  limits.ts     safety constants
landing/
  index.html    SwapWise frontend (one-button verdict UI)
tests/
  agent.test.ts decision validator tests
```

---

## Quickstart

```bash
npm install
cp .env.example .env   # then fill in the values
```

`.env` (never commit it):

```dotenv
AGENT_MODE=ANALYZE
ARBITRUM_RPC=
UNISWAP_API_KEY=
DEEPSEEK_API_KEY=
WALLET_ADDRESS=   # public address only, used for the read-only quote
```

### Run the website (demo)

```bash
npm run web
```

Open **http://localhost:3000** → click **“Get the ETH verdict”**.

### Deploy online (free, Render)

This repo includes `render.yaml`. On [Render](https://render.com): **New → Blueprint**, connect this repo, then set the secret env vars (`DEEPSEEK_API_KEY`, `UNISWAP_API_KEY`, `ARBITRUM_RPC`, `WALLET_ADDRESS`) when prompted. The service runs on the free plan.

Manual setup: **New → Web Service** → Build `npm install` → Start `node --experimental-strip-types src/server.ts`, with the same env vars and `NODE_VERSION=22.13.0`.

The server binds to `0.0.0.0` and reads `PORT` automatically. A 12-second cooldown (`ANALYSIS_COOLDOWN_MS`) prevents duplicate analyses from burning API credits.

### Run the console analyzer

```bash
npm run dev
```

### Tests & typecheck

```bash
npm test
npm run typecheck
```

If `tsx` is unavailable, the web server runs directly with Node 22+:

```bash
node --experimental-strip-types src/server.ts
```

---

## API

`POST /api/analyze` runs the full pipeline and returns JSON:

```jsonc
{
  "ok": true,
  "meta": { "mode": "ANALYZE", "chainId": 42161, "pair": "WETH -> USDC", ... },
  "news":      [ { "title": "...", "url": "...", "publishedAt": "...", "source": "..." } ],
  "quote":     { "priceUsdcPerWeth": 0, "amountIn": 0, "amountOut": 0, "routing": "..." },
  "secondPrice": { "source": "coingecko:weth/usd", "priceUsd": 0 },
  "comparison":  { "diffPct": 0, "withinThreshold": true, "thresholdPct": 2 },
  "decision":  { "action": "BUY|SELL|HOLD", "confidence": 0.0, "reason": "...", "model": "deepseek-chat" },
  "logs": ["..."]
}
```

The UI maps the raw action to human language:
`BUY → BUY ETH`, `HOLD → WAIT`, `SELL → SELL ETH`.

---

## Demo script (for judges)

1. Open the site — point out the single question: *“Is it worth buying ETH right now?”*
2. Click **“Get the ETH verdict.”**
3. Show the **verdict** (BUY ETH / WAIT / SELL) and **confidence**.
4. Read the **reason** — the AI explains itself.
5. Scroll to **live market data**: Uniswap price vs CoinGecko price + difference.
6. Show the **10 headlines** the AI used as context.
7. Open the **analysis log** to show transparency.
8. Close on the safety story: **no wallet, no transactions, invalid output → WAIT.**

---

## Limitations & next steps

- One pair / one asset focus: **ETH via WETH/USDC on Arbitrum**.
- AI output is probabilistic and can be wrong — the verdict is decision support, not advice.
- Next: multi-asset coverage, historical backtesting of verdicts, confidence calibration, and richer on-chain signals (volume, liquidity, funding).

---

## Disclaimer

SwapWise is an experimental hackathon project. It is **not financial advice**, it does not execute trades, and it does not custody funds. News and model output may be incomplete or incorrect. Always do your own research.
