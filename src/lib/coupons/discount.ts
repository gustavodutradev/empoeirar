/**
 * Prévia do desconto no checkout. Espelha a conta do create_order no banco
 * (que é quem manda): soma os percentuais, limita ao teto global, e o teto
 * corta primeiro o cupom de postagem. Cada parcela é floor(subtotal * bp / 10000).
 */

export type DiscountPreview = {
  firstPurchaseBp: number | null;
  postBp: number | null;
  postExpiresAt: string | null;
  maxTotalBp: number;
};

export type DiscountLine = { kind: "first_purchase" | "instagram_post"; bp: number; cents: number };

export function estimateDiscount(subtotalCents: number, p: DiscountPreview | null): DiscountLine[] {
  if (!p || subtotalCents <= 0) return [];
  const total = Math.min((p.firstPurchaseBp ?? 0) + (p.postBp ?? 0), p.maxTotalBp);
  const fp = Math.min(p.firstPurchaseBp ?? 0, total);
  const post = total - fp;
  const lines: DiscountLine[] = [];
  if (fp > 0) {
    lines.push({
      kind: "first_purchase",
      bp: fp,
      cents: Math.floor((subtotalCents * fp) / 10_000),
    });
  }
  if (post > 0) {
    lines.push({
      kind: "instagram_post",
      bp: post,
      cents: Math.floor((subtotalCents * post) / 10_000),
    });
  }
  return lines;
}
