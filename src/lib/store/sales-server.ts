import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reportError } from "@/lib/monitoring/report";

/**
 * Lê a chave de vendas (store_settings.sales_enabled).
 *
 * Fail-closed: se a leitura falhar ou a linha não existir, trata como pausado.
 * O trigger do banco faz o mesmo, então o site e o banco nunca discordam a
 * favor de vender.
 */
export async function getSalesEnabled(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase
    .from("store_settings")
    .select("sales_enabled")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    await reportError("getSalesEnabled", error.message);
    return false;
  }
  return data?.sales_enabled === true;
}
