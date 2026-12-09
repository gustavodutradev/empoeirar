/**
 * Itens da preferência. Sem desconto: um item por produto, como antes. Com
 * desconto: os produtos viram UMA linha com o valor já descontado, porque o
 * Mercado Pago não aceita item com preço negativo e distribuir o desconto por
 * unidade gera centavos de arredondamento. A soma bate exatamente com o
 * total_cents (que o webhook confere).
 */
export function preferenceItems(
  order: { id: string; subtotal_cents: number; discount_cents: number },
  items: {
    product_name: string;
    variant_label: string;
    unit_price_cents: number;
    quantity: number;
  }[],
): { title: string; quantity: number; unitPriceCents: number }[] {
  if (order.discount_cents <= 0) {
    return items.map((item) => ({
      title: `${item.product_name} — ${item.variant_label}`,
      quantity: item.quantity,
      unitPriceCents: item.unit_price_cents,
    }));
  }
  const count = items.reduce((n, i) => n + i.quantity, 0);
  return [
    {
      title: `Pedido Empoeirar nº ${order.id.slice(0, 8).toUpperCase()} (${count} ${
        count === 1 ? "item" : "itens"
      }, com desconto)`,
      quantity: 1,
      unitPriceCents: order.subtotal_cents - order.discount_cents,
    },
  ];
}
