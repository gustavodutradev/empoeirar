import { CartView } from "@/components/site/cart-view";
import { getSalesEnabled } from "@/lib/store/sales-server";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Carrinho" };

export default async function CarrinhoPage() {
  // Lida a cada visita: pausar ou retomar as vendas no admin vale na hora.
  const salesEnabled = await getSalesEnabled(await createClient());

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="font-display text-3xl text-primary sm:text-4xl">Carrinho</h1>
      <div className="mt-4 sm:mt-8">
        <CartView salesEnabled={salesEnabled} />
      </div>
    </main>
  );
}
