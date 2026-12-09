import { describe, expect, it } from "vitest";
import { dmText } from "./messages";

describe("dmText", () => {
  it("link traz percentual e link", () => {
    const t = dmText("link", { percentBp: 300, link: "https://x/cupom/ativar?c=1&s=2" });
    expect(t).toContain("3%");
    expect(t).toContain("https://x/cupom/ativar?c=1&s=2");
  });
  it("upgrade não reenvia link", () => {
    expect(dmText("upgraded", { percentBp: 600, link: null })).toContain("6%");
  });
  it("duplicada não gera DM", () => {
    expect(dmText("duplicate", { percentBp: null, link: null })).toBeNull();
  });
});
