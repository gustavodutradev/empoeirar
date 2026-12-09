"use server";

import { revalidatePath } from "next/cache";
import { verifyClaim } from "@/lib/coupons/link";
import { reportError } from "@/lib/monitoring/report";
import { allowRequest } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type ClaimResult =
  | "activated"
  | "already_yours"
  | "other_account"
  | "expired"
  | "invalid"
  | "not_logged_in"
  | "too_many"
  | "error";

/**
 * Ativa o cupom do link (/cupom/ativar?c=&s=) na conta logada.
 *
 * Fronteira de confiança:
 *  1. getUser: o dono do cupom é SEMPRE o usuário da sessão, nunca um id que
 *     venha do formulário.
 *  2. verifyClaim: a assinatura HMAC prova que o link saiu do nosso admin/webhook.
 *     Sem ela, nem chamamos o banco (ninguém testa ids aleatórios).
 *  3. Rate limit por usuário (defesa extra; a assinatura já barra força bruta).
 *  4. claim_coupon (service_role): trava a linha, confere prazo e dono, e mescla
 *     num cupom já aberto da conta.
 * "invalid" e "expired" viram a mesma mensagem genérica na tela.
 */
export async function claimCouponAction(couponId: string, signature: string): Promise<ClaimResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "not_logged_in";

  let valid = false;
  try {
    valid = verifyClaim(couponId, signature);
  } catch (e) {
    // Segredo não configurado: falha fechado.
    await reportError("claimCoupon: segredo", e instanceof Error ? e.message : String(e));
    return "error";
  }
  if (!valid) return "invalid";

  const admin = createAdminClient();
  if (!(await allowRequest(admin, `coupon-claim:${user.id}`, 20, 3600))) return "too_many";

  const { data, error } = await admin.rpc("claim_coupon", {
    p_coupon_id: couponId,
    p_user_id: user.id,
  });
  if (error) {
    await reportError("claimCoupon", error.message, { cupom: couponId });
    return "error";
  }

  const result = String(data) as ClaimResult;
  if (result === "activated") revalidatePath("/conta/cupons");
  return ["activated", "already_yours", "other_account", "expired", "invalid"].includes(result)
    ? result
    : "error";
}

/** Apaga o @ do Instagram ligado à conta (LGPD). O cupom continua na conta. */
export async function unlinkInstagramAction(): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Entre na sua conta." };

  // Sessão do próprio usuário: a função usa auth.uid(), não recebe id.
  const { error } = await supabase.rpc("unlink_my_instagram");
  if (error) {
    await reportError("unlinkInstagram", error.message);
    return { ok: false, message: "Não foi possível desvincular agora. Tente de novo." };
  }
  revalidatePath("/conta/cupons");
  return { ok: true, message: "Instagram desvinculado." };
}
