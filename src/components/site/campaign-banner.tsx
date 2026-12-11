import Link from "next/link";
import type { BannerItem } from "@/lib/coupons/banner";

/**
 * Faixa com as campanhas de desconto ativas. Só exibição: quem aplica o
 * desconto é o create_order no banco. Sem itens, não renderiza nada.
 */
export function CampaignBanner({ items }: { items: readonly BannerItem[] }) {
  if (items.length === 0) return null;

  return (
    <section
      aria-label="Descontos"
      className="border-b border-primary/20 bg-primary/5 px-4 sm:px-6"
    >
      <ul className="mx-auto flex max-w-6xl flex-col divide-y divide-primary/10 sm:flex-row sm:divide-x sm:divide-y-0">
        {items.map((item) => (
          <li
            key={item.kind}
            className="flex flex-1 flex-col gap-1 py-3 text-sm sm:px-6 sm:first:pl-0 sm:last:pr-0"
          >
            <p className="font-medium text-foreground">{item.title}</p>
            <p className="text-muted-foreground">
              {item.detail}{" "}
              <Link href={item.href} className="whitespace-nowrap text-primary hover:underline">
                {item.cta} →
              </Link>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
