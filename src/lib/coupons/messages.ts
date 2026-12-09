import { formatPercentBp } from "./format";

/**
 * Texto pronto da DM que o Jane cola no Instagram (Fase 1). Na Fase 2 o
 * webhook envia o mesmo texto pela API. null = nada a enviar.
 */
export function dmText(
  action: string,
  p: { percentBp: number | null; link: string | null },
): string | null {
  const pct = p.percentBp === null ? "" : formatPercentBp(p.percentBp);
  switch (action) {
    case "link":
      return `Oi! Obrigado por marcar a Empoeirar 💛 Você ganhou um cupom de ${pct} de desconto. Ative em até 7 dias pelo link (entre ou crie sua conta com o seu e-mail): ${p.link}`;
    case "link_again":
      return `Oi! Obrigado pela nova marcação 💛 Seu cupom ainda está esperando ativação. Ative pelo link e as próximas postagens passam a aumentar o desconto: ${p.link}`;
    case "upgraded":
      return `Oi! Obrigado pela nova marcação 💛 Seu cupom subiu para ${pct}. Ele já aparece em "Meus cupons" no site e entra sozinho na próxima compra.`;
    case "at_cap":
      return `Oi! Obrigado pela nova marcação 💛 Seu cupom já está no desconto máximo (${pct}). É só usar na próxima compra.`;
    default:
      return null;
  }
}
