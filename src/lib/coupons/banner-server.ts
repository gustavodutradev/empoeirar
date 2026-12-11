import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type BannerItem, buildCampaignBanner } from "@/lib/coupons/banner";
import { reportError } from "@/lib/monitoring/report";
import { getSalesEnabled } from "@/lib/store/sales-server";

/**
 * Lê as campanhas, o teto geral e a chave de vendas e monta o banner da home.
 * Tudo é leitura pública (RLS de coupon_campaign e coupon_settings libera
 * select para anon). Qualquer erro esconde o banner: a home nunca quebra por
 * causa dele e nunca anuncia desconto sem ter lido o teto.
 */
export async function getCampaignBanner(supabase: SupabaseClient): Promise<BannerItem[]> {
  const [salesEnabled, campaigns, settings] = await Promise.all([
    getSalesEnabled(supabase),
    supabase.from("coupon_campaign").select("kind, active, step_bp, max_bp"),
    supabase.from("coupon_settings").select("max_total_bp").eq("id", 1).maybeSingle(),
  ]);

  // Loja pausada: nem reporta erro das outras leituras, o banner não aparece.
  if (!salesEnabled) return [];

  const error = campaigns.error ?? settings.error;
  if (error) {
    await reportError("getCampaignBanner", error.message);
    return [];
  }

  return buildCampaignBanner({
    salesEnabled,
    campaigns: campaigns.data ?? [],
    maxTotalBp: settings.data?.max_total_bp ?? null,
  });
}
