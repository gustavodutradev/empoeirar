"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { env } from "@/env";
import { parsePercentToBp } from "@/lib/coupons/format";
import { buildClaimPath, isLinkConfigured } from "@/lib/coupons/link";
import { dmText } from "@/lib/coupons/messages";
import { reportError } from "@/lib/monitoring/report";
import { createClient } from "@/lib/supabase/server";

export type ActionState = { ok: boolean; message: string } | null;
export type RegisterState =
  | { ok: false; message: string }
  | { ok: true; message: string; dm: string | null; link: string | null }
  | null;

/**
 * Ações do admin na aba Cupons. Fronteira (igual às outras ações de admin):
 *  1. getUser + is_admin() aqui (resposta amigável) E dentro de cada função do
 *     banco (a barreira de verdade).
 *  2. Zod/parse no servidor de todo campo do formulário.
 *  3. Erros do banco vão para o monitoramento; a tela recebe mensagem genérica.
 */
async function adminClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: isAdmin } = await supabase.rpc("is_admin");
  return isAdmin ? supabase : null;
}

const usernameSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/^@/, "").toLowerCase())
  .pipe(z.string().regex(/^[a-z0-9._]{1,30}$/, "@ inválido. Use só letras, números, ponto e _."));

/** Fase 1: o Jane viu um story marcando a loja e registra à mão. */
export async function registerPostAction(
  _prev: RegisterState,
  form: FormData,
): Promise<RegisterState> {
  const supabase = await adminClient();
  if (!supabase) return { ok: false, message: "Sem permissão." };

  const parsed = usernameSchema.safeParse(String(form.get("username") ?? ""));
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? "@ inválido." };
  const username = parsed.data;

  // Sem segredo não há link: não registra para não queimar a postagem.
  if (!isLinkConfigured()) {
    return { ok: false, message: "COUPON_LINK_SECRET não configurado no servidor." };
  }

  const { data, error } = await supabase.rpc("register_instagram_post", { p_username: username });
  if (error) {
    if (error.message.includes("campaign_inactive")) {
      return { ok: false, message: "A campanha de postagem está desativada." };
    }
    await reportError("registerPost", error.message);
    return { ok: false, message: "Não foi possível registrar." };
  }

  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return { ok: false, message: "Não foi possível registrar." };

  const link =
    row.action === "link" || row.action === "link_again"
      ? new URL(buildClaimPath(row.coupon_id), env.NEXT_PUBLIC_SITE_URL).toString()
      : null;

  revalidatePath("/admin/cupons");
  return {
    ok: true,
    message: ACTION_MESSAGE[row.action as string] ?? "Registrado.",
    link,
    dm: dmText(row.action, { percentBp: row.percent_bp, link }),
  };
}

const ACTION_MESSAGE: Record<string, string> = {
  link: "Cupom criado. Envie o link por DM (vale 7 dias para ativar).",
  link_again: "Já havia um link pendente. Nada mudou; reenvie o mesmo link.",
  upgraded: "Upgrade aplicado ao cupom ativo.",
  at_cap: "O cupom já está no teto. Postagem registrada sem upgrade.",
  duplicate: "Esta postagem já tinha sido registrada.",
};

const percent = (label: string) =>
  z.string().transform((v, ctx) => {
    const bp = parsePercentToBp(v);
    if (bp === null) {
      ctx.addIssue({ code: "custom", message: `${label}: percentual inválido.` });
      return z.NEVER;
    }
    return bp;
  });

const days = (label: string) =>
  z.coerce
    .number()
    .int(`${label}: use dias inteiros.`)
    .min(1, `${label}: mínimo 1 dia.`)
    .max(90, `${label}: máximo 90 dias.`);

const configSchema = z
  .object({
    maxTotal: percent("Teto geral"),
    fpActive: z.boolean(),
    fpPercent: percent("Primeira compra"),
    postActive: z.boolean(),
    postStep: percent("Por postagem"),
    postMax: percent("Teto da postagem"),
    claimDays: days("Prazo para ativar"),
    validDays: days("Validade"),
  })
  .refine((d) => d.postMax >= d.postStep, {
    message: "O teto da postagem não pode ser menor que o percentual por postagem.",
  });

export async function saveCouponConfigAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const supabase = await adminClient();
  if (!supabase) return { ok: false, message: "Sem permissão." };

  const parsed = configSchema.safeParse({
    maxTotal: String(form.get("maxTotal") ?? ""),
    fpActive: form.get("fpActive") === "on",
    fpPercent: String(form.get("fpPercent") ?? ""),
    postActive: form.get("postActive") === "on",
    postStep: String(form.get("postStep") ?? ""),
    postMax: String(form.get("postMax") ?? ""),
    claimDays: form.get("claimDays"),
    validDays: form.get("validDays"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const d = parsed.data;

  const { error } = await supabase.rpc("admin_update_coupon_config", {
    p_max_total_bp: d.maxTotal,
    p_fp_active: d.fpActive,
    p_fp_bp: d.fpPercent,
    p_post_active: d.postActive,
    p_post_step_bp: d.postStep,
    p_post_max_bp: d.postMax,
    p_post_claim_days: d.claimDays,
    p_post_valid_days: d.validDays,
  });
  if (error) {
    await reportError("saveCouponConfig", error.message);
    return { ok: false, message: "Não foi possível salvar." };
  }
  revalidatePath("/admin/cupons");
  return { ok: true, message: "Configuração salva. Vale para os próximos pedidos e postagens." };
}

const inactivateSchema = z.object({
  couponId: z.uuid(),
  reason: z.string().trim().min(3, "Informe o motivo.").max(200, "Motivo muito longo."),
});

export async function inactivateCouponAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const supabase = await adminClient();
  if (!supabase) return { ok: false, message: "Sem permissão." };

  const parsed = inactivateSchema.safeParse({
    couponId: form.get("couponId"),
    reason: String(form.get("reason") ?? ""),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { data, error } = await supabase.rpc("admin_inactivate_coupon", {
    p_coupon_id: parsed.data.couponId,
    p_reason: parsed.data.reason,
  });
  if (error) {
    await reportError("inactivateCoupon", error.message);
    return { ok: false, message: "Não foi possível inativar." };
  }
  if (data === "not_allowed") {
    return { ok: false, message: "Cupom usado, em pedido ou já inativo não pode ser inativado." };
  }
  if (data !== "inactivated") return { ok: false, message: "Cupom não encontrado." };

  revalidatePath("/admin/cupons");
  return { ok: true, message: "Cupom inativado." };
}
