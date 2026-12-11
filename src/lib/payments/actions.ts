"use server";

import { env } from "@/env";
import { isPaymentWindowOpen, paymentDeadline } from "@/lib/checkout/expiration";
import { reportError } from "@/lib/monitoring/report";
import { createPreference, isMercadoPagoConfigured } from "@/lib/payments/mercadopago";
import { preferenceItems } from "@/lib/payments/preference-items";
import { allowRequest } from "@/lib/rate-limit";
import { SALES_PAUSED_ERROR } from "@/lib/store/sales-pause";
import { getSalesEnabled } from "@/lib/store/sales-server";
import { createClient } from "@/lib/supabase/server";

type StartPaymentResult =
  | { ok: true; url: string }
  | { ok: false; error: string; unconfigured?: boolean };

/**
 * Inicia o pagamento de um pedido: cria a preference no MP e devolve o link do
 * checkout. Fronteira de confianca:
 *  - getUser (precisa estar logado);
 *  - o pedido e lido sob RLS (so o dono enxerga) e precisa estar
 *    'pending_payment' — nao se paga pedido alheio nem pedido ja pago;
 *  - se o MP ainda nao esta configurado, devolve unconfigured (o botao mostra
 *    aviso em vez de quebrar);
 *  - vendas pausadas (store_settings.sales_enabled): nao cria link de
 *    pagamento, nem para pedido que ja existe.
 */
export async function startPayment(orderId: string): Promise<StartPaymentResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Você precisa estar logado." };
  }

  // Rate limit por usuário: iniciar pagamento chama a API do MP (cria
  // preference). Limita repetição/abuso sem travar retentativas legítimas.
  if (!(await allowRequest(supabase, `start-payment:${user.id}`, 20, 60))) {
    return { ok: false, error: "Muitas tentativas. Aguarde um instante e tente de novo." };
  }

  if (!(await getSalesEnabled(supabase))) {
    return { ok: false, error: SALES_PAUSED_ERROR };
  }

  if (!isMercadoPagoConfigured()) {
    return {
      ok: false,
      unconfigured: true,
      error: "O pagamento online ainda não está disponível. Em breve!",
    };
  }

  // RLS garante que só lemos um pedido do próprio usuário.
  const { data: order } = await supabase
    .from("customer_order")
    .select(
      "id, status, payment_method, customer_email, subtotal_cents, discount_cents, shipping_cents, created_at",
    )
    .eq("id", orderId)
    .maybeSingle();

  if (order?.status !== "pending_payment") {
    return { ok: false, error: "Este pedido não está disponível para pagamento." };
  }

  // Prazo de pagamento (item 26): passou, não cria link novo. O pedido será
  // cancelado pelo cron; o cliente faz um pedido novo.
  if (!isPaymentWindowOpen(order.created_at, new Date())) {
    return {
      ok: false,
      error: "O prazo para pagar este pedido terminou. Faça um novo pedido pela loja.",
    };
  }

  const { data: items } = await supabase
    .from("order_item")
    .select("product_name, variant_label, unit_price_cents, quantity")
    .eq("order_id", orderId);

  if (!items || items.length === 0) {
    return { ok: false, error: "Pedido sem itens." };
  }

  const base = env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");

  try {
    const pref = await createPreference({
      orderId,
      // O prazo conta da criação do pedido, não do clique: clicar em "Pagar"
      // de novo no 3º dia não estende o prazo.
      expiresAt: paymentDeadline(order.created_at),
      payerEmail: order.customer_email ?? undefined,
      backUrl: `${base}/pedido/${orderId}?pagamento=retorno`,
      shippingCents: order.shipping_cents ?? undefined,
      paymentMethod:
        order.payment_method === "pix" || order.payment_method === "card"
          ? order.payment_method
          : null,
      items: preferenceItems(order, items),
    });

    // Vincula a preference ao pedido (função definer checa que é do dono).
    const { error: attachError } = await supabase.rpc("attach_order_preference", {
      p_order_id: orderId,
      p_preference_id: pref.id,
    });
    if (attachError) {
      await reportError("startPayment: attach", attachError.message, { pedido: orderId });
    }

    return { ok: true, url: pref.initPoint };
  } catch (err) {
    await reportError("startPayment", err, { pedido: orderId });
    return { ok: false, error: "Não foi possível iniciar o pagamento. Tente novamente." };
  }
}
