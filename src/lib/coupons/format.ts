/**
 * Formatação e rótulos de cupons. Funções puras, usadas no cliente e no servidor.
 * Percentuais vêm do banco em basis points (300 = 3%).
 */

export type DiscountKind = "first_purchase" | "instagram_post";

export const DISCOUNT_LABEL: Record<string, string> = {
  first_purchase: "Desconto de primeira compra",
  instagram_post: "Cupom de postagem",
};

/** 300 -> "3%"; 250 -> "2,5%". */
export function formatPercentBp(bp: number): string {
  const value = bp / 100;
  return `${Number.isInteger(value) ? value : value.toFixed(2).replace(/0$/, "").replace(".", ",")}%`;
}

/** "3" ou "2,5" -> 300 / 250. null se não for um percentual válido (0 a 100). */
export function parsePercentToBp(input: string): number | null {
  const clean = input.trim().replace("%", "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return null;
  const bp = Math.round(Number(clean) * 100);
  return bp >= 0 && bp <= 10_000 ? bp : null;
}

export type CouponStatus =
  | "pending_claim"
  | "active"
  | "reserved"
  | "used"
  | "inactive"
  | "expired";

export const COUPON_STATUS_LABEL: Record<CouponStatus, string> = {
  pending_claim: "Aguardando ativação",
  active: "Ativo",
  reserved: "Em pedido (aguardando pagamento)",
  used: "Usado",
  inactive: "Inativado",
  expired: "Vencido",
};

/** Status efetivo: mesma regra da função coupon_effective_status do banco. */
export function effectiveStatus(
  c: { status: string; claim_expires_at: string | null; expires_at: string | null },
  now: Date,
): CouponStatus {
  if (c.status === "pending_claim" && c.claim_expires_at && new Date(c.claim_expires_at) <= now) {
    return "expired";
  }
  if (c.status === "active" && c.expires_at && new Date(c.expires_at) <= now) return "expired";
  return c.status as CouponStatus;
}

export const COUPON_EVENT_LABEL: Record<string, string> = {
  issued: "Emitido",
  posted_before_claim: "Nova postagem antes da ativação (link reenviado)",
  activated: "Ativado no site",
  upgraded: "Upgrade",
  posted_at_cap: "Nova postagem (já no teto)",
  merged: "Mesclado a outro cupom da conta",
  reserved: "Reservado num pedido",
  released: "Devolvido (pedido não pago)",
  used: "Usado",
  inactivated: "Inativado",
};
