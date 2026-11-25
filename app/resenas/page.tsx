import type { Metadata } from "next";
import Link from "next/link";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { site } from "@/lib/utils/site";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Reseñas de Clientes",
  description: `Conoce las reseñas reales de clientes en Colombia sobre los Filtros de agua y Productos ecológicos 100% compostables de ${site.name}.`,
  alternates: { canonical: "/resenas" },
};

export default function ResenasPage() {
  return (
    <div className="bg-bone pb-20 pt-[calc(var(--header-h)+2rem)] text-ink sm:pb-24 sm:pt-[calc(var(--header-h)+2.75rem)]">
      <div className="container-x">
        <nav aria-label="Ruta de navegación" className="text-xs text-mute">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/" className="hover:text-ink">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="font-medium text-ink">
              Reseñas
            </li>
          </ol>
        </nav>
      </div>

      {/* Vista dedicada exclusivamente a las reseñas de clientes */}
      <ReviewsSection standalonePage />
    </div>
  );
}
