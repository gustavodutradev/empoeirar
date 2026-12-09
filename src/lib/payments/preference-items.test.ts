import { describe, expect, it } from "vitest";
import { preferenceItems } from "./preference-items";

const items = [
  { product_name: "Araçuaí", variant_label: "G", unit_price_cents: 6_000, quantity: 2 },
  { product_name: "Copo", variant_label: "Médio", unit_price_cents: 13_000, quantity: 1 },
];
const order = { id: "abcdef12-0000-4000-8000-000000000000", subtotal_cents: 25_000 };

describe("preferenceItems", () => {
  it("sem desconto: um item por produto", () => {
    const out = preferenceItems({ ...order, discount_cents: 0 }, items);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ title: "Araçuaí — G", quantity: 2, unitPriceCents: 6_000 });
  });

  it("com desconto: uma linha com o valor exato descontado", () => {
    const out = preferenceItems({ ...order, discount_cents: 2_500 }, items);
    expect(out).toEqual([
      {
        title: "Pedido Empoeirar nº ABCDEF12 (3 itens, com desconto)",
        quantity: 1,
        unitPriceCents: 22_500,
      },
    ]);
  });
});
