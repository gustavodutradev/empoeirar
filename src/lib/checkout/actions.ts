"use server";

import { createOrderInputSchema } from "@/lib/checkout/schema";
import { sendOrderStatusEmail } from "@/lib/email/order-notification";
import { reportError } from "@/lib/monitoring/report";
import { allowRequest } from "@/lib/rate-limit";
import { LOCAL_DELIVERY_ID, LOCAL_DELIVERY_NAME } from "@/lib/shipping/local-delivery";
import { quoteLocalDelivery } from "@/lib/shipping/local-delivery-server";
import { quoteFreight } from "@/lib/shipping/quote";
import { isSalesDisabledError, SALES_PAUSED_ERROR } from "@/lib/store/sales-pause";
import { getSalesEnabled } from "@/lib/store/sales-server";
import { createClient } from "@/lib/supabase/server";

type CreateOrderResult = { ok: true; orderId: string } | { ok: false; error: string };

/**
 * Server Action: cria o pedido. Fronteira de confianca do checkout.
 *
 * Camadas de defesa (todas no servidor):
 *  1. getUser() — precisa estar logado (a identidade vem do cookie, nao do form).
 *  2. Zod — revalida TODO o input (mesmo schema do cliente); nada entra cru.
 *  3. email vem de user.email (a identidade autenticada), NAO do que o cliente
 *     mandou — o campo do form e so exibicao.
 *  4. FRETE recalculado: o cliente manda so o id do servico escolhido; o
 *     servidor cota de novo (Melhor Envio, ou a entrega local pelo CEP) e usa
 *     o preco autoritativo. Preco de frete forjado no cliente e ignorado.
 *  5. rpc create_order — recalcula precos dos itens do banco, soma o frete e
 *     insere atomico.
 *
 * Vendas pausadas (store_settings.sales_enabled): conferido logo depois do
 * login, antes de cotar frete. A garantia real e o trigger do banco
 * (customer_order_require_sales_enabled); esta checagem so evita trabalho e
 * da uma mensagem amigavel.
 */
export async function createOrder(input: unknown): Promise<CreateOrderResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) {
    return { ok: false, error: "Você precisa estar logado para finalizar." };
  }

  if (!(await getSalesEnabled(supabase))) {
    return { ok: false, error: SALES_PAUSED_ERROR };
  }

  // Rate limit por usuário: criar pedido recalcula frete (chama Melhor Envio) e
  // insere no banco. Limita flood de pedidos sem travar o uso normal.
  if (!(await allowRequest(supabase, `create-order:${user.id}`, 15, 60))) {
    return { ok: false, error: "Muitas tentativas. Aguarde um instante e tente de novo." };
  }

  const parsed = createOrderInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { customer, address, items, shippingServiceId, paymentMethod } = parsed.data;

  // Frete: se o cliente escolheu um serviço, RECALCULAMOS aqui (nunca confiamos
  // no preço que veio do cliente).
  let shippingCents: number | null = null;
  let shippingService: string | null = null;
  if (shippingServiceId === LOCAL_DELIVERY_ID) {
    // Entrega local: elegibilidade e preço recalculados aqui, a partir do CEP
    // (bairro da ViaCEP) e da tarifa do banco. O bairro digitado não decide nada.
    const local = await quoteLocalDelivery(address.cep).catch(() => null);
    if (!local) {
      return {
        ok: false,
        error: "A entrega local não atende este CEP. Selecione outra opção de frete.",
      };
    }
    shippingCents = local.priceCents;
    shippingService = LOCAL_DELIVERY_NAME;
  } else if (shippingServiceId != null) {
    try {
      const options = await quoteFreight(address.cep, items);
      const chosen = options.find((o) => o.id === shippingServiceId);
      if (!chosen) {
        return { ok: false, error: "Opção de frete indisponível. Selecione o frete novamente." };
      }
      shippingCents = chosen.priceCents;
      shippingService = [chosen.company, chosen.name].filter(Boolean).join(" ").trim();
    } catch {
      return { ok: false, error: "Não foi possível confirmar o frete. Tente novamente." };
    }
  }

  const { data, error } = await supabase.rpc("create_order", {
    p_items: items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
    p_customer: {
      full_name: customer.full_name,
      cpf: customer.cpf,
      phone: customer.phone,
      email: user.email, // identidade autenticada, nao o campo do cliente
    },
    p_shipping: {
      cep: address.cep,
      street: address.street,
      number: address.number,
      complement: address.complement ?? "",
      district: address.district,
      city: address.city,
      state: address.state,
    },
    p_payment_method: paymentMethod,
    p_shipping_cents: shippingCents,
    p_shipping_service: shippingService,
  });

  // Corrida: a loja foi pausada entre a checagem acima e o insert. O trigger
  // barrou; nao e erro tecnico, entao nao alerta.
  if (isSalesDisabledError(error)) {
    return { ok: false, error: SALES_PAUSED_ERROR };
  }

  if (error || typeof data !== "string") {
    await reportError("create_order", error?.message ?? "retorno inesperado");
    return { ok: false, error: "Não foi possível criar o pedido. Tente novamente." };
  }

  // E-mail "pedido recebido". Aguardamos (em serverless, um fire-and-forget
  // pode ser morto após a resposta), mas a função é fail-soft: nunca lança, e
  // uma falha de e-mail não impede a criação do pedido.
  await sendOrderStatusEmail(data, "pending_payment");

  return { ok: true, orderId: data };
}
