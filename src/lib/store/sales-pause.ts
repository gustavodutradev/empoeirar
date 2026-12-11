import { siteConfig } from "@/lib/site-config";

/**
 * Pausa das vendas online (chave store_settings.sales_enabled).
 * Funções puras: textos e o link do WhatsApp. A leitura da chave fica em
 * sales-server.ts (só servidor).
 */

export const SALES_PAUSED_TITLE = "Compras pelo site temporariamente indisponíveis";

export const SALES_PAUSED_TEXT =
  "Estamos ajustando o pagamento online. Enquanto isso, fale com a gente pelo WhatsApp para comprar: respondemos rapidinho.";

/** Mensagem curta para as server actions (aparece embaixo do botão). */
export const SALES_PAUSED_ERROR = `Compras pelo site temporariamente indisponíveis. Fale com a gente pelo WhatsApp ${siteConfig.whatsappLabel}.`;

/** Mensagem do erro que o trigger do banco levanta (customer_order_require_sales_enabled). */
export const SALES_DISABLED_DB_MESSAGE = "sales_disabled";

export function isSalesDisabledError(error: { message?: string } | null | undefined): boolean {
  return error?.message === SALES_DISABLED_DB_MESSAGE;
}

export type WhatsAppItem = { productName: string; variantLabel: string; quantity: number };

/** Itens listados na mensagem. Acima disso, resume ("e mais N itens"). */
export const MAX_ITEMS_IN_MESSAGE = 15;
const MAX_FIELD = 80;

function clean(text: string): string {
  // Sem quebras de linha nem espaços repetidos vindos do cadastro; corta nomes
  // muito longos para a URL não crescer sem limite.
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_FIELD);
}

/**
 * Link do WhatsApp com a mensagem pronta. Com itens, lista o carrinho para o
 * Jane já saber o que a pessoa quer. A URL é montada com URLSearchParams, que
 * codifica o texto (nada do cadastro vira parte da URL sem escape).
 */
export function salesPausedWhatsAppUrl(items: readonly WhatsAppItem[] = []): string {
  const url = new URL(siteConfig.whatsappUrl);

  const lines = ["Olá! Vim pelo site da Empoeirar e quero comprar."];
  const valid = items.filter((i) => Number.isInteger(i.quantity) && i.quantity > 0);
  if (valid.length > 0) {
    lines.push("", "Itens do carrinho:");
    for (const item of valid.slice(0, MAX_ITEMS_IN_MESSAGE)) {
      const variant = clean(item.variantLabel);
      const name = clean(item.productName);
      lines.push(`- ${item.quantity}x ${name}${variant ? ` (${variant})` : ""}`);
    }
    const rest = valid.length - MAX_ITEMS_IN_MESSAGE;
    if (rest > 0) lines.push(`- e mais ${rest} ${rest === 1 ? "item" : "itens"}`);
  }

  url.searchParams.set("text", lines.join("\n"));
  return url.toString();
}
