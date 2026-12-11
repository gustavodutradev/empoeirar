import type { Metadata } from "next";
import { StoreSettingsForm } from "@/components/site/admin-store-settings";
import { requireAdmin } from "@/lib/admin/guard";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = { title: "Admin · Loja" };

export default async function AdminStorePage() {
  const { supabase } = await requireAdmin();

  const { data: settings } = await supabase
    .from("store_settings")
    .select("sales_enabled, updated_at")
    .eq("id", 1)
    .maybeSingle();

  const salesEnabled = settings?.sales_enabled === true;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl text-primary">Loja</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Com as vendas pausadas, o site continua no ar (produtos, preços e páginas seguem
          aparecendo no Google), mas ninguém cria pedido nem paga. No carrinho, no checkout, na
          página do produto e na página do pedido aparece um aviso com o WhatsApp{" "}
          {siteConfig.whatsappLabel}.
        </p>
      </div>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="font-display text-lg text-primary">
          Vendas online: {salesEnabled ? "ligadas" : "pausadas"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Pedidos que já existem não mudam. Com a loja pausada, o cliente não consegue pagá-los até
          as vendas voltarem; o prazo de pagamento continua correndo.
        </p>
        <StoreSettingsForm salesEnabled={salesEnabled} />
      </section>
    </div>
  );
}
