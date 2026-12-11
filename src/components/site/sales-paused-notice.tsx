import { Button } from "@/components/ui/button";
import { siteConfig } from "@/lib/site-config";
import {
  SALES_PAUSED_TEXT,
  SALES_PAUSED_TITLE,
  salesPausedWhatsAppUrl,
} from "@/lib/store/sales-pause";

/**
 * Aviso de compras pausadas, com o WhatsApp. Sem hooks: serve em página de
 * servidor e dentro de componente cliente. É só exibição; quem barra pedido e
 * pagamento é o servidor (createOrder, startPayment e o trigger do banco).
 */
export function SalesPausedNotice({
  whatsappUrl = salesPausedWhatsAppUrl(),
  className = "",
}: {
  /** Link já com a mensagem pronta (o carrinho passa os itens). */
  whatsappUrl?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={`rounded-lg border border-primary/40 bg-primary/5 px-4 py-3 text-left text-sm text-foreground ${className}`}
    >
      <p className="font-medium">{SALES_PAUSED_TITLE}</p>
      <p className="mt-1">{SALES_PAUSED_TEXT}</p>
      {/* Número fora do botão: o botão não quebra linha (whitespace-nowrap) e
          estourava em colunas estreitas, como o resumo do carrinho. */}
      <Button asChild size="lg" className="mt-3 w-full text-base">
        <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
          Comprar pelo WhatsApp
        </a>
      </Button>
      <p className="mt-2 text-center text-muted-foreground">{siteConfig.whatsappLabel}</p>
    </div>
  );
}
