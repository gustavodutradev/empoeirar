"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { type ClaimResult, claimCouponAction } from "@/lib/coupons/actions";

// "invalid" e "expired" têm a mesma mensagem: a tela não diz se o id existe.
const MESSAGE: Record<ClaimResult, string> = {
  activated: "Cupom ativado! Ele já aparece em Meus cupons e entra sozinho na próxima compra.",
  already_yours: "Este cupom já está ativo na sua conta.",
  other_account: "Este cupom já foi ativado em outra conta.",
  expired: "Link inválido ou vencido. Fale com a gente pelo Instagram se achar que é um engano.",
  invalid: "Link inválido ou vencido. Fale com a gente pelo Instagram se achar que é um engano.",
  not_logged_in: "Sua sessão expirou. Entre de novo e abra o link outra vez.",
  too_many: "Muitas tentativas. Espere um pouco e tente de novo.",
  error: "Não foi possível ativar agora. Tente de novo em alguns minutos.",
};

/**
 * Ativação com clique explícito (e não automática ao abrir a página):
 * mostra em qual conta o cupom vai ficar, porque depois de ativado ele não
 * muda de dono, e evita ativar por acidente numa conta errada.
 */
export function ClaimCoupon({
  couponId,
  signature,
  email,
}: {
  couponId: string;
  signature: string;
  email: string;
}) {
  const [result, setResult] = useState<ClaimResult | null>(null);
  const [pending, startTransition] = useTransition();
  const ok = result === "activated" || result === "already_yours";

  return (
    <div className="mt-6 flex flex-col gap-4">
      {result === null ? (
        <>
          <p className="text-foreground/80">
            O cupom vai ficar na conta <strong className="break-all">{email}</strong>. Depois de
            ativado, ele não pode ser passado para outra conta.
          </p>
          <Button
            type="button"
            disabled={pending || !couponId || !signature}
            onClick={() =>
              startTransition(async () => setResult(await claimCouponAction(couponId, signature)))
            }
            className="min-h-11 self-start"
          >
            {pending ? "Ativando…" : "Ativar cupom nesta conta"}
          </Button>
          <p className="text-sm text-muted-foreground">
            Não é você?{" "}
            <Link href="/conta" className="text-primary hover:underline">
              Troque de conta
            </Link>{" "}
            e abra o link de novo.
          </p>
        </>
      ) : (
        <p role="status" className={ok ? "text-foreground" : "text-destructive"}>
          {MESSAGE[result]}
        </p>
      )}
      {ok ? (
        <Link href="/conta/cupons" className="text-primary hover:underline">
          Ver meus cupons →
        </Link>
      ) : null}
    </div>
  );
}
