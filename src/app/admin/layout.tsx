import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/guard";
import { noIndex } from "@/lib/metadata";

// Reforço do robots.txt: mesmo que alguém linke o admin, o Google não indexa.
export const metadata: Metadata = { robots: noIndex };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 flex items-center gap-6 border-b pb-4">
        <span className="font-display text-xl text-primary">Admin</span>
        <nav className="flex gap-4 text-sm">
          <Link
            href="/admin/pedidos"
            className="text-foreground/80 transition-colors hover:text-primary"
          >
            Pedidos
          </Link>
          <Link
            href="/admin/produtos"
            className="text-foreground/80 transition-colors hover:text-primary"
          >
            Produtos
          </Link>
          <Link
            href="/admin/entrega-local"
            className="text-foreground/80 transition-colors hover:text-primary"
          >
            Entrega local
          </Link>
          <Link
            href="/admin/cupons"
            className="text-foreground/80 transition-colors hover:text-primary"
          >
            Cupons
          </Link>
          <Link
            href="/admin/loja"
            className="text-foreground/80 transition-colors hover:text-primary"
          >
            Loja
          </Link>
        </nav>
        <Link href="/" className="ml-auto text-sm text-muted-foreground hover:text-primary">
          ← Voltar ao site
        </Link>
      </div>
      {children}
    </div>
  );
}
