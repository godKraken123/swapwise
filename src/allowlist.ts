export const CHAIN_ID = 42161;

export type Token = {
  symbol: string;
  name: string;
  address: `0x${string}`;
  decimals: number;
};

// Addresses from Uniswap token list (Arbitrum). Verify before mainnet use.
// Native USDC (NOT bridged USDC.e).
export const TOKENS = {
  WETH: {
    symbol: "WETH",
    name: "Wrapped Ether",
    address: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
    decimals: 18,
  },
  USDC_NATIVE: {
    symbol: "USDC",
    name: "USD Coin (native)",
    address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    decimals: 6,
  },
} as const satisfies Record<string, Token>;

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

function assertToken(token: Token, expectedDecimals: number): void {
  if (!ADDRESS_RE.test(token.address)) {
    throw new Error(`[allowlist] ${token.symbol}: bad address format: ${token.address}`);
  }
  if (token.decimals !== expectedDecimals) {
    throw new Error(
      `[allowlist] ${token.symbol}: bad decimals=${token.decimals}, expected ${expectedDecimals}`,
    );
  }
}

// Fail fast on import.
assertToken(TOKENS.WETH, 18);
assertToken(TOKENS.USDC_NATIVE, 6);

export const ALLOWLIST = new Set(
  Object.values(TOKENS).map((t) => t.address.toLowerCase()),
);

export function isAllowedToken(address: string): boolean {
  return ADDRESS_RE.test(address) && ALLOWLIST.has(address.toLowerCase());
}

export function sameAddress(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}
