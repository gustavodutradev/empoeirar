import { type DiscountKind, formatPercentBp } from "@/lib/coupons/format";

/**
 * Banner da home com as campanhas de desconto ativas. Função pura: decide o que
 * aparece a partir do que o banco devolveu. A leitura fica em banner-server.ts.
 *
 * Os textos saem dos percentuais do banco, então mudar percentual ou desligar
 * uma campanha em /admin/cupons muda o banner na hora, sem texto para manter.
 */

export type CampaignRow = {
  kind: string;
  active: boolean;
  step_bp: number;
  max_bp: number;
};

export type BannerItem = {
  kind: DiscountKind;
  title: string;
  detail: string;
  href: string;
  cta: string;
};

/** Ordem de exibição; tipos fora daqui são ignorados. */
const ORDER: readonly DiscountKind[] = ["first_purchase", "instagram_post"];

export function buildCampaignBanner(input: {
  salesEnabled: boolean;
  campaigns: readonly CampaignRow[];
  /** Teto geral (coupon_settings.max_total_bp). null = leitura falhou. */
  maxTotalBp: number | null;
}): BannerItem[] {
  // Loja pausada: o desconto não pode ser usado, então não anuncia.
  // Sem o teto não dá para garantir que o percentual anunciado é o aplicado:
  // fail-closed, não mostra nada.
  if (!input.salesEnabled || input.maxTotalBp === null || input.maxTotalBp <= 0) return [];
  const cap = input.maxTotalBp;

  const items: BannerItem[] = [];
  for (const kind of ORDER) {
    const c = input.campaigns.find((row) => row.kind === kind);
    if (!c?.active || c.step_bp <= 0) continue;

    // Nunca anuncia acima do teto geral: o create_order corta no teto.
    const step = Math.min(c.step_bp, cap);
    const max = Math.min(Math.max(c.max_bp, c.step_bp), cap);

    if (kind === "first_purchase") {
      items.push({
        kind,
        title: `${formatPercentBp(step)} de desconto na primeira compra`,
        detail: "Entra sozinho no checkout. Não há código para digitar.",
        href: "/produtos",
        cta: "Ver os produtos",
      });
    } else {
      items.push({
        kind,
        title:
          max > step
            ? `${formatPercentBp(step)} a cada story marcando a Empoeirar, até ${formatPercentBp(max)}`
            : `${formatPercentBp(step)} de desconto ao postar um story marcando a Empoeirar`,
        detail: "A gente te manda um link por DM para ativar o cupom.",
        href: "/conta/cupons",
        cta: "Como funciona",
      });
    }
  }
  return items;
}
