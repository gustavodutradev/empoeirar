import { describe, expect, it } from "vitest";
import { buildCampaignBanner, type CampaignRow } from "@/lib/coupons/banner";

const FP: CampaignRow = { kind: "first_purchase", active: true, step_bp: 500, max_bp: 500 };
const IG: CampaignRow = { kind: "instagram_post", active: true, step_bp: 300, max_bp: 1500 };

function build(overrides: Partial<Parameters<typeof buildCampaignBanner>[0]> = {}) {
  return buildCampaignBanner({
    salesEnabled: true,
    campaigns: [IG, FP],
    maxTotalBp: 2000,
    ...overrides,
  });
}

describe("buildCampaignBanner", () => {
  it("mostra as duas campanhas ativas, primeira compra antes", () => {
    const items = build();
    expect(items.map((i) => i.kind)).toEqual(["first_purchase", "instagram_post"]);
    expect(items[0]?.title).toBe("5% de desconto na primeira compra");
    expect(items[1]?.title).toBe("3% a cada story marcando a Empoeirar, até 15%");
  });

  it("não mostra nada com a loja pausada", () => {
    expect(build({ salesEnabled: false })).toEqual([]);
  });

  it("fail-closed: sem o teto geral, não mostra nada", () => {
    expect(build({ maxTotalBp: null })).toEqual([]);
    expect(build({ maxTotalBp: 0 })).toEqual([]);
  });

  it("esconde campanha inativa ou com 0%", () => {
    expect(build({ campaigns: [{ ...FP, active: false }, IG] }).map((i) => i.kind)).toEqual([
      "instagram_post",
    ]);
    expect(build({ campaigns: [FP, { ...IG, step_bp: 0, max_bp: 0 }] }).map((i) => i.kind)).toEqual(
      ["first_purchase"],
    );
  });

  it("nunca anuncia acima do teto geral", () => {
    const items = build({ maxTotalBp: 1000 });
    expect(items[1]?.title).toBe("3% a cada story marcando a Empoeirar, até 10%");
    expect(build({ maxTotalBp: 400 })[0]?.title).toBe("4% de desconto na primeira compra");
  });

  it("sem acúmulo (teto = passo), não fala em 'até'", () => {
    const items = build({ campaigns: [{ ...IG, max_bp: 300 }] });
    expect(items[0]?.title).toBe("3% de desconto ao postar um story marcando a Empoeirar");
  });

  it("aceita percentual quebrado e ignora tipo desconhecido", () => {
    const items = build({
      campaigns: [
        { ...FP, step_bp: 250, max_bp: 250 },
        { ...FP, kind: "outro" },
      ],
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toBe("2,5% de desconto na primeira compra");
  });

  it("links internos fixos", () => {
    expect(build().map((i) => i.href)).toEqual(["/produtos", "/conta/cupons"]);
  });
});
