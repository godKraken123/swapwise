import { describe, expect, it } from "vitest";
import { parseAndValidateDecision } from "../src/agent.ts";
import { TOKENS } from "../src/allowlist.ts";

describe("parseAndValidateDecision", () => {
  it("accepts valid BUY JSON", () => {
    const raw = JSON.stringify({
      action: "BUY",
      reason: "Momentum is positive\nRisk is acceptable",
      confidence: 0.62,
      tokenAddress: TOKENS.WETH.address,
      amountUsdHint: 0.3,
    });
    const out = parseAndValidateDecision(raw);
    expect(out.invalidReason).toBeUndefined();
    expect(out.decision.action).toBe("BUY");
    expect(out.decision.tokenAddress).toBe(TOKENS.WETH.address);
  });

  it("forces HOLD on invalid JSON", () => {
    const out = parseAndValidateDecision("not-json");
    expect(out.decision.action).toBe("HOLD");
    expect(out.invalidReason).toBeTruthy();
  });

  it("forces HOLD on unknown token address", () => {
    const raw = JSON.stringify({
      action: "SELL",
      reason: "Bad token\nShould not pass",
      confidence: 0.8,
      tokenAddress: "0x000000000000000000000000000000000000dead",
      amountUsdHint: 0.1,
    });
    const out = parseAndValidateDecision(raw);
    expect(out.decision.action).toBe("HOLD");
    expect(out.invalidReason).toMatch(/allowlist/i);
  });

  it("forces HOLD on invalid action", () => {
    const raw = JSON.stringify({
      action: "YOLO",
      reason: "x\ny",
      confidence: 1,
      tokenAddress: TOKENS.WETH.address,
      amountUsdHint: 0.1,
    });
    const out = parseAndValidateDecision(raw);
    expect(out.decision.action).toBe("HOLD");
  });
});
