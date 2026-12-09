import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ClaimCoupon } from "@/components/site/claim-coupon";
import { noIndex } from "@/lib/metadata";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Ativar cupom", robots: noIndex };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Destino do link da DM. Só lê os parâmetros e garante o login; quem valida a
 * assinatura e ativa é a server action (no clique), nunca esta página no GET.
 * Assim, abrir o link (ou um robô de prévia abrir) não muda nada.
 */
export default async function AtivarCupomPage({ searchParams }: Props) {
  const params = await searchParams;
  const c = typeof params.c === "string" ? params.c.slice(0, 64) : "";
  const s = typeof params.s === "string" ? params.s.slice(0, 64) : "";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const back = `/cupom/ativar?${new URLSearchParams({ c, s }).toString()}`;
    redirect(`/entrar?next=${encodeURIComponent(back)}`);
  }

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="font-display text-3xl text-primary sm:text-4xl">Ativar cupom</h1>
      <ClaimCoupon couponId={c} signature={s} email={user.email ?? ""} />
    </main>
  );
}
