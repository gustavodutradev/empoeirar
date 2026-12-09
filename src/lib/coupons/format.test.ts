import { describe, expect, it } from "vitest";
import { effectiveStatus, formatPercentBp, parsePercentToBp } from "./format";

describe("percentuais em basis points", () => {
  it.each([
    [300, "3%"],
    [1500, "15%"],
    [250, "2,5%"],
    [125, "1,25%"],
  ])("%d -> %s", (bp, label) => {
    expect(formatPercentBp(bp)).toBe(label);
  });

  it.each([
    ["3", 300],
    ["2,5", 250],
    ["15%", 1500],
    ["100", 10_000],
  ])("%j -> %d", (input, bp) => {
    expect(parsePercentToBp(input)).toBe(bp);
  });

  it.each(["", "abc", "-3", "101", "3,333"])("recusa %j", (input) => {
    expect(parsePercentToBp(input)).toBeNull();
  });
});

describe("effectiveStatus", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  it("link pendente vencido", () => {
    expect(
      effectiveStatus(
        { status: "pending_claim", claim_expires_at: "2026-12-10T11:00:00Z", expires_at: null },
        now,
      ),
    ).toBe("expired");
  });
  it("ativo vencido", () => {
    expect(
      effectiveStatus(
        { status: "active", claim_expires_at: null, expires_at: "2026-12-09T00:00:00Z" },
        now,
      ),
    ).toBe("expired");
  });
  it("reservado não vence enquanto o pedido existe", () => {
    expect(
      effectiveStatus(
        { status: "reserved", claim_expires_at: null, expires_at: "2026-12-01T00:00:00Z" },
        now,
      ),
    ).toBe("reserved");
  });
});
