import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { UnlinkInstagramButton } from "@/components/site/unlink-instagram-button";
import { COUPON_STATUS_LABEL, effectiveStatus, formatPercentBp } from "@/lib/coupons/format";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Meus cupons" };

/** Só leitura. RLS devolve apenas os cupons e o @ da própria conta. */
export default async function MeusCuponsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/entrar?next=/conta/cupons");

  const [{ data: coupons }, { data: preview }, { data: accounts }] = await Promise.all([
    supabase
      .from("coupon")
      .select(
        "id, status, percent_bp, claim_expires_at, activated_at, expires_at, used_at, order_id",
      )
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.rpc("my_discount_preview"),
    supabase.from("instagram_account").select("username"),
  ]);

  const ids = (coupons ?? []).map((c) => c.id);
  const { data: events } = ids.length
    ? await supabase
        .from("coupon_event")
        .select("id, coupon_id, kind, to_bp, created_at")
        .in("coupon_id", ids)
        .in("kind", ["activated", "upgraded"])
        .order("created_at", { ascending: true })
    : { data: [] };

  const now = new Date();
  const trailOf = (id: string) =>
    (events ?? [])
      .filter((e) => e.coupon_id === id && e.to_bp !== null)
      .map((e) => formatPercentBp(e.to_bp));
  const fp = Array.isArray(preview) ? (preview[0]?.first_purchase_bp ?? null) : null;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
      <Link href="/conta" className="text-sm text-muted-foreground hover:text-primary">
        ← Minha conta
      </Link>
      <h1 className="mt-2 font-display text-3xl text-primary sm:text-4xl">Meus cupons</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Os descontos entram sozinhos no checkout. Não há código para digitar.
      </p>

      {fp ? (
        <section className="mt-6 rounded-xl border p-4">
          <p className="font-medium">Primeira compra: {formatPercentBp(fp)} de desconto</p>
          <p className="text-sm text-muted-foreground">
            Vale para o primeiro pedido pago deste CPF.
          </p>
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="font-display text-xl text-primary">Cupom de postagem no Instagram</h2>
        {coupons && coupons.length > 0 ? (
          <ul className="mt-3 flex flex-col divide-y rounded-xl border">
            {coupons.map((c) => {
              const status = effectiveStatus(c, now);
              return (
                <li key={c.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <span>
                    <span className="font-medium">{formatPercentBp(c.percent_bp)} de desconto</span>
                    <span className="block text-xs text-muted-foreground">
                      {COUPON_STATUS_LABEL[status]}
                      {status === "active" && c.expires_at
                        ? ` · válido até ${formatDateTime(c.expires_at)}`
                        : ""}
                      {status === "used" && c.used_at ? ` · em ${formatDateTime(c.used_at)}` : ""}
                    </span>
                    {trailOf(c.id).length > 1 ? (
                      <span className="block text-xs text-muted-foreground">
                        Trilha: {trailOf(c.id).join(" → ")}
                      </span>
                    ) : null}
                    {status === "active" ? (
                      <span className="block text-xs text-muted-foreground">
                        Cada nova postagem marcando a Empoeirar aumenta o desconto.
                      </span>
                    ) : null}
                  </span>
                  {c.order_id ? (
                    <Link
                      href={`/pedido/${c.order_id}`}
                      className="text-sm text-primary hover:underline"
                    >
                      Ver pedido
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            Poste um story marcando a Empoeirar no Instagram: a gente te manda um link por DM para
            ativar o cupom. Cada nova postagem aumenta o desconto.
          </p>
        )}
      </section>

      {accounts && accounts.length > 0 ? (
        <section className="mt-8 rounded-xl border p-4 text-sm">
          <p>
            Instagram vinculado:{" "}
            {accounts.map((a) => (
              <strong key={a.username} className="mr-2">
                @{a.username}
              </strong>
            ))}
          </p>
          <p className="mt-1 text-muted-foreground">
            Guardamos só o @ (e, no futuro, o identificador que o Instagram nos envia), nunca as
            imagens dos stories. Ao desvincular, apagamos esses dados; seus cupons continuam na
            conta.
          </p>
          <UnlinkInstagramButton />
        </section>
      ) : null}
    </main>
  );
}
