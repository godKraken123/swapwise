# Uniswap Developer Feedback

Project: **SwapWise** – an AI-powered crypto swap analyzer (BUY / SELL / HOLD insights for WETH/USDC on Arbitrum One)
Repository: https://github.com/godKraken123/swapwise

## How we used Uniswap

SwapWise uses the **Uniswap Trading API** (`https://trade-api.gateway.uniswap.org/v1/quote`) to fetch live, read-only swap quotes for **WETH → native USDC on Arbitrum One (chain ID 42161)**.

The quote is the core market-data input of the app:

- We send a `POST /quote` request with `type: EXACT_INPUT`, `routingPreference: BEST_PRICE`, `slippageTolerance: 0.5`, and the WETH and native USDC addresses on Arbitrum One (chain IDs sent as strings, as the API requires).
- From the response we read the input and output amounts, the routing type, the gas fee in USD (`gasFeeUSD`), the gas estimate and the `requestId`. The quote handler supports both the `CLASSIC` and `UniswapX` response shapes.
- From the amounts we compute the on-chain price (USDC per WETH).
- We verify that the tokens in the response match our allowlist (WETH in, native USDC out) and reject the quote if they do not.
- The price is cross-checked against an independent CoinGecko price. A difference above **2%** is flagged as unsafe.
- The verified quote (amounts, price, gas fee, routing) is passed to the AI prompt together with the 10 latest crypto headlines. The LLM returns a structured BUY / SELL / HOLD verdict.
- Requests use retry with backoff on HTTP 429, and send the `x-api-key`, `x-universal-router-version: 2.0` and `x-agent-info` headers.

The app is **read-only**: no transactions are built, signed or sent, and no wallet is connected. Only a public address is used to request the quote.

### Where to find the integration

| What | File |
| --- | --- |
| Uniswap Trading API base URL | `src/market.ts` (`UNISWAP_API`, about line 18) |
| Quote request body, headers and call (`fetchUniswapQuote`) | `src/market.ts` (about lines 52–89) |
| Quote response parsing, token checks and price calculation | `src/market.ts` (about lines 91–135) |
| 429 retry / backoff for API calls | `src/market.ts` (`fetchWithBackoff`, about lines 33–50) |
| Token and chain allowlist (WETH, native USDC, Arbitrum One) | `src/allowlist.ts` |
| Quote used as input to the AI verdict | `src/agent.ts` (`buildPrompt`, "MARKET DATA" section) |
| Full pipeline: quote → CoinGecko cross-check → 2% check → AI verdict | `src/index.ts` |

## What worked well

- **The Uniswap AI skill was the best part of the experience.** It let us build a working integration very fast: the correct endpoint, the required headers (including `x-agent-info` and `x-universal-router-version`), the request format and the response handling all came together quickly with an AI coding agent.
- The quote endpoint returned everything we needed (amounts, routing, gas estimate and gas fee in USD) in a single call.
- The API was easy to use for a read-only analytics app, and we had no real problems getting it working.
- Quotes for WETH → native USDC on Arbitrum One were fast and consistent with the independent CoinGecko price.

## Difficulties and friction

None significant. Integration was smooth.

## Suggestions for improvement

1. Keep investing in the **AI skills for agents**. They made the integration much faster, and more skills (for example, a read-only quote / price-feed skill) would help builders of analytics apps.
2. Add an official TypeScript SDK or typed response schemas for the Trading API, so the `CLASSIC` and `UniswapX` response shapes do not have to be handled by hand.
3. Document a clear quote-only usage pattern for apps that never execute swaps.

## Developer experience rating

**9 / 10** – easy to integrate, and the AI skill made it fast.

## Additional notes

SwapWise is informational only and does not provide financial advice. No funds are ever moved.