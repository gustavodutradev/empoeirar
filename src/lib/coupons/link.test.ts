import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: { COUPON_LINK_SECRET: undefined } }));

const { buildClaimPath, verifyClaim } = await import("./link");

const KEY = "k".repeat(32);
const ID = "3f2c8a1e-5b6d-4c7e-9a0b-1c2d3e4f5a6b";

function sigOf(path: string) {
  return new URL(path, "https://x").searchParams.get("s") ?? "";
}

describe("link de ativação", () => {
  it("assina e verifica", () => {
    const path = buildClaimPath(ID, KEY);
    expect(path).toMatch(/^\/cupom\/ativar\?c=[0-9a-f-]{36}&s=[\w-]{43}$/);
    expect(verifyClaim(ID, sigOf(path), KEY)).toBe(true);
  });

  it("mesmo id gera o mesmo link (pode ser reenviado)", () => {
    expect(buildClaimPath(ID, KEY)).toBe(buildClaimPath(ID, KEY));
  });

  it("assinatura de outro cupom não serve", () => {
    const other = "3f2c8a1e-5b6d-4c7e-9a0b-1c2d3e4f5a6c";
    expect(verifyClaim(other, sigOf(buildClaimPath(ID, KEY)), KEY)).toBe(false);
  });

  it("outro segredo não serve", () => {
    expect(verifyClaim(ID, sigOf(buildClaimPath(ID, KEY)), "z".repeat(32))).toBe(false);
  });

  it.each([
    [ID, ""],
    [ID, "x".repeat(500)],
    ["nao-e-uuid", "abc"],
    [undefined, "abc"],
    [ID, ["array"]],
  ])("recusa entrada malformada %#", (c, s) => {
    expect(verifyClaim(c, s, KEY)).toBe(false);
  });

  it("sem segredo configurado, falha fechado", () => {
    expect(() => buildClaimPath(ID)).toThrow();
    expect(() => verifyClaim(ID, "abc")).toThrow();
  });
});
