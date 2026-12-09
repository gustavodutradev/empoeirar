import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/env";

/**
 * Link de ativação do cupom: /cupom/ativar?c=<id>&s=<assinatura>.
 *
 * A assinatura é um HMAC-SHA256 do id com um segredo do servidor. Nada é
 * guardado no banco, e o mesmo link pode ser reenviado a cada postagem. O id
 * sozinho não basta para ativar, porque sem o segredo ninguém forja a
 * assinatura. O prazo (7 dias) é do banco (claim_expires_at), não do link.
 * Trocar o segredo invalida todos os links pendentes.
 */

// Prefixo de domínio: a mesma chave nunca assina outra coisa com o mesmo formato.
const PURPOSE = "empoeirar:coupon-claim:v1:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function secret(): string {
  const value = env.COUPON_LINK_SECRET;
  if (!value) throw new Error("COUPON_LINK_SECRET não configurado");
  return value;
}

function sign(couponId: string, key: string): string {
  return createHmac("sha256", key)
    .update(PURPOSE + couponId)
    .digest("base64url");
}

export function isLinkConfigured(): boolean {
  return Boolean(env.COUPON_LINK_SECRET);
}

export function buildClaimPath(couponId: string, key = secret()): string {
  if (!UUID.test(couponId)) throw new Error("id de cupom inválido");
  return `/cupom/ativar?c=${couponId}&s=${sign(couponId, key)}`;
}

/** true só se o id é um UUID e a assinatura confere. Comparação em tempo constante. */
export function verifyClaim(couponId: unknown, signature: unknown, key = secret()): boolean {
  if (typeof couponId !== "string" || typeof signature !== "string") return false;
  if (!UUID.test(couponId) || signature.length > 64) return false;
  const expected = Buffer.from(sign(couponId, key));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
