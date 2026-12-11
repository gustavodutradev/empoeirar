import Image from "next/image";
import Link from "next/link";

export function CategoryCard({
  name,
  description,
  href,
  cta = "Ver moldes",
  image,
}: {
  name: string;
  description: string | null;
  href: string;
  cta?: string;
  image?: string;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {image ? (
        // Quadrado, como as fotos do catálogo (1600×1600). Em 4:3 o object-cover
        // cortava 12,5% de cima e de baixo e as peças encostavam na borda.
        <div className="relative aspect-square w-full overflow-hidden bg-muted">
          <Image
            src={image}
            alt=""
            fill
            // grade da home: 1 coluna no celular, 2 no tablet, 3 no desktop (max-w-6xl)
            sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-2 p-5 sm:p-6">
        <h3 className="font-display text-xl text-primary">{name}</h3>
        {description ? (
          <p className="text-base leading-relaxed text-foreground/80">{description}</p>
        ) : null}
        <span className="mt-2 text-base text-primary group-hover:underline">{cta} →</span>
      </div>
    </Link>
  );
}
