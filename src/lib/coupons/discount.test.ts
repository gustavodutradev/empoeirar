import { describe, expect, it } from "vitest";
import { estimateDiscount } from "./discount";

const base = { firstPurchaseBp: 500, postBp: 900, postExpiresAt: null, maxTotalBp: 2000 };

describe("estimateDiscount (mesma regra do create_order)", () => {
  it("soma os percentuais", () => {
    expect(estimateDiscount(12_000, base)).toEqual([
      { kind: "first_purchase", bp: 500, cents: 600 },
      { kind: "instagram_post", bp: 900, cents: 1080 },
    ]);
  });

  it("teto corta o cupom de postagem primeiro", () => {
    const out = estimateDiscount(12_000, { ...base, postBp: 1800 });
    expect(out.map((l) => l.bp)).toEqual([500, 1500]);
  });

  it("teto menor que a primeira compra nunca gera percentual negativo", () => {
    expect(estimateDiscount(12_000, { ...base, maxTotalBp: 300 })).toEqual([
      { kind: "first_purchase", bp: 300, cents: 360 },
    ]);
  });

  it("arredonda para baixo (cliente nunca vê desconto maior que o real)", () => {
    expect(estimateDiscount(999, { ...base, postBp: null })[0]?.cents).toBe(49);
  });

  it("sem prévia, sem desconto", () => {
    expect(estimateDiscount(12_000, null)).toEqual([]);
  });
});
