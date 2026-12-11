"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { reportError } from "@/lib/monitoring/report";
import { createClient } from "@/lib/supabase/server";

export type ActionState = { ok: boolean; message: string } | null;

/**
 * Liga/desliga as vendas online. Fronteira igual às outras ações do admin:
 *  1. getUser + is_admin() no banco.
 *  2. Zod valida o formulário.
 *  3. Escreve sob RLS (policy store_settings_update_admin; só a coluna
 *     sales_enabled tem grant de update).
 */
async function requireAdminClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: isAdmin } = await supabase.rpc("is_admin");
  return isAdmin ? supabase : null;
}

const schema = z.object({ salesEnabled: z.boolean() });

export async function saveStoreSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const supabase = await requireAdminClient();
  if (!supabase) return { ok: false, message: "Sem permissão." };

  const parsed = schema.safeParse({ salesEnabled: form.get("salesEnabled") === "on" });
  if (!parsed.success) return { ok: false, message: "Dados inválidos." };

  // .select() devolve a linha alterada: se a RLS barrar, vem vazio em vez de
  // "sucesso" silencioso.
  const { data, error } = await supabase
    .from("store_settings")
    .update({ sales_enabled: parsed.data.salesEnabled })
    .eq("id", 1)
    .select("sales_enabled");

  if (error || !data || data.length !== 1) {
    await reportError("saveStoreSettings", error?.message ?? "nenhuma linha atualizada");
    return { ok: false, message: "Não foi possível salvar." };
  }

  // Páginas que leem a chave. Todas são dinâmicas hoje; isto só garante que
  // nenhum cache de rota sirva o estado antigo.
  revalidatePath("/admin/loja");
  revalidatePath("/carrinho");
  revalidatePath("/checkout");
  revalidatePath("/produtos", "layout");
  revalidatePath("/pedido", "layout");

  return {
    ok: true,
    message: parsed.data.salesEnabled
      ? "Vendas online ligadas."
      : "Vendas online pausadas. O site mostra o aviso com o WhatsApp.",
  };
}
